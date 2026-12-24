import { accessSync, constants, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const DEFAULTS = {
  agentControl: true,
  showMetrics: false,
  followAgent: true
};

function configDir() {
  return process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR || join(homedir(), ".gemini", "antigravity-devices");
}

function settingsPath() {
  return join(configDir(), "settings.json");
}

function isExecutable(filePath) {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findAgentDevice() {
  const pathEntries = (process.env.PATH || "").split(delimiter).filter(Boolean);
  const home = homedir();
  const candidates = [
    ...pathEntries.map((dir) => join(dir, "agent-device")),
    "/opt/homebrew/bin/agent-device",
    "/usr/local/bin/agent-device",
    join(home, ".bun", "bin", "agent-device"),
    join(home, ".npm-global", "bin", "agent-device"),
    join(home, ".local", "bin", "agent-device")
  ];
  const seen = new Set();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    if (existsSync(candidate) && isExecutable(candidate)) return candidate;
  }
  return null;
}

function readStoredSettings() {
  try {
    const raw = readFileSync(settingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    return {
      agentControl: typeof parsed?.agentControl === "boolean" ? parsed.agentControl : DEFAULTS.agentControl,
      showMetrics: typeof parsed?.showMetrics === "boolean" ? parsed.showMetrics : DEFAULTS.showMetrics,
      followAgent: typeof parsed?.followAgent === "boolean" ? parsed.followAgent : DEFAULTS.followAgent
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getSettings() {
  const stored = readStoredSettings();
  const agentDevicePath = findAgentDevice();
  return {
    ...stored,
    agentDeviceAvailable: Boolean(agentDevicePath),
    agentDevicePath
  };
}

export function updateSettings(patch) {
  if (!patch || typeof patch !== "object") {
    throw new Error("Invalid settings update.");
  }
  const current = readStoredSettings();
  const next = { ...current };
  if ("agentControl" in patch) {
    if (typeof patch.agentControl !== "boolean") {
      throw new Error("agentControl must be a boolean.");
    }
    next.agentControl = patch.agentControl;
  }
  if ("showMetrics" in patch) {
    if (typeof patch.showMetrics !== "boolean") {
      throw new Error("showMetrics must be a boolean.");
    }
    next.showMetrics = patch.showMetrics;
  }
  if ("followAgent" in patch) {
    if (typeof patch.followAgent !== "boolean") {
      throw new Error("followAgent must be a boolean.");
    }
    next.followAgent = patch.followAgent;
  }
  const dir = configDir();
  mkdirSync(dir, { recursive: true });
  const target = settingsPath();
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, target);
  const agentDevicePath = findAgentDevice();
  return {
    ...next,
    agentDeviceAvailable: Boolean(agentDevicePath),
    agentDevicePath
  };
}
