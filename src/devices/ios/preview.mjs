import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Server } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  clearRecordingState,
  isPidAlive,
  readRecordingState,
  writeRecordingState
} from "../../shared/recording-state.mjs";
import { recordingFileName } from "../../shared/screenshot-name.mjs";
import { findSingleFlutterRunPid, hotReloadFlutter } from "../flutter.mjs";

const execFileAsync = promisify(execFile);

const udidPattern = /^[0-9A-F]{8}-([0-9A-F]{4}-){3}[0-9A-F]{12}$/i;
export const DTUHIDD_KEY = "com.apple.coredevice.dtuhidd.active";
const HID_STATUS_TTL_MS = 1500;
const BACKBOARDD_SETTLE_MS = 350;

export function isDtuhiddActive(output) {
  return typeof output === "string" && output.trim() === `${DTUHIDD_KEY} 1`;
}

export async function readDtuhiddShadowed(target, { exec = execFileAsync } = {}) {
  try {
    const { stdout } = await exec("/usr/bin/xcrun", ["simctl", "spawn", target, "notifyutil", "-g", DTUHIDD_KEY], {
      encoding: "utf8",
      timeout: 5000
    });
    return isDtuhiddActive(stdout);
  } catch {
    return false;
  }
}

/**
 * Resets Xcode 27 Device Hub's dtuhidd input lock if active, restarts backboardd,
 * waits briefly for HID services to come back up, and optionally closes the
 * existing serve-sim DeviceSession so SimDeviceLegacyHIDClient reconnects.
 */
export async function repairDtuhiddInput(
  target,
  { exec = execFileAsync, wait = delay, settleMs = BACKBOARDD_SETTLE_MS, resetSession = null } = {}
) {
  const shadowed = await readDtuhiddShadowed(target, { exec });
  if (shadowed) {
    await exec("/usr/bin/xcrun", ["simctl", "spawn", target, "notifyutil", "-s", DTUHIDD_KEY, "0"], {
      timeout: 5000
    });
    await exec(
      "/usr/bin/xcrun",
      ["simctl", "spawn", target, "launchctl", "kickstart", "-k", "system/com.apple.backboardd"],
      {
        timeout: 5000
      }
    );
    if (settleMs > 0) await wait(settleMs);
  }
  const sessionReset = typeof resetSession === "function";
  if (sessionReset) resetSession(target);
  return { ok: true, repaired: shadowed, sessionReset };
}

function loadClientInjection() {
  return readFileSync(new URL("./client.bundle.html", import.meta.url), "utf8");
}

function wrapCompactHtmlResponse(req, res, injection) {
  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let intercept = false;
  const chunks = [];

  res.writeHead = function patchedWriteHead(statusCode, statusMessage, headers) {
    const hdrs = typeof statusMessage === "object" && statusMessage !== null ? statusMessage : headers;
    const ct = hdrs
      ? Object.entries(hdrs).find(([k]) => k.toLowerCase() === "content-type")?.[1]
      : res.getHeader("content-type");
    if (statusCode === 200 && typeof ct === "string" && ct.toLowerCase().includes("text/html")) {
      intercept = true;
      if (hdrs) {
        for (const key of Object.keys(hdrs)) {
          if (key.toLowerCase() === "content-length") delete hdrs[key];
        }
      }
      res.removeHeader("content-length");
    }
    return origWriteHead(statusCode, statusMessage, headers);
  };

  res.write = function patchedWrite(chunk, encoding, cb) {
    if (intercept && chunk) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8")
      );
      if (typeof encoding === "function") encoding();
      else if (typeof cb === "function") cb();
      return true;
    }
    return origWrite(chunk, encoding, cb);
  };

  res.end = function patchedEnd(chunk, encoding, cb) {
    if (!intercept) return origEnd(chunk, encoding, cb);
    if (chunk && typeof chunk !== "function") {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === "string" ? encoding : "utf8")
      );
    }
    const callback = typeof chunk === "function" ? chunk : typeof encoding === "function" ? encoding : cb;
    if (req.method === "HEAD") return origEnd(callback);
    let html = Buffer.concat(chunks).toString("utf8");
    const closeBody = html.lastIndexOf("</body>");
    html = closeBody !== -1 ? html.slice(0, closeBody) + injection + html.slice(closeBody) : html + injection;
    return origEnd(html, "utf8", callback);
  };
}

// Only execute the server wrapper when invoked as the worker entry script
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [serveSimCli, portText, target] = process.argv.slice(2);
  const port = Number(portText);
  if (
    !serveSimCli ||
    !existsSync(serveSimCli) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !udidPattern.test(target ?? "")
  ) {
    throw new Error("Expected a valid serve-sim CLI path, local preview port, and simulator UDID.");
  }

  const clientInjection = loadClientInjection();
  let hidStatusCache = null;
  let inFlightHidStatus = null;
  let inFlightRepair = null;
  let activeRecording = null;

  const readSimDeviceName = async () => {
    try {
      const { stdout } = await execFileAsync("/usr/bin/xcrun", ["simctl", "list", "devices", "-j"], {
        encoding: "utf8",
        timeout: 5000
      });
      const parsed = JSON.parse(stdout);
      for (const devices of Object.values(parsed?.devices ?? {})) {
        const match = Array.isArray(devices) ? devices.find((d) => d?.udid === target) : null;
        if (match?.name) return match.name;
      }
    } catch {
      // Fallback below.
    }
    return "iOS-Simulator";
  };

  const stopIosRecording = async () => {
    const localRec = activeRecording;
    const sharedRec = readRecordingState("ios", target);
    const rec = localRec || sharedRec;
    if (!rec) return { ok: true, recording: false, path: null };
    activeRecording = null;
    clearRecordingState("ios", target);
    if (localRec?.proc) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          try {
            localRec.proc.kill("SIGKILL");
          } catch {
            // Process already exited.
          }
          done();
        }, 6000);
        localRec.proc.once("exit", done);
        try {
          localRec.proc.kill("SIGINT");
        } catch {
          done();
        }
      });
    } else if (sharedRec?.pid) {
      try {
        process.kill(sharedRec.pid, "SIGINT");
      } catch {
        // Already exited.
      }
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline && isPidAlive(sharedRec.pid)) {
        await delay(100);
      }
      if (isPidAlive(sharedRec.pid)) {
        try {
          process.kill(sharedRec.pid, "SIGKILL");
        } catch {
          // Already exited.
        }
      }
    }
    return { ok: existsSync(rec.path), recording: false, path: rec.path };
  };

  process.once("exit", () => {
    if (activeRecording) {
      try {
        activeRecording.proc.kill("SIGINT");
      } catch {
        // Ignore exit cleanup error.
      }
      clearRecordingState("ios", target);
      activeRecording = null;
    }
  });

  const getHidStatus = () => {
    const now = Date.now();
    if (hidStatusCache && now - hidStatusCache.at < HID_STATUS_TTL_MS) {
      return Promise.resolve(hidStatusCache.shadowed);
    }
    if (!inFlightHidStatus) {
      inFlightHidStatus = readDtuhiddShadowed(target)
        .then((shadowed) => {
          hidStatusCache = { shadowed, at: Date.now() };
          return shadowed;
        })
        .finally(() => {
          inFlightHidStatus = null;
        });
    }
    return inFlightHidStatus;
  };

  const runRepairInput = () => {
    if (!inFlightRepair) {
      hidStatusCache = null;
      inFlightRepair = repairDtuhiddInput(target, {
        resetSession: (id) => globalThis.__agCloseDeviceSession?.(id)
      })
        .then((result) => {
          hidStatusCache = { shadowed: false, at: Date.now() };
          return result;
        })
        .finally(() => {
          inFlightRepair = null;
        });
    }
    return inFlightRepair;
  };

  const originalEmit = Server.prototype.emit;
  Server.prototype.emit = function patchedEmit(event, req, res, ...rest) {
    if (event === "request" && req && res) {
      try {
        const parsed = new URL(req.url || "/", "http://127.0.0.1");
        if (parsed.pathname === "/api/hid-status") {
          if (req.method !== "GET") {
            res.writeHead(405);
            res.end("method not allowed");
            return true;
          }
          void getHidStatus().then((shadowed) => {
            if (res.writableEnded || res.destroyed) return;
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(JSON.stringify({ ok: true, shadowed }));
          });
          return true;
        }
        if (parsed.pathname === "/api/repair-input") {
          if (req.method !== "POST") {
            res.writeHead(405);
            res.end("method not allowed");
            return true;
          }
          void runRepairInput()
            .then((result) => {
              if (res.writableEnded || res.destroyed) return;
              res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
              res.end(JSON.stringify(result));
            })
            .catch((error) => {
              if (res.writableEnded || res.destroyed) return;
              res.writeHead(500, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
              res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
            });
          return true;
        }
        if (parsed.pathname === "/api/record") {
          const sendJson = (status, body) => {
            if (res.writableEnded || res.destroyed) return;
            res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(JSON.stringify(body));
          };
          if (req.method === "GET") {
            const current = readRecordingState("ios", target) || activeRecording;
            sendJson(200, {
              ok: true,
              recording: Boolean(current),
              startedAt: current?.startedAt ?? null,
              path: current?.path ?? null
            });
            return true;
          }
          if (req.method === "POST") {
            const current = readRecordingState("ios", target) || activeRecording;
            if (current) {
              sendJson(200, {
                ok: true,
                recording: true,
                startedAt: current.startedAt,
                path: current.path
              });
              return true;
            }
            void readSimDeviceName()
              .then((name) => {
                const dest = join(homedir(), "Desktop", recordingFileName(name));
                const proc = spawn(
                  "/usr/bin/xcrun",
                  ["simctl", "io", target, "recordVideo", "--codec=h264", "--force", dest],
                  {
                    stdio: ["ignore", "ignore", "pipe"]
                  }
                );
                const startedAt = Date.now();
                const rec = { proc, path: dest, startedAt, mode: "simctl", pid: proc.pid };
                activeRecording = rec;
                writeRecordingState("ios", target, { path: dest, startedAt, mode: "simctl", pid: proc.pid });
                proc.once("exit", () => {
                  if (activeRecording === rec) {
                    activeRecording = null;
                    clearRecordingState("ios", target);
                  }
                });
                sendJson(200, { ok: true, recording: true, startedAt, path: dest });
              })
              .catch((error) => {
                sendJson(500, { ok: false, error: error instanceof Error ? error.message : String(error) });
              });
            return true;
          }
          if (req.method === "DELETE") {
            void stopIosRecording()
              .then((result) => sendJson(result.ok ? 200 : 500, result))
              .catch((error) => {
                sendJson(500, { ok: false, error: error instanceof Error ? error.message : String(error) });
              });
            return true;
          }
          res.writeHead(405);
          res.end("method not allowed");
          return true;
        }
        if (parsed.pathname === "/api/reveal-file") {
          if (req.method !== "POST") {
            res.writeHead(405);
            res.end("method not allowed");
            return true;
          }
          const chunks = [];
          req.on("data", (chunk) => chunks.push(chunk));
          req.on("end", () => {
            let filePath = "";
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              filePath = typeof body?.path === "string" ? body.path : "";
            } catch {
              filePath = "";
            }
            const desktop = join(homedir(), "Desktop") + "/";
            const validExt = filePath.endsWith(".png") || filePath.endsWith(".mp4");
            if (!filePath.startsWith(desktop) || !validExt || filePath.includes("..")) {
              res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            execFile("/usr/bin/open", ["-R", filePath], (error) => {
              if (res.writableEnded || res.destroyed) return;
              res.writeHead(error ? 500 : 200, { "Content-Type": "application/json; charset=utf-8" });
              res.end(JSON.stringify({ ok: !error }));
            });
          });
          return true;
        }
        if (parsed.pathname === "/api/flutter-reload") {
          if (req.method === "GET") {
            const payload = JSON.stringify({ ok: true, available: findSingleFlutterRunPid() !== null });
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(payload);
            return true;
          }
          if (req.method === "POST") {
            const result = hotReloadFlutter();
            res.writeHead(result.ok ? 200 : 404, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            });
            res.end(JSON.stringify(result));
            return true;
          }
          res.writeHead(405);
          res.end("method not allowed");
          return true;
        }
        if (
          (req.method === "GET" || req.method === "HEAD") &&
          (parsed.pathname === "/" || parsed.pathname === "/index.html") &&
          parsed.searchParams.get("layout") === "compact"
        ) {
          wrapCompactHtmlResponse(req, res, clientInjection);
        }
      } catch {
        // Leave malformed URLs to the upstream handler.
      }
    }
    return originalEmit.call(this, event, req, res, ...rest);
  };

  // Await dtuhidd check/repair before starting serve-sim so backboardd finishes
  // restarting before SimDeviceLegacyHIDClient binds its Mach connection.
  try {
    await repairDtuhiddInput(target);
  } catch {
    // Older runtimes or unavailable simctl; continue with default HID path.
  }

  process.argv = [
    process.execPath,
    serveSimCli,
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--panes",
    "none",
    "--fit",
    target
  ];
  await import(pathToFileURL(serveSimCli).href);
}
