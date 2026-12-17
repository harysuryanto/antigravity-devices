import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { findAdbPath } from "../../shared/paths.mjs";

const execFileAsync = promisify(execFile);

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

const DISPLAY_ROTATION = /\bmRotation=([0-3])\b/;

export function parseAndroidRotation(dumpsysOutput, settingsOutput) {
  const fromDumpsys = Number.parseInt(DISPLAY_ROTATION.exec(dumpsysOutput ?? "")?.[1] ?? "", 10);
  if (fromDumpsys >= 0 && fromDumpsys <= 3) return fromDumpsys;
  const fromSettings = Number.parseInt(String(settingsOutput ?? "").trim(), 10);
  if (fromSettings >= 0 && fromSettings <= 3) return fromSettings;
  return null;
}

export function nextPortraitLandscapeRotation(current) {
  return Number.isInteger(current) && current >= 0 && current <= 3 ? (current % 2 === 0 ? 1 : 0) : 1;
}

export async function getAndroidRotation(serial, runExec = runAdb) {
  const display = await runExec(["-s", serial, "shell", "dumpsys", "window", "displays"]);
  if (display.ok) {
    const fromDumpsys = parseAndroidRotation(display.stdout);
    if (fromDumpsys !== null) return fromDumpsys;
  }
  const settings = await runExec(["-s", serial, "shell", "settings", "get", "system", "user_rotation"]);
  if (!settings.ok) return null;
  return parseAndroidRotation("", settings.stdout);
}

export async function toggleAndroidRotation(serial, runExec = runAdb) {
  const current = await getAndroidRotation(serial, runExec);
  const next = nextPortraitLandscapeRotation(current);
  const disableAuto = await runExec([
    "-s",
    serial,
    "shell",
    "settings",
    "put",
    "system",
    "accelerometer_rotation",
    "0"
  ]);
  if (!disableAuto.ok) return { ok: false, rotation: null };
  const setRotation = await runExec([
    "-s",
    serial,
    "shell",
    "settings",
    "put",
    "system",
    "user_rotation",
    String(next)
  ]);
  return { ok: setRotation.ok, rotation: setRotation.ok ? next : null };
}
