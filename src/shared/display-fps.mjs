import { execFileSync } from "node:child_process";

export const DEFAULT_MAX_FPS = 60;
export const MIN_MONITOR_FPS = 30;
export const MAX_MONITOR_FPS = 480;

const JXA_QUERY = 'ObjC.import("AppKit"); $.NSScreen.screens.js.map(s => Number(s.maximumFramesPerSecond)).join(",")';

export function parseDisplayRefreshRates(output) {
  if (typeof output !== "string" || !output.trim()) return [];
  const rates = [];
  for (const token of output.split(/[,\s]+/)) {
    if (!token) continue;
    const value = Number(token);
    if (Number.isFinite(value) && value >= MIN_MONITOR_FPS && value <= 1000) {
      rates.push(Math.min(MAX_MONITOR_FPS, Math.round(value)));
    }
  }
  return rates;
}

export function detectMonitorMaxFps({ platform = process.platform, exec = execFileSync } = {}) {
  if (platform !== "darwin") return DEFAULT_MAX_FPS;
  try {
    const out = exec("/usr/bin/osascript", ["-l", "JavaScript", "-e", JXA_QUERY], {
      encoding: "utf8",
      timeout: 2000,
      stdio: ["ignore", "pipe", "ignore"]
    });
    const rates = parseDisplayRefreshRates(out);
    return rates.length > 0 ? Math.max(...rates) : DEFAULT_MAX_FPS;
  } catch {
    return DEFAULT_MAX_FPS;
  }
}
