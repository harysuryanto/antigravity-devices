import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { promisify } from "node:util";
import { findAgentDevice } from "../server/settings.mjs";
import { runtimeToolPath } from "../shared/paths.mjs";
import { setFoldHingeAngle, setFoldPosture } from "./android/fold.mjs";
import { invalidateDeviceCache, resolveDevice } from "./registry.mjs";

const exec = promisify(execFile);
const VALID_ACTIONS = new Set(["press", "click", "fill", "longpress", "scroll", "back", "home"]);
const VALID_DIRECTIONS = new Set(["up", "down", "left", "right", "top", "bottom"]);
const VALID_WAIT_MODES = new Set(["stable", "text", "absent"]);

export function buildTargetArgs(device) {
  if (device.platform === "ios") {
    return ["--platform", "ios", "--udid", device.target];
  }
  if (device.platform === "android") {
    return ["--platform", "android", "--serial", device.target];
  }
  throw new Error(`Unsupported platform: ${device.platform}`);
}

export function buildActArgs({ action, target, text, direction, until, settle = true }) {
  if (!VALID_ACTIONS.has(action)) {
    throw new Error(`Unsupported action "${action}". Use one of: ${[...VALID_ACTIONS].join(", ")}.`);
  }
  const args = [action];
  if (action === "press" || action === "click" || action === "longpress") {
    if (typeof target !== "string" || !target.trim()) {
      throw new Error(`Action "${action}" requires a target (e.g. @e12, label, or selector).`);
    }
    args.push(target.trim());
  } else if (action === "fill") {
    if (typeof target !== "string" || !target.trim()) {
      throw new Error('Action "fill" requires a target.');
    }
    if (typeof text !== "string") {
      throw new Error('Action "fill" requires text.');
    }
    args.push(target.trim(), text);
  } else if (action === "scroll") {
    const dir = typeof direction === "string" ? direction.trim().toLowerCase() : "down";
    if (!VALID_DIRECTIONS.has(dir)) {
      throw new Error(`Invalid scroll direction "${dir}". Use one of: ${[...VALID_DIRECTIONS].join(", ")}.`);
    }
    args.push(dir);
    if (typeof until === "string" && until.trim()) {
      args.push("--until", until.trim());
    }
  }
  if (settle && action !== "home") {
    args.push("--settle");
  }
  return args;
}

export function buildWaitArgs({ mode = "stable", value, timeoutMs }) {
  if (!VALID_WAIT_MODES.has(mode)) {
    throw new Error(`Unsupported wait mode "${mode}". Use one of: ${[...VALID_WAIT_MODES].join(", ")}.`);
  }
  const args = ["wait", mode];
  if (mode === "text" || mode === "absent") {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`Wait mode "${mode}" requires a non-empty value.`);
    }
    args.push(value.trim());
  }
  if (typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    args.push("--timeout", String(Math.round(timeoutMs)));
  }
  return args;
}

export function resolveSafeCwd() {
  try {
    const cwd = process.cwd();
    if (cwd && existsSync(cwd)) return cwd;
  } catch {
    // process.cwd() throws ENOENT (uv_cwd) if the MCP server's working directory was deleted.
  }
  const home = homedir();
  if (home && existsSync(home)) return home;
  return tmpdir();
}

async function runAgentDevice(device, commandArgs, timeout = 30_000) {
  const bin = findAgentDevice();
  if (!bin) {
    throw new Error(
      "agent-device is not installed or not on PATH. Install agent-device to use UI snapshot and interaction tools " +
        "(Tier 1 tools like device_list, device_open, and device_screenshot still work without it)."
    );
  }
  const args = [...commandArgs, ...buildTargetArgs(device)];
  try {
    const { stdout, stderr } = await exec(bin, args, {
      cwd: resolveSafeCwd(),
      timeout,
      maxBuffer: 10 * 1024 * 1024
    });
    return (stdout || stderr || "").trim();
  } catch (error) {
    invalidateDeviceCache();
    const output = [error?.stdout, error?.stderr].filter(Boolean).join("\n").trim();
    throw new Error(output || error?.message || "agent-device command failed.");
  }
}

async function requireRunningDevice(id) {
  const device = await resolveDevice(id);
  if (device.state !== "running") {
    throw new Error(`${device.name} is not running. Call device_open first.`);
  }
  return device;
}

export async function deviceSnapshot({ id, interactive = true }) {
  const device = await requireRunningDevice(id);
  const args = interactive ? ["snapshot", "-i"] : ["snapshot"];
  const output = await runAgentDevice(device, args);
  return { device, snapshot: output };
}

export async function deviceOpenApp({ id, app }) {
  if (typeof app !== "string" || !app.trim() || app.length > 500) {
    throw new Error("Provide an app bundle ID, package name, or deep-link URL.");
  }
  const device = await requireRunningDevice(id);
  const output = await runAgentDevice(device, ["open", app.trim(), "--foreground"], 45_000);
  return { device, app: app.trim(), output };
}

async function foldIosSimulator(device, action, angle) {
  const serveSimCli = runtimeToolPath("node_modules/serve-sim/dist/serve-sim.js");
  if (!existsSync(serveSimCli)) {
    throw new Error("iOS folding requires the bundled serve-sim package.");
  }
  const hingeAngle =
    typeof angle === "number" && Number.isFinite(angle)
      ? Math.max(0, Math.min(180, Math.round(angle)))
      : action === "fold"
        ? 0
        : 180;
  try {
    await exec(process.execPath, [serveSimCli, "fold", String(hingeAngle), "-d", device.target], {
      cwd: resolveSafeCwd(),
      timeout: 15_000,
      maxBuffer: 2 * 1024 * 1024
    });
  } catch (error) {
    const detail = [error?.stderr, error?.stdout].filter(Boolean).join("\n").trim();
    throw new Error(detail || error?.message || "Could not fold iOS simulator. Open the iPhone Duo preview first.");
  }
  const posture = hingeAngle <= 30 ? "closed" : hingeAngle >= 150 ? "opened" : "half_opened";
  return { supported: true, posture, hingeAngle };
}

export async function deviceAct({ id, action, target, text, direction, until, angle, settle = true }) {
  const device = await requireRunningDevice(id);
  if (action === "fold" || action === "unfold") {
    const verb = action === "fold" ? "Folded" : "Unfolded";
    if (device.platform === "ios") {
      const fold = await foldIosSimulator(device, action, angle);
      return { device, action, fold, output: `${verb} ${device.name}: ${fold.posture} (${fold.hingeAngle}°).` };
    }
    if (device.platform === "android") {
      const fold =
        typeof angle === "number" && Number.isFinite(angle)
          ? await setFoldHingeAngle(device.target, angle)
          : await setFoldPosture(device.target, action === "fold" ? "closed" : "opened");
      const angleText = typeof fold.hingeAngle === "number" ? ` (${fold.hingeAngle}°)` : "";
      return { device, action, fold, output: `${verb} ${device.name}: ${fold.posture}${angleText}.` };
    }
    throw new Error("Fold and unfold are only supported on foldable Android emulators and iPhone Duo simulators.");
  }
  const args = buildActArgs({ action, target, text, direction, until, settle });
  const output = await runAgentDevice(device, args);
  return { device, action, output };
}

export async function deviceWait({ id, mode = "stable", value, timeoutMs }) {
  const device = await requireRunningDevice(id);
  const args = buildWaitArgs({ mode, value, timeoutMs });
  const timeout = typeof timeoutMs === "number" && timeoutMs > 0 ? Math.min(timeoutMs + 5_000, 120_000) : 30_000;
  const output = await runAgentDevice(device, args, timeout);
  return { device, mode, output };
}
