import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { detectMonitorMaxFps } from "../../shared/display-fps.mjs";
import { runtimeToolPath } from "../../shared/paths.mjs";
import {
  clearRecordingState,
  findFfmpegPath,
  isPidAlive,
  readRecordingState,
  writeRecordingState
} from "../../shared/recording-state.mjs";
import { recordingFileName, screenshotFileName } from "../../shared/screenshot-name.mjs";
import { buildTouchCursorInjection } from "../../shared/touch-cursor.mjs";
import { findSingleFlutterRunPid, hotReloadFlutter } from "../flutter.mjs";
import {
  getFoldStatus,
  readFoldableDisplayConfig,
  resolveFoldableGrpcTouchSize,
  setFoldHingeAngle,
  setFoldPosture
} from "./fold.mjs";
import { getAndroidRotation, toggleAndroidRotation } from "./rotate.mjs";
import { getAndroidSkinResponse, resolveAndroidSkinImage } from "./skin.mjs";

const [portText, serial] = process.argv.slice(2);
const port = Number(portText);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || !/^[A-Za-z0-9._:-]+$/.test(serial ?? "")) {
  throw new Error("Expected a local preview port and Android device serial.");
}
const isEmulator = /^emulator-\d+$/.test(serial);

const host = "127.0.0.1";
const packageRoot = runtimeToolPath("node_modules/serve-emu");
const bundledCli = join(packageRoot, "src/cli.ts");
const uiRoot = join(packageRoot, "dist/ui");
const acceleratedRoot = runtimeToolPath("accelerated-serve-emu/dist");
const settingsPath = join(
  process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
  "antigravity-devices",
  "android-settings.json"
);

function readSavedSettings() {
  const defaults = { maxDimension: 800, h264Bitrate: 4_000_000, maxFps: null, maxFpsCheckedAt: 0 };
  try {
    const raw = JSON.parse(readFileSync(settingsPath, "utf8"));
    const maxDimension =
      Number.isInteger(raw?.maxDimension) && raw.maxDimension >= 0 && raw.maxDimension <= 4096
        ? raw.maxDimension
        : defaults.maxDimension;
    const h264Bitrate =
      Number.isInteger(raw?.h264Bitrate) && raw.h264Bitrate >= 100_000 && raw.h264Bitrate <= 50_000_000
        ? raw.h264Bitrate
        : defaults.h264Bitrate;
    const maxFps = Number.isInteger(raw?.maxFps) && raw.maxFps >= 30 && raw.maxFps <= 480 ? raw.maxFps : null;
    const maxFpsCheckedAt = typeof raw?.maxFpsCheckedAt === "number" ? raw.maxFpsCheckedAt : 0;
    return { maxDimension, h264Bitrate, maxFps, maxFpsCheckedAt };
  } catch {
    return defaults;
  }
}

function saveSettings(settings) {
  try {
    mkdirSync(dirname(settingsPath), { recursive: true });
    const existing = readSavedSettings();
    writeFileSync(
      settingsPath,
      JSON.stringify(
        {
          maxDimension: settings.maxDimension ?? existing.maxDimension,
          h264Bitrate: settings.h264Bitrate ?? existing.h264Bitrate,
          ...(settings.maxFps != null
            ? { maxFps: settings.maxFps, maxFpsCheckedAt: settings.maxFpsCheckedAt ?? Date.now() }
            : existing.maxFps != null
              ? { maxFps: existing.maxFps, maxFpsCheckedAt: existing.maxFpsCheckedAt }
              : {})
        },
        null,
        2
      ) + "\n"
    );
  } catch {
    // Ignore cache write errors; in-memory session settings still apply.
  }
}

const initialSettings = readSavedSettings();
let maxFps = initialSettings.maxFps;
if (maxFps === null) {
  maxFps = detectMonitorMaxFps();
  saveSettings({ maxFps, maxFpsCheckedAt: Date.now() });
} else {
  setTimeout(() => {
    const fresh = detectMonitorMaxFps();
    if (fresh !== maxFps) saveSettings({ maxFps: fresh, maxFpsCheckedAt: Date.now() });
  }, 0).unref?.();
}

let deviceNamePromise = null;
function androidDeviceName() {
  deviceNamePromise ??= (async () => {
    try {
      const args = isEmulator
        ? ["adb", "-s", serial, "emu", "avd", "name"]
        : ["adb", "-s", serial, "shell", "getprop", "ro.product.model"];
      const proc = Bun.spawn(args, {
        stdout: "pipe",
        stderr: "pipe"
      });
      const text = (await new Response(proc.stdout).text()).trim();
      const code = await proc.exited;
      const name = text.split(/\r?\n/)[0]?.trim();
      return code === 0 && name ? name : serial;
    } catch {
      return serial;
    }
  })();
  return deviceNamePromise;
}

let activeRecording = null;

async function waitForFileReady(filePath, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  let lastSize = -1;
  while (Date.now() < deadline) {
    if (existsSync(filePath)) {
      const size = statSync(filePath).size;
      if (size > 0 && size === lastSize) return true;
      lastSize = size;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return existsSync(filePath) && statSync(filePath).size > 0;
}

async function waitForRemoteScreenrecordExit(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const check = Bun.spawn(["adb", "-s", serial, "shell", "pidof", "screenrecord"], {
      stdout: "pipe",
      stderr: "ignore"
    });
    const out = (await new Response(check.stdout).text()).trim();
    await check.exited;
    if (!out) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

async function readAndroidShowTouches() {
  try {
    const proc = Bun.spawn(["adb", "-s", serial, "shell", "settings", "get", "system", "show_touches"], {
      stdout: "pipe",
      stderr: "ignore"
    });
    const out = (await new Response(proc.stdout).text()).trim();
    await proc.exited;
    return out || "0";
  } catch {
    return "0";
  }
}

async function writeAndroidShowTouches(value) {
  try {
    const proc = Bun.spawn(["adb", "-s", serial, "shell", "settings", "put", "system", "show_touches", String(value)], {
      stdout: "ignore",
      stderr: "ignore"
    });
    await proc.exited;
  } catch {
    // Ignore transient settings write error.
  }
}

async function stopAndroidRecording() {
  const localRec = activeRecording;
  const sharedRec = readRecordingState("android", serial);
  const rec = localRec || sharedRec;
  if (!rec) return { ok: true, recording: false, path: null };
  activeRecording = null;
  clearRecordingState("android", serial);

  const restoreShowTouches = async () => {
    if (rec.previousShowTouches !== undefined && rec.previousShowTouches !== "1") {
      await writeAndroidShowTouches(rec.previousShowTouches === "null" ? "0" : rec.previousShowTouches);
    }
  };

  if (rec.mode === "emu-screenrecord") {
    const stopProc = Bun.spawn(["adb", "-s", serial, "emu", "screenrecord", "stop"], {
      stdout: "ignore",
      stderr: "pipe"
    });
    await stopProc.exited;
    await restoreShowTouches();
    const tempPath = rec.tempPath || rec.path;
    const ready = await waitForFileReady(tempPath, 5000);
    if (!ready) {
      try {
        if (tempPath !== rec.path && existsSync(tempPath)) unlinkSync(tempPath);
      } catch {
        // Ignore cleanup error.
      }
      return { ok: false, recording: false, path: rec.path, error: "Emulator recording produced no output." };
    }
    const ffmpeg = findFfmpegPath();
    const conv = Bun.spawn(
      [
        ffmpeg,
        "-y",
        "-i",
        tempPath,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-c:a",
        "aac",
        rec.path
      ],
      { stdout: "ignore", stderr: "pipe" }
    );
    const [convStderr, convCode] = await Promise.all([new Response(conv.stderr).text(), conv.exited]);
    try {
      if (tempPath !== rec.path && existsSync(tempPath)) unlinkSync(tempPath);
    } catch {
      // Ignore cleanup error.
    }
    if (convCode !== 0 || !existsSync(rec.path)) {
      return {
        ok: false,
        recording: false,
        path: rec.path,
        error: convStderr.trim() || "Failed to convert recording to MP4. Install ffmpeg (brew install ffmpeg)."
      };
    }
    return { ok: true, recording: false, path: rec.path };
  }

  try {
    const killProc = Bun.spawn(["adb", "-s", serial, "shell", "pkill", "-INT", "screenrecord"], {
      stdout: "ignore",
      stderr: "ignore"
    });
    await killProc.exited;
  } catch {
    // Fall back to signaling the spawned adb process directly.
  }
  if (localRec?.proc) {
    try {
      localRec.proc.kill("SIGINT");
    } catch {
      // Already exited.
    }
    await Promise.race([localRec.proc.exited, new Promise((resolve) => setTimeout(resolve, 4000))]);
  } else if (sharedRec?.pid && isPidAlive(sharedRec.pid)) {
    try {
      process.kill(sharedRec.pid, "SIGINT");
    } catch {
      // Already exited.
    }
  }
  await waitForRemoteScreenrecordExit(5000);
  await restoreShowTouches();
  const pull = Bun.spawn(["adb", "-s", serial, "pull", rec.remotePath, rec.path], {
    stdout: "pipe",
    stderr: "pipe"
  });
  const pullCode = await pull.exited;
  const cleanup = Bun.spawn(["adb", "-s", serial, "shell", "rm", "-f", rec.remotePath], {
    stdout: "ignore",
    stderr: "ignore"
  });
  await cleanup.exited.catch(() => {});
  return { ok: pullCode === 0 && existsSync(rec.path), recording: false, path: rec.path };
}

process.once("exit", () => {
  if (activeRecording) {
    if (activeRecording.mode === "emu-screenrecord") {
      try {
        Bun.spawnSync(["adb", "-s", serial, "emu", "screenrecord", "stop"]);
      } catch {
        // Ignore cleanup error.
      }
    } else if (activeRecording.proc) {
      try {
        activeRecording.proc.kill("SIGINT");
      } catch {
        // Ignore cleanup error.
      }
    }
    if (activeRecording.previousShowTouches !== undefined && activeRecording.previousShowTouches !== "1") {
      try {
        const val = activeRecording.previousShowTouches === "null" ? "0" : activeRecording.previousShowTouches;
        Bun.spawnSync(["adb", "-s", serial, "shell", "settings", "put", "system", "show_touches", String(val)]);
      } catch {
        // Ignore cleanup error.
      }
    }
    clearRecordingState("android", serial);
    activeRecording = null;
  }
});

const androidTouchCursorInjection = buildTouchCursorInjection(".device-frame .device canvas");
const androidSplitBridgeInjection = `
<style id="ag-android-split-style">
@media (max-width: 280px) {
  #root:has(.compact-layout) > header {
    padding: 0.25rem 0.375rem 0.25rem 0.5rem;
    gap: 0.25rem;
  }
  #root:has(.compact-layout) > .android-tools {
    padding: 0.25rem 0.5rem 0.25rem 0.125rem;
  }
  #root:has(.compact-layout) > .android-tools > summary {
    padding: 0 0.375rem;
    gap: 0.25rem;
  }
  #root:has(.compact-layout) > .android-tools > summary > span:not([class]) {
    display: none;
  }
  #root:has(.compact-layout) .compact-actions {
    gap: 0.25rem;
    padding: 0.25rem;
  }
  #root:has(.compact-layout) .compact-actions button {
    padding-inline: 0.375rem;
  }
}
</style>
<script id="ag-android-split-script">
(() => {
  window.addEventListener("pointerdown", () => {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: "ag-focus-frame", rearm: false }, "*");
      } catch {}
    }
  }, true);
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    if (event.data && event.data.type === "ag-focus") {
      try { window.focus(); } catch {}
    }
  });
})();
</script>
`;
const androidPageInjection = androidTouchCursorInjection + androidSplitBridgeInjection;

function serveWithPluginUI(options) {
  const assets = new Set(readdirSync(join(uiRoot, "assets")));
  return Bun.serve({
    ...options,
    async fetch(request, server) {
      const url = new URL(request.url);
      const asset = url.pathname.slice("/assets/".length);
      const page = url.pathname === "/" || url.pathname === "/index.html";
      const localAsset = url.pathname.startsWith("/assets/") && assets.has(asset);
      if (url.pathname === "/api/software-keyboard") {
        if (request.method === "GET") {
          const response = await options.fetch(request, server);
          if (!response?.ok) return response;
          const data = await response.json().catch(() => null);
          if (data?.softwareKeyboard?.enabled) {
            try {
              const cur = Bun.spawn(
                ["adb", "-s", serial, "shell", "settings", "get", "secure", "default_input_method"],
                {
                  stdout: "pipe",
                  stderr: "pipe"
                }
              );
              const currentIme = (await new Response(cur.stdout).text()).trim();
              await cur.exited;
              if (/imehelper|TestInputMethodService|adbkeyboard/i.test(currentIme)) {
                data.softwareKeyboard.enabled = false;
              }
            } catch {
              // Keep upstream state if IME query fails.
            }
          }
          return Response.json(data, { headers: { "Cache-Control": "no-store" } });
        }
        if (request.method === "POST") {
          const bodyText = await request.text();
          const body = (() => {
            try {
              return JSON.parse(bodyText);
            } catch {
              return null;
            }
          })();
          const forwarded = new Request(request.url, {
            method: request.method,
            headers: request.headers,
            body: bodyText
          });
          const response = await options.fetch(forwarded, server);
          if (response?.ok && body?.enabled === true) {
            try {
              const cur = Bun.spawn(
                ["adb", "-s", serial, "shell", "settings", "get", "secure", "default_input_method"],
                {
                  stdout: "pipe",
                  stderr: "pipe"
                }
              );
              const currentIme = (await new Response(cur.stdout).text()).trim();
              await cur.exited;
              if (/imehelper|TestInputMethodService|adbkeyboard/i.test(currentIme)) {
                const list = Bun.spawn(["adb", "-s", serial, "shell", "ime", "list", "-s"], {
                  stdout: "pipe",
                  stderr: "pipe"
                });
                const imes = (await new Response(list.stdout).text())
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean);
                await list.exited;
                const preferred =
                  imes.find((id) => /LatinIME|Gboard/i.test(id)) ||
                  imes.find((id) => !/imehelper|TestInputMethodService|VoiceInputMethodService|adbkeyboard/i.test(id));
                if (preferred) {
                  const set = Bun.spawn(["adb", "-s", serial, "shell", "ime", "set", preferred], {
                    stdout: "pipe",
                    stderr: "pipe"
                  });
                  await set.exited;
                }
              }
            } catch {
              // Keep show_ime_with_hard_keyboard result even if IME switch fails.
            }
          }
          return response;
        }
      }
      if (request.method === "GET" && url.pathname === "/api/device-skin") {
        return Response.json(getAndroidSkinResponse(serial), {
          headers: { "Cache-Control": "no-store" }
        });
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/device-skin/image/")) {
        const fileName = decodeURIComponent(url.pathname.slice("/api/device-skin/image/".length));
        const imagePath = resolveAndroidSkinImage(serial, fileName);
        if (!imagePath) return new Response("not found", { status: 404 });
        const file = Bun.file(imagePath);
        return new Response(file, {
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            "Cache-Control": "private, max-age=3600"
          }
        });
      }
      if (url.pathname === "/api/flutter-reload") {
        if (request.method === "GET") {
          return Response.json(
            { ok: true, available: findSingleFlutterRunPid() !== null },
            {
              headers: { "Cache-Control": "no-store" }
            }
          );
        }
        if (request.method === "POST") {
          const result = hotReloadFlutter();
          return Response.json(result, {
            status: result.ok ? 200 : 404,
            headers: { "Cache-Control": "no-store" }
          });
        }
        return new Response("method not allowed", { status: 405 });
      }
      if (url.pathname === "/api/fold") {
        try {
          if (request.method === "GET") {
            return Response.json(
              { ok: true, fold: await getFoldStatus(serial) },
              { headers: { "Cache-Control": "no-store" } }
            );
          }
          if (request.method === "POST") {
            const body = await request.json().catch(() => null);
            if (body && typeof body === "object" && typeof body.hingeAngle === "number") {
              return Response.json(
                { ok: true, fold: await setFoldHingeAngle(serial, body.hingeAngle) },
                { headers: { "Cache-Control": "no-store" } }
              );
            }
            const posture = body && typeof body === "object" ? body.posture : null;
            if (posture !== "closed" && posture !== "half_opened" && posture !== "opened") {
              return Response.json({ ok: false, error: "posture or hingeAngle required" }, { status: 400 });
            }
            return Response.json(
              { ok: true, fold: await setFoldPosture(serial, posture) },
              { headers: { "Cache-Control": "no-store" } }
            );
          }
          return new Response("method not allowed", { status: 405 });
        } catch (err) {
          return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
        }
      }
      if (request.method === "GET" && url.pathname === "/api/rotate") {
        const rotation = await getAndroidRotation(serial);
        const orientation = typeof rotation === "number" ? (rotation % 2 === 1 ? "landscape" : "portrait") : null;
        return Response.json({ ok: true, rotation, orientation });
      }
      if (request.method === "POST" && url.pathname === "/api/rotate") {
        const result = await toggleAndroidRotation(serial);
        const orientation =
          typeof result.rotation === "number" ? (result.rotation % 2 === 1 ? "landscape" : "portrait") : null;
        return Response.json(
          { ok: result.ok, rotation: result.rotation, orientation },
          { status: result.ok ? 200 : 500 }
        );
      }
      if (request.method === "POST" && url.pathname === "/api/screenshot-save") {
        const cap = Bun.spawn(["adb", "-s", serial, "exec-out", "screencap", "-p"], {
          stdout: "pipe",
          stderr: "pipe"
        });
        const raw = Buffer.from(await new Response(cap.stdout).arrayBuffer());
        const code = await cap.exited;
        const pngStart = raw.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const png = pngStart === -1 ? null : raw.subarray(pngStart);
        if (code !== 0 || !png || png.byteLength === 0) {
          return Response.json({ ok: false }, { status: 500 });
        }
        const dest = join(homedir(), "Desktop", screenshotFileName(await androidDeviceName()));
        writeFileSync(dest, png);
        const preview = "data:image/png;base64," + png.toString("base64");
        return Response.json({ ok: true, path: dest, preview });
      }
      if (url.pathname === "/api/record") {
        if (request.method === "GET") {
          const current = readRecordingState("android", serial) || activeRecording;
          return Response.json(
            {
              ok: true,
              recording: Boolean(current),
              startedAt: current?.startedAt ?? null,
              path: current?.path ?? null
            },
            { headers: { "Cache-Control": "no-store" } }
          );
        }
        if (request.method === "POST") {
          const current = readRecordingState("android", serial) || activeRecording;
          if (current) {
            return Response.json(
              {
                ok: true,
                recording: true,
                startedAt: current.startedAt,
                path: current.path
              },
              { headers: { "Cache-Control": "no-store" } }
            );
          }
          const startedAt = Date.now();
          const deviceName = await androidDeviceName();
          const previousShowTouches = await readAndroidShowTouches();
          if (previousShowTouches !== "1") {
            await writeAndroidShowTouches("1");
          }
          if (isEmulator) {
            const dest = join(homedir(), "Desktop", recordingFileName(deviceName));
            const tempPath = join(
              tmpdir(),
              `ag-emu-record-${serial.replace(/[^A-Za-z0-9._-]/g, "_")}-${startedAt}.webm`
            );
            const startProc = Bun.spawn(["adb", "-s", serial, "emu", "screenrecord", "start", tempPath], {
              stdout: "pipe",
              stderr: "pipe"
            });
            const [stdout, stderr, code] = await Promise.all([
              new Response(startProc.stdout).text(),
              new Response(startProc.stderr).text(),
              startProc.exited
            ]);
            if (code !== 0 || /KO:/i.test(stdout) || /error/i.test(stderr)) {
              if (previousShowTouches !== "1") {
                await writeAndroidShowTouches(previousShowTouches === "null" ? "0" : previousShowTouches);
              }
              return Response.json(
                { ok: false, error: (stderr || stdout || "Emulator screenrecord failed").trim() },
                { status: 500, headers: { "Cache-Control": "no-store" } }
              );
            }
            const rec = { path: dest, tempPath, startedAt, mode: "emu-screenrecord", previousShowTouches };
            activeRecording = rec;
            writeRecordingState("android", serial, rec);
            return Response.json(
              { ok: true, recording: true, startedAt, path: dest },
              { headers: { "Cache-Control": "no-store" } }
            );
          }
          const dest = join(homedir(), "Desktop", recordingFileName(deviceName));
          const remotePath = `/sdcard/ag-record-${startedAt}.mp4`;
          const proc = Bun.spawn(["adb", "-s", serial, "shell", "screenrecord", remotePath], {
            stdout: "ignore",
            stderr: "pipe"
          });
          const rec = {
            proc,
            remotePath,
            path: dest,
            startedAt,
            mode: "adb-screenrecord",
            pid: proc.pid,
            previousShowTouches
          };
          activeRecording = rec;
          writeRecordingState("android", serial, {
            remotePath,
            path: dest,
            startedAt,
            mode: "adb-screenrecord",
            pid: proc.pid,
            previousShowTouches
          });
          void proc.exited.then(() => {
            if (activeRecording === rec) {
              activeRecording = null;
              clearRecordingState("android", serial);
            }
          });
          return Response.json(
            { ok: true, recording: true, startedAt, path: dest },
            { headers: { "Cache-Control": "no-store" } }
          );
        }
        if (request.method === "DELETE") {
          const result = await stopAndroidRecording();
          return Response.json(result, {
            status: result.ok ? 200 : 500,
            headers: { "Cache-Control": "no-store" }
          });
        }
        return new Response("method not allowed", { status: 405 });
      }
      if (request.method === "POST" && url.pathname === "/api/reveal-file") {
        const body = await request.json().catch(() => null);
        const target = typeof body?.path === "string" ? body.path : "";
        const desktop = join(homedir(), "Desktop") + "/";
        const validExt = target.endsWith(".png") || target.endsWith(".mp4");
        if (!target.startsWith(desktop) || !validExt || target.includes("..")) {
          return Response.json({ ok: false }, { status: 400 });
        }
        const proc = Bun.spawn(["/usr/bin/open", "-R", target], { stdout: "pipe", stderr: "pipe" });
        const code = await proc.exited;
        return Response.json({ ok: code === 0 }, { status: code === 0 ? 200 : 500 });
      }
      if (request.method === "PATCH" && url.pathname === "/api/stream-settings") {
        const response = await options.fetch(request, server);
        if (response?.ok) {
          void response
            .clone()
            .json()
            .then((data) => {
              if (typeof data?.maxDimension === "number" && typeof data?.h264Bitrate === "number") {
                saveSettings(data);
              }
            })
            .catch(() => {});
        }
        return response;
      }
      if (!["GET", "HEAD"].includes(request.method) || !(page || localAsset)) {
        return options.fetch(request, server);
      }

      // Let the backend apply its own HTTP guards before replacing a static file.
      url.pathname = "/index.html";
      const response = await options.fetch(
        new Request(url, {
          headers: request.headers,
          method: request.method
        }),
        server
      );
      if (!response || (!response.ok && response.status !== 404)) return response;
      // The vendored gRPC streamer omits its HTML shell and returns 404 here.
      await response.body?.cancel();
      const file = Bun.file(page ? join(uiRoot, "index.html") : join(uiRoot, "assets", asset));
      const headers = new Headers(response.headers);
      headers.delete("Content-Length");
      headers.set("Content-Type", file.type);
      if (page && request.method !== "HEAD") {
        const html = await file.text();
        const closeBody = html.lastIndexOf("</body>");
        const injected =
          closeBody !== -1
            ? html.slice(0, closeBody) + androidPageInjection + html.slice(closeBody)
            : html + androidPageInjection;
        return new Response(injected, { headers });
      }
      return new Response(request.method === "HEAD" ? null : file, { headers });
    }
  });
}

async function openAcceleratedPreview() {
  if (process.platform !== "darwin" || !existsSync(join(acceleratedRoot, "server.js"))) return;
  if (!process.env.SERVE_EMU_FFMPEG) {
    const ffmpeg = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/opt/local/bin/ffmpeg"].find((candidate) =>
      existsSync(candidate)
    );
    if (ffmpeg) process.env.SERVE_EMU_FFMPEG = ffmpeg;
  }
  const { startServer } = await import(join(acceleratedRoot, "server.js"));
  const { findEmulatorGrpcEndpoint } = await import(join(acceleratedRoot, "emulator-grpc.js"));
  const { startGrpcSession } = await import(join(acceleratedRoot, "grpc-session.js"));
  const { startEmuSession } = await import(join(acceleratedRoot, "stream-session.js"));

  function existingEndpoint(target) {
    // Reuse an existing authenticated endpoint. Never enable an emulator endpoint.
    const endpoint = findEmulatorGrpcEndpoint(target);
    if (!endpoint?.port || !endpoint.token) throw new Error("No authenticated emulator gRPC endpoint.");
    return endpoint;
  }

  let streamMode = "scrcpy";
  let inputSource = "scrcpy";
  let resolveTouchSize;
  if (isEmulator) {
    try {
      const endpoint = existingEndpoint(serial);
      const foldableDisplay = readFoldableDisplayConfig(endpoint.avdName, serial);
      resolveTouchSize = foldableDisplay
        ? (image) => resolveFoldableGrpcTouchSize(image.width, image.height, foldableDisplay)
        : undefined;
      streamMode = "grpc-screenshot";
      inputSource = "grpc";
    } catch (error) {
      console.error("Accelerated gRPC capture unavailable; using scrcpy streamer:", error.message);
    }
  }
  return startServer(
    {
      host,
      port,
      serial,
      streamMode,
      ...(streamMode === "grpc-screenshot" ? { grpcImageMode: "mmap", encoder: "software" } : {}),
      inputSource,
      maxFps,
      maxSize: initialSettings.maxDimension,
      bitRate: initialSettings.h264Bitrate
    },
    {
      serve: serveWithPluginUI,
      openSession: (options) =>
        options.mode === "grpc-screenshot"
          ? startGrpcSession({ ...options, resolveTouchSize }, { runtime: { ensureEndpoint: existingEndpoint } })
          : startEmuSession(options)
    }
  );
}

const preview = await openAcceleratedPreview().catch((error) => {
  console.error("Plugin Android server unavailable; using the bundled scrcpy CLI:", error.message);
});
if (preview) {
  let idleMonitor = null;
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    if (idleMonitor) clearInterval(idleMonitor);
    await preview.stop();
    process.exit(0);
  };
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, shutdown);
  }
  if (!isEmulator) {
    let hadClient = false;
    let idleSince = 0;
    idleMonitor = setInterval(async () => {
      if (stopping) return;
      try {
        const res = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(800) });
        const data = res.ok ? await res.json() : null;
        const clients = typeof data?.clients === "number" ? data.clients : 0;
        if (clients > 0) {
          hadClient = true;
          idleSince = 0;
        } else if (hadClient) {
          if (!idleSince) idleSince = Date.now();
          if (Date.now() - idleSince >= 3_000) {
            void shutdown();
          }
        }
      } catch {
        // Ignore transient health check errors.
      }
    }, 1_000);
    idleMonitor.unref?.();
  }
} else {
  process.argv = [
    process.execPath,
    bundledCli,
    "--host",
    host,
    "--port",
    portText,
    "--serial",
    serial,
    "--max-fps",
    String(maxFps),
    "--max-size",
    String(initialSettings.maxDimension),
    "--bit-rate",
    String(initialSettings.h264Bitrate)
  ];
  await import(bundledCli);
}
