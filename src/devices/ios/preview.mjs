import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Server } from "node:http";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { findSingleFlutterRunPid, hotReloadFlutter } from "../flutter.mjs";

const execFileAsync = promisify(execFile);

const udidPattern = /^[0-9A-F]{8}-([0-9A-F]{4}-){3}[0-9A-F]{12}$/i;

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

  const originalEmit = Server.prototype.emit;
  Server.prototype.emit = function patchedEmit(event, req, res, ...rest) {
    if (event === "request" && req && res) {
      try {
        const parsed = new URL(req.url || "/", "http://127.0.0.1");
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

  // Run dtuhidd reset asynchronously so it does not block serve-sim startup / TTFF.
  void (async () => {
    try {
      const dtuhiddKey = "com.apple.coredevice.dtuhidd.active";
      const { stdout } = await execFileAsync(
        "/usr/bin/xcrun",
        ["simctl", "spawn", target, "notifyutil", "-g", dtuhiddKey],
        {
          encoding: "utf8",
          timeout: 5000
        }
      );
      if (stdout.trim() === `${dtuhiddKey} 1`) {
        await execFileAsync("/usr/bin/xcrun", ["simctl", "spawn", target, "notifyutil", "-s", dtuhiddKey, "0"], {
          timeout: 5000
        });
        await execFileAsync(
          "/usr/bin/xcrun",
          ["simctl", "spawn", target, "launchctl", "kickstart", "-k", "system/com.apple.backboardd"],
          { timeout: 5000 }
        );
      }
    } catch {
      // Older runtimes or unavailable simctl; continue with default HID path.
    }
  })();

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
