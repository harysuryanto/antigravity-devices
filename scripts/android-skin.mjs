import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";

const home = homedir();

function findSdkRoot() {
  return (
    [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(home, "Library/Android/sdk")].find(
      (dir) => dir && existsSync(dir)
    ) || ""
  );
}

function findAvdHome() {
  return (
    [
      process.env.ANDROID_AVD_HOME,
      process.env.ANDROID_USER_HOME && join(process.env.ANDROID_USER_HOME, "avd"),
      process.env.ANDROID_EMULATOR_HOME && join(process.env.ANDROID_EMULATOR_HOME, "avd"),
      join(home, ".android/avd")
    ].find((dir) => dir && existsSync(dir)) || ""
  );
}

function iniValue(text, key) {
  return text.match(new RegExp(`^${key}=(.+)$`, "m"))?.[1]?.trim() || "";
}

function queryAvdName(serial) {
  try {
    const sdk = findSdkRoot();
    const adb = sdk && existsSync(join(sdk, "platform-tools/adb")) ? join(sdk, "platform-tools/adb") : "adb";
    const out = execFileSync(adb, ["-s", serial, "emu", "avd", "name"], {
      encoding: "utf8",
      timeout: 3_000,
      stdio: ["ignore", "pipe", "ignore"]
    });
    return out.split(/\r?\n/)[0].trim();
  } catch {
    return "";
  }
}

/**
 * Minimal recursive-descent parser for Android emulator skin `layout` files.
 * Format:
 *   key value
 *   key { ... }
 */
export function parseSkinLayout(text) {
  const tokens = [];
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const parts = line.match(/"[^"]*"|\{|\}|[^\s{}]+/g);
    if (parts) tokens.push(...parts);
  }
  let pos = 0;
  function parseBlock() {
    const obj = {};
    while (pos < tokens.length) {
      const tok = tokens[pos++];
      if (tok === "}") break;
      const key = tok.replace(/^"|"$/g, "");
      if (pos >= tokens.length) break;
      if (tokens[pos] === "{") {
        pos++;
        obj[key] = parseBlock();
      } else {
        const val = tokens[pos++].replace(/^"|"$/g, "");
        obj[key] = val;
      }
    }
    return obj;
  }
  return parseBlock();
}

function resolveSkinDir(avdName) {
  const sdk = findSdkRoot();
  const avdHome = findAvdHome();
  const candidates = [];

  if (avdName && avdHome) {
    const iniPath = join(avdHome, avdName + ".ini");
    const ini = existsSync(iniPath) ? readFileSync(iniPath, "utf8") : "";
    const avdDir = iniValue(ini, "path") || join(avdHome, avdName + ".avd");
    const configPath = join(avdDir, "config.ini");
    if (existsSync(configPath)) {
      const config = readFileSync(configPath, "utf8");
      const skinPath = iniValue(config, "skin\\.path");
      const skinName = iniValue(config, "skin\\.name");
      const deviceName = iniValue(config, "hw\\.device\\.name");
      if (skinPath && skinPath !== "_no_skin") {
        candidates.push(skinPath);
        if (sdk) candidates.push(join(sdk, "skins", basename(skinPath)));
      }
      if (skinName && skinName !== "_no_skin" && !/^\d+x\d+$/.test(skinName) && sdk) {
        candidates.push(join(sdk, "skins", skinName));
      }
      if (deviceName && sdk) {
        candidates.push(join(sdk, "skins", deviceName));
        candidates.push(join(sdk, "skins", deviceName.toLowerCase().replace(/\s+/g, "_")));
      }
    }
  }

  if (avdName && sdk) {
    const normalized = avdName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    candidates.push(join(sdk, "skins", normalized));
    // Strip trailing _api_34 etc.
    const withoutApi = normalized.replace(/_api_\d+.*$/, "");
    if (withoutApi !== normalized) {
      candidates.push(join(sdk, "skins", withoutApi));
    }
  }

  for (const dir of candidates) {
    if (dir && existsSync(join(dir, "layout"))) {
      return resolve(dir);
    }
  }
  return "";
}

export function extractLayoutGeometry(parsed, skinDir) {
  const parts = parsed?.parts || {};
  const layouts = parsed?.layouts || {};
  const display = parts.device?.display;
  const displayWidth = Number(display?.width);
  const displayHeight = Number(display?.height);
  if (!displayWidth || !displayHeight) return null;

  const portrait = layouts.portrait || Object.values(layouts)[0];
  if (!portrait) return null;
  const frameWidth = Number(portrait.width);
  const frameHeight = Number(portrait.height);
  if (!frameWidth || !frameHeight) return null;

  let displayX = 0;
  let displayY = 0;
  let bgImage = "";
  let maskImage = "";

  for (const [key, entry] of Object.entries(portrait)) {
    if (!key.startsWith("part") || !entry || typeof entry !== "object") continue;
    const partName = entry.name;
    const px = Number(entry.x) || 0;
    const py = Number(entry.y) || 0;
    if (partName === "device") {
      displayX = px + (Number(display.x) || 0);
      displayY = py + (Number(display.y) || 0);
    } else if (partName && parts[partName]) {
      const part = parts[partName];
      if (!bgImage && part.background?.image) {
        bgImage = basename(part.background.image);
      }
      if (!maskImage && part.foreground?.mask) {
        maskImage = basename(part.foreground.mask);
      }
    }
  }

  if (!bgImage || !existsSync(join(skinDir, bgImage))) return null;
  const hasMask = Boolean(maskImage && existsSync(join(skinDir, maskImage)));

  return {
    skinDir,
    name: basename(skinDir),
    frameWidth,
    frameHeight,
    display: {
      x: displayX,
      y: displayY,
      width: displayWidth,
      height: displayHeight
    },
    backgroundImage: bgImage,
    maskImage: hasMask ? maskImage : ""
  };
}

const skinCache = new Map();

export function resolveAndroidSkin(serial) {
  if (skinCache.has(serial)) return skinCache.get(serial);
  const avdName = queryAvdName(serial);
  const skinDir = resolveSkinDir(avdName);
  let skin = null;
  if (skinDir) {
    try {
      const layoutText = readFileSync(join(skinDir, "layout"), "utf8");
      const parsed = parseSkinLayout(layoutText);
      skin = extractLayoutGeometry(parsed, skinDir);
    } catch {
      skin = null;
    }
  }
  skinCache.set(serial, skin);
  return skin;
}

export function getAndroidSkinResponse(serial) {
  const skin = resolveAndroidSkin(serial);
  if (!skin) {
    return { available: false };
  }
  return {
    available: true,
    name: skin.name,
    frameWidth: skin.frameWidth,
    frameHeight: skin.frameHeight,
    display: skin.display,
    backgroundUrl: `/api/device-skin/image/${encodeURIComponent(skin.backgroundImage)}`,
    maskUrl: skin.maskImage ? `/api/device-skin/image/${encodeURIComponent(skin.maskImage)}` : null
  };
}

export function resolveAndroidSkinImage(serial, fileName) {
  const skin = resolveAndroidSkin(serial);
  if (!skin || !fileName) return null;
  const safeName = basename(fileName);
  if (safeName !== skin.backgroundImage && safeName !== skin.maskImage) return null;
  const fullPath = join(skin.skinDir, safeName);
  if (!existsSync(fullPath)) return null;
  return fullPath;
}
