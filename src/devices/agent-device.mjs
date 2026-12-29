import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { promisify } from "node:util";
import {
  getDeviceSnapshotViewport,
  normalizePoint,
  normalizeRect,
  parseCoordinateTarget,
  resolveCachedTarget,
  sanitizeEventLabel,
  setDeviceSnapshotCache
} from "../server/agent-events.mjs";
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

export function parseJsonOutput(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export function extractSnapshotGeometry(parsed) {
  const root = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
  if (!root || typeof root !== "object") return null;
  const vp = root.viewport || root.screenViewport || root.displayViewport;
  const viewport =
    vp && typeof vp.width === "number" && vp.width > 0 && typeof vp.height === "number" && vp.height > 0
      ? { width: vp.width, height: vp.height }
      : null;
  const refs = new Map();
  const nodes = Array.isArray(root.nodes) ? root.nodes : Array.isArray(root.elements) ? root.elements : [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const rawRef = typeof node.ref === "string" ? node.ref.trim() : "";
    const rect = node.rect || node.bounds || node.frame;
    if (!rawRef || !rect || typeof rect.x !== "number" || typeof rect.y !== "number") continue;
    const key = rawRef.startsWith("@") ? rawRef : `@${rawRef}`;
    const rawLabel = node.label ?? node.text ?? node.name ?? "";
    const label = typeof rawLabel === "string" ? rawLabel.trim() : "";
    refs.set(key, {
      x: rect.x,
      y: rect.y,
      width: typeof rect.width === "number" ? rect.width : 0,
      height: typeof rect.height === "number" ? rect.height : 0,
      ...(label ? { label } : {})
    });
  }
  if (!viewport && refs.size === 0) return null;
  return { viewport, refs };
}

export function extractDispatchedTarget(parsed, viewport) {
  if (!parsed || typeof parsed !== "object" || !viewport) return { point: null, rect: null };
  const root = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
  const rawRect = root.rect || root.bounds || root.frame;
  const rect = rawRect ? normalizeRect(rawRect, viewport) : null;
  let point = null;
  if (typeof root.x === "number" && typeof root.y === "number") {
    point = normalizePoint(root.x, root.y, viewport);
  } else {
    const pt = root.point || root.coordinates || root.dispatchedPoint;
    if (pt && typeof pt.x === "number" && typeof pt.y === "number") {
      point = normalizePoint(pt.x, pt.y, viewport);
    } else if (rawRect && typeof rawRect.x === "number" && typeof rawRect.y === "number") {
      const cx = rawRect.x + (typeof rawRect.width === "number" ? rawRect.width / 2 : 0);
      const cy = rawRect.y + (typeof rawRect.height === "number" ? rawRect.height / 2 : 0);
      point = normalizePoint(cx, cy, viewport);
    }
  }
  return { point, rect };
}

export function extractDispatchedPoint(parsed, viewport) {
  return extractDispatchedTarget(parsed, viewport).point;
}

function formatSnapshotFallback(parsed, raw) {
  const root = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
  if (typeof root?.snapshot === "string") return root.snapshot;
  if (typeof root?.text === "string") return root.text;
  const nodes = Array.isArray(root?.nodes) ? root.nodes : Array.isArray(root?.elements) ? root.elements : null;
  if (!nodes) return raw;
  return nodes
    .map((node) => {
      const ref = node.ref ? (node.ref.startsWith("@") ? node.ref : `@${node.ref}`) : "";
      const role = node.role || node.type || "";
      const label = node.label ?? node.text ?? node.name ?? "";
      const value = node.value ? ` value=${JSON.stringify(String(node.value))}` : "";
      const header = [ref, role ? `[${role}]` : "", label ? JSON.stringify(String(label)) : ""]
        .filter(Boolean)
        .join(" ");
      return `${header}${value}`;
    })
    .filter(Boolean)
    .join("\n");
}

function formatActionOutput(parsed, raw) {
  const root = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
  if (typeof root?.output === "string") return root.output;
  if (typeof root?.message === "string") return root.message;
  if (typeof parsed?.message === "string") return parsed.message;
  return raw;
}

export async function deviceSnapshot({ id, interactive = true }, { onActionStart, onActionDone } = {}) {
  const device = await requireRunningDevice(id);
  onActionStart?.({ device, interactive });
  const args = interactive ? ["snapshot", "-i", "--json"] : ["snapshot", "--json"];
  const raw = await runAgentDevice(device, args);
  const parsed = parseJsonOutput(raw);
  onActionDone?.({ device, interactive });
  if (parsed) {
    const geometry = extractSnapshotGeometry(parsed);
    if (geometry) setDeviceSnapshotCache(device.id, geometry);
    return { device, snapshot: formatSnapshotFallback(parsed, raw) };
  }
  return { device, snapshot: raw };
}

export async function deviceOpenApp({ id, app }, { onActionStart } = {}) {
  if (typeof app !== "string" || !app.trim() || app.length > 500) {
    throw new Error("Provide an app bundle ID, package name, or deep-link URL.");
  }
  const device = await requireRunningDevice(id);
  onActionStart?.({ device, app: app.trim() });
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

const POINTER_ACTIONS = new Set(["press", "click", "longpress", "fill"]);
const SENSITIVE_FIELD_RE = /\b(pass(word|code|phrase)?|pin|otp|cvv|cvc|secret|token|ssn)\b/i;

function formatTargetLabel(cachedLabel, target) {
  if (cachedLabel) return sanitizeEventLabel(cachedLabel, 32);
  if (typeof target !== "string") return "";
  const trimmed = target.trim();
  if (!trimmed || /^@e\d+(?:-s\d+)?$/.test(trimmed) || parseCoordinateTarget(trimmed)) return "";
  return sanitizeEventLabel(trimmed, 32);
}

function formatFillLabel(cachedLabel, target, text) {
  const fieldName = formatTargetLabel(cachedLabel, target);
  if (SENSITIVE_FIELD_RE.test(fieldName) || SENSITIVE_FIELD_RE.test(String(target || ""))) {
    return fieldName ? `into ${fieldName}` : "";
  }
  const preview = sanitizeEventLabel(typeof text === "string" ? text : "", 24);
  if (preview) return `"${preview}"`;
  return fieldName ? `into ${fieldName}` : "";
}

export async function deviceAct(
  { id, action, target, text, direction, until, angle, settle = true },
  { onActionStart, onActionPoint } = {}
) {
  const device = await requireRunningDevice(id);
  if (action === "fold" || action === "unfold") {
    const angleLabel = typeof angle === "number" && Number.isFinite(angle) ? `${Math.round(angle)}°` : "";
    onActionStart?.({ device, action, point: null, rect: null, direction: "", label: angleLabel, kind: action });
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
  const isPointer = POINTER_ACTIONS.has(action);
  const kind = action === "longpress" ? "longpress" : action === "fill" ? "fill" : isPointer ? "tap" : action;
  const resolvedTarget = isPointer ? resolveCachedTarget(device.id, target) : null;
  const initialPoint = resolvedTarget?.point || null;
  const initialRect = resolvedTarget?.rect || null;
  const scrollDir =
    action === "scroll" ? (typeof direction === "string" ? direction.trim().toLowerCase() : "down") : "";
  const label =
    action === "fill"
      ? formatFillLabel(resolvedTarget?.label || "", target, text)
      : isPointer
        ? formatTargetLabel(resolvedTarget?.label || "", target)
        : action === "scroll" && typeof until === "string"
          ? sanitizeEventLabel(until, 28)
          : "";
  onActionStart?.({ device, action, point: initialPoint, rect: initialRect, direction: scrollDir, label, kind });

  const args = buildActArgs({ action, target, text, direction, until, settle });
  if (isPointer) args.push("--json");
  const raw = await runAgentDevice(device, args);
  if (isPointer) {
    const parsed = parseJsonOutput(raw);
    if (parsed) {
      if (!initialPoint) {
        const dispatched = extractDispatchedTarget(parsed, getDeviceSnapshotViewport(device.id));
        if (dispatched.point || dispatched.rect) {
          onActionPoint?.({
            device,
            action,
            point: dispatched.point,
            rect: dispatched.rect || initialRect,
            direction: "",
            label,
            kind
          });
        }
      }
      return { device, action, output: formatActionOutput(parsed, raw) };
    }
  }
  return { device, action, output: raw };
}

export async function deviceWait({ id, mode = "stable", value, timeoutMs }, { onActionStart, onActionDone } = {}) {
  const device = await requireRunningDevice(id);
  const waitValue = typeof value === "string" ? value.trim() : "";
  onActionStart?.({ device, mode, value: waitValue });
  const args = buildWaitArgs({ mode, value, timeoutMs });
  const timeout = typeof timeoutMs === "number" && timeoutMs > 0 ? Math.min(timeoutMs + 5_000, 120_000) : 30_000;
  const output = await runAgentDevice(device, args, timeout);
  onActionDone?.({ device, mode, value: waitValue });
  return { device, mode, output };
}
