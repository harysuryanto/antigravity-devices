import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const POSTURES = {
  CLOSED: "closed",
  HALF_OPENED: "half_opened",
  OPENED: "opened",
  REAR_DISPLAY_MODE: "flipped",
  FLIPPED: "flipped",
  TENT: "tent"
};

const UNSUPPORTED = {
  supported: false,
  posture: null,
  hingeAngle: null
};

function findAdbPath() {
  const home = homedir();
  const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(home, "Library/Android/sdk")]
    .find((dir) => dir && existsSync(join(dir, "platform-tools/adb")));
  return sdk ? join(sdk, "platform-tools/adb") : "adb";
}

function findAvdHome() {
  const home = homedir();
  return [
    process.env.ANDROID_AVD_HOME,
    process.env.ANDROID_USER_HOME && join(process.env.ANDROID_USER_HOME, "avd"),
    process.env.ANDROID_EMULATOR_HOME && join(process.env.ANDROID_EMULATOR_HOME, "avd"),
    join(home, ".android/avd")
  ].find((dir) => dir && existsSync(dir)) || "";
}

function iniValue(text, key) {
  return text.match(new RegExp(`^${key}=(.+)$`, "m"))?.[1]?.trim() || "";
}

function positiveInt(text) {
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function queryAvdName(serial) {
  if (!isEmulatorSerial(serial)) return "";
  try {
    const out = execFileSync(findAdbPath(), ["-s", serial, "emu", "avd", "name"], {
      encoding: "utf8",
      timeout: 3_000,
      stdio: ["ignore", "pipe", "ignore"]
    });
    return out.split(/\r?\n/)[0].trim();
  } catch {
    return "";
  }
}

export function readFoldableDisplayConfig(avdName, serial) {
  const avdHome = findAvdHome();
  if (!avdHome) return null;
  const candidates = [];
  if (typeof avdName === "string" && avdName.trim()) {
    candidates.push(avdName.trim());
    const underscored = avdName.trim().replace(/\s+/g, "_");
    if (underscored !== avdName.trim()) candidates.push(underscored);
  }
  const adbName = queryAvdName(serial);
  if (adbName && !candidates.includes(adbName)) candidates.unshift(adbName);

  let config = "";
  for (const name of candidates) {
    const iniPath = join(avdHome, name + ".ini");
    const ini = existsSync(iniPath) ? readFileSync(iniPath, "utf8") : "";
    const avdDir = iniValue(ini, "path") || join(avdHome, name + ".avd");
    const configPath = join(avdDir, "config.ini");
    if (existsSync(configPath)) {
      config = readFileSync(configPath, "utf8");
      break;
    }
  }
  if (!config) return null;
  const hinge = iniValue(config, "hw\\.sensor\\.hinge").toLowerCase();
  const foldWidth = positiveInt(iniValue(config, "hw\\.displayRegion\\.0\\.1\\.width"));
  const foldHeight = positiveInt(iniValue(config, "hw\\.displayRegion\\.0\\.1\\.height"));
  if (hinge !== "yes" && (!foldWidth || !foldHeight)) return null;
  const lcdWidth = positiveInt(iniValue(config, "hw\\.lcd\\.width"));
  const lcdHeight = positiveInt(iniValue(config, "hw\\.lcd\\.height"));
  if (!lcdWidth || !lcdHeight) return null;
  return { lcdWidth, lcdHeight, foldWidth, foldHeight };
}

export function resolveFoldableGrpcTouchSize(imageWidth, imageHeight, config) {
  if (!config || !imageWidth || !imageHeight) return null;
  const { lcdWidth, lcdHeight, foldWidth, foldHeight } = config;
  const imageAr = imageWidth / imageHeight;
  const candidates = [
    { ar: lcdWidth / lcdHeight, rotated: false },
    { ar: lcdHeight / lcdWidth, rotated: true }
  ];
  if (foldWidth > 0 && foldHeight > 0) {
    candidates.push(
      { ar: foldWidth / foldHeight, rotated: false },
      { ar: foldHeight / foldWidth, rotated: true }
    );
  }
  let best = candidates[0];
  let bestDiff = Math.abs(Math.log(imageAr / best.ar));
  for (let i = 1; i < candidates.length; i++) {
    const diff = Math.abs(Math.log(imageAr / candidates[i].ar));
    if (diff < bestDiff) {
      best = candidates[i];
      bestDiff = diff;
    }
  }
  return best.rotated
    ? { width: lcdHeight, height: lcdWidth }
    : { width: lcdWidth, height: lcdHeight };
}

async function runAdb(args, timeout = 5_000) {
  try {
    const { stdout, stderr } = await execFileAsync(findAdbPath(), args, {
      encoding: "utf8",
      timeout,
      maxBuffer: 1024 * 1024
    });
    return { ok: true, stdout: stdout ?? "", stderr: stderr ?? "" };
  } catch (error) {
    return {
      ok: false,
      stdout: typeof error?.stdout === "string" ? error.stdout : "",
      stderr: typeof error?.stderr === "string" ? error.stderr : "",
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

export function isEmulatorSerial(serial) {
  return typeof serial === "string" && /^emulator-\d+$/.test(serial);
}

export async function getFoldStatus(serial, runExec = runAdb) {
  if (!isEmulatorSerial(serial)) return UNSUPPORTED;

  const sensor = await runExec(["-s", serial, "emu", "sensor", "get", "hinge-angle0"]);
  if (!sensor.ok) {
    const detail = sensor.stderr.trim() || sensor.message || sensor.stdout.trim() || "unknown error";
    throw new Error(`Emulator hinge sensor read failed: ${detail}`);
  }

  // Older emulators do not know the sensor; newer ones disable it on profiles without a hinge.
  if (/KO:\s*(?:unknown sensor name:\s*hinge-angle0|'hinge-angle0' sensor is disabled)/.test(sensor.stdout)) {
    return UNSUPPORTED;
  }

  const angle = Number(sensor.stdout.match(/hinge-angle0\s*=\s*(-?\d+(?:\.\d+)?)/)?.[1]);
  if (!Number.isFinite(angle)) {
    throw new Error(`Emulator hinge sensor returned an unexpected response: ${sensor.stdout.trim()}`);
  }

  const state = await runExec(["-s", serial, "shell", "cmd", "device_state", "base-state"]);
  // While an app holds an override state (rear display, dual screen), the
  // committed override comes first and the physical posture is on "Base state:".
  const name = state.ok
    ? (state.stdout.match(/Base state:.*?name='([A-Z_]+)'/) ?? state.stdout.match(/name='([A-Z_]+)'/))?.[1]
    : undefined;
  const posture = name ? POSTURES[name] : undefined;

  return {
    supported: true,
    posture: posture ?? (angle <= 30 ? "closed" : angle >= 150 ? "opened" : "half_opened"),
    hingeAngle: angle
  };
}

// NOTE: Continuous 0°-180° hinge slider is temporarily hidden in the Android UI popover
// (only Closed 0°, Book 130°, and Open 180° presets are shown) until a full volumetric 3D
// Android foldable preview is added in a later version. Backend + MCP angle support stays ready.
export async function setFoldHingeAngle(serial, rawAngle, runExec = runAdb) {
  const angle = Math.round(Number(rawAngle));
  if (!Number.isFinite(angle) || angle < 0 || angle > 180) {
    throw new Error("hingeAngle must be between 0 and 180");
  }
  const current = await getFoldStatus(serial, runExec);
  if (!current.supported) {
    throw new Error("Selected emulator does not support folding");
  }

  if (angle <= 5) {
    return setFoldPosture(serial, "closed", runExec);
  }
  if (angle >= 175) {
    return setFoldPosture(serial, "opened", runExec);
  }

  // If transitioning out of fully closed, unfold first so the inner display activates
  // before setting the intermediate hinge angle.
  if (current.posture === "closed" || (typeof current.hingeAngle === "number" && current.hingeAngle <= 5)) {
    await runExec(["-s", serial, "emu", "unfold"]);
    await sleep(120);
  }

  const result = await runExec(["-s", serial, "emu", "sensor", "set", "hinge-angle0", String(angle)]);
  if (!result.ok || /\bKO:/.test(result.stdout)) {
    const detail = result.stderr.trim() || result.stdout.trim() || result.message || "unknown error";
    throw new Error(`Emulator hinge-angle0 update failed: ${detail}`);
  }

  const deadline = Date.now() + 1_500;
  let status = await getFoldStatus(serial, runExec);
  while (
    (typeof status.hingeAngle !== "number" || Math.abs(status.hingeAngle - angle) > 2) &&
    Date.now() < deadline
  ) {
    await sleep(50);
    status = await getFoldStatus(serial, runExec);
  }
  return status;
}

export async function setFoldPosture(serial, posture, runExec = runAdb) {
  if (posture === "half_opened") {
    return setFoldHingeAngle(serial, 130, runExec);
  }
  if (posture !== "closed" && posture !== "opened") {
    throw new Error("posture must be closed, half_opened, or opened");
  }
  const current = await getFoldStatus(serial, runExec);
  if (!current.supported) {
    throw new Error("Selected emulator does not support folding");
  }

  const command = posture === "closed" ? "fold" : "unfold";
  const result = await runExec(["-s", serial, "emu", command]);
  if (!result.ok || /\bKO:/.test(result.stdout)) {
    const detail = result.stderr.trim() || result.stdout.trim() || result.message || "unknown error";
    throw new Error(`Emulator ${command} failed: ${detail}`);
  }

  const deadline = Date.now() + 2_000;
  let status = await getFoldStatus(serial, runExec);
  while (status.posture !== posture && Date.now() < deadline) {
    await sleep(50);
    status = await getFoldStatus(serial, runExec);
  }
  if (status.posture !== posture) {
    throw new Error(`Emulator did not confirm ${posture} posture`);
  }
  return status;
}
