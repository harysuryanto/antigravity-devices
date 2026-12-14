import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PLUGIN_ROOT = fileURLToPath(new URL("../..", import.meta.url));

export function pluginPath(...parts) {
  return join(PLUGIN_ROOT, ...parts);
}

export function runtimeToolPath(...parts) {
  return join(PLUGIN_ROOT, "runtime-tools", ...parts);
}

export function findSdkRoot({ env = process.env, home = homedir(), requireAdb = false } = {}) {
  const candidates = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, join(home, "Library/Android/sdk")];
  return (
    candidates.find((dir) => {
      if (!dir) return false;
      return requireAdb ? existsSync(join(dir, "platform-tools/adb")) : existsSync(dir);
    }) || ""
  );
}

export function findAdbPath({ env = process.env, home = homedir() } = {}) {
  const sdk = findSdkRoot({ env, home, requireAdb: true });
  return sdk ? join(sdk, "platform-tools/adb") : "adb";
}

export function findEmulatorPath({ env = process.env, home = homedir() } = {}) {
  const sdk = findSdkRoot({ env, home, requireAdb: true });
  return sdk ? join(sdk, "emulator/emulator") : "emulator";
}

export function findAvdHome({ env = process.env, home = homedir() } = {}) {
  return (
    [
      env.ANDROID_AVD_HOME,
      env.ANDROID_USER_HOME && join(env.ANDROID_USER_HOME, "avd"),
      env.ANDROID_EMULATOR_HOME && join(env.ANDROID_EMULATOR_HOME, "avd"),
      join(home, ".android/avd")
    ].find((dir) => dir && existsSync(dir)) || ""
  );
}

export function iniValue(text, key) {
  return text.match(new RegExp(`^${key}=(.+)$`, "m"))?.[1]?.trim() || "";
}
