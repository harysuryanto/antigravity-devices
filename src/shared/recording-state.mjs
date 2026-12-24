import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function stateDir() {
  return process.env.ANTIGRAVITY_DEVICES_RECORDING_DIR || join(tmpdir(), "antigravity-devices-recordings");
}

function stateFilePath(platform, target) {
  const safeKey = `${platform}-${target}`.replace(/[^A-Za-z0-9._-]/g, "_");
  return join(stateDir(), `${safeKey}.json`);
}

export function findFfmpegPath() {
  const candidates = [
    process.env.SERVE_EMU_FFMPEG,
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/opt/local/bin/ffmpeg"
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "ffmpeg";
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readRecordingState(platform, target) {
  const filePath = stateFilePath(platform, target);
  if (!existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8"));
    if (!raw || typeof raw !== "object" || !raw.path || !raw.mode) {
      clearRecordingState(platform, target);
      return null;
    }
    if ((raw.mode === "simctl" || raw.mode === "adb-screenrecord") && raw.pid && !isPidAlive(raw.pid)) {
      clearRecordingState(platform, target);
      return null;
    }
    return raw;
  } catch {
    clearRecordingState(platform, target);
    return null;
  }
}

export function writeRecordingState(platform, target, state) {
  const dir = stateDir();
  mkdirSync(dir, { recursive: true });
  const filePath = stateFilePath(platform, target);
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpFile, JSON.stringify(state), "utf8");
  renameSync(tmpFile, filePath);
}

export function clearRecordingState(platform, target) {
  const filePath = stateFilePath(platform, target);
  try {
    unlinkSync(filePath);
  } catch {
    // Already removed.
  }
}
