import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import {
  findAdbPath,
  findAvdHome,
  findEmulatorPath,
  findSdkRoot,
  iniValue,
  pluginPath,
  runtimeToolPath
} from "../shared/paths.mjs";
import {
  clearRecordingState,
  findFfmpegPath,
  isPidAlive,
  readRecordingState,
  writeRecordingState
} from "../shared/recording-state.mjs";
import { recordingFileName } from "../shared/screenshot-name.mjs";

const exec = promisify(execFile);
const run = async (command, args, timeout = 8_000) => (await exec(command, args, { timeout })).stdout;
const ranges = { ios: [3200, 3201, 3202, 3203], android: [3300, 3301, 3302, 3303] };
const origin = (port) => "http://127.0.0.1:" + port;
export const frameDomains = Object.values(ranges).flat().map(origin);

const home = homedir();
const sdk = findSdkRoot({ requireAdb: true });
const adbPath = findAdbPath();
const emulator = findEmulatorPath();
const avdHome = findAvdHome();
const adb = (args) => run(adbPath, args);
const serverInstanceId = randomBytes(8).toString("hex");
let previews = Promise.resolve();
let inFlightList = null;
let cachedListing = null;
let cachedListingAt = 0;
const RESOLVE_CACHE_TTL_MS = 2_500;
let agentOpenSeq = 0;
let lastAgentOpened = null;
const children = new Map();
const activeRecordings = new Map();

export function invalidateDeviceCache() {
  cachedListing = null;
  cachedListingAt = 0;
}

async function listIOS() {
  const { devices } = JSON.parse(await run("/usr/bin/xcrun", ["simctl", "list", "devices", "available", "-j"]));
  return Object.entries(devices).flatMap(([runtime, entries]) => {
    const version = runtime.match(/\.iOS-(.+)$/)?.[1];
    if (!version) return [];
    return entries.map(({ udid, name, state }) => ({
      id: "ios:" + udid,
      target: udid,
      name,
      platform: "ios",
      detail: "iOS " + version.replaceAll("-", "."),
      state: state === "Booted" ? "running" : state === "Booting" ? "starting" : "stopped"
    }));
  });
}

const androidApiVersions = {
  21: "5.0",
  22: "5.1",
  23: "6.0",
  24: "7.0",
  25: "7.1",
  26: "8.0",
  27: "8.1",
  28: "9",
  29: "10",
  30: "11",
  31: "12",
  32: "12L",
  33: "13",
  34: "14",
  35: "15",
  36: "16"
};

const readText = (path) => readFile(path, "utf8").catch(() => "");

export function formatAndroidDetail(release, api) {
  const version = release || (api && androidApiVersions[Number(api)]);
  if (version && api) return `Android ${version} (API ${api})`;
  if (version) return `Android ${version}`;
  if (api) return `Android API ${api}`;
  return "Android emulator";
}

async function avdDetail(name) {
  if (!name || !avdHome) return "Android emulator";
  const ini = await readText(join(avdHome, name + ".ini"));
  const avdDir = iniValue(ini, "path") || join(avdHome, name + ".avd");
  const config = await readText(join(avdDir, "config.ini"));
  const sysDir = iniValue(config, "image\\.sysdir\\.1");
  let release = "";
  let api = "";
  if (sdk && sysDir) {
    const buildProp = await readText(join(sdk, sysDir, "build.prop"));
    release = iniValue(buildProp, "ro\\.build\\.version\\.release");
    api = iniValue(buildProp, "ro\\.build\\.version\\.sdk");
    if (!api) {
      const sourceProps = await readText(join(sdk, sysDir, "source.properties"));
      api = iniValue(sourceProps, "AndroidVersion\\.ApiLevel");
    }
  }
  const target = iniValue(ini, "target");
  if (!api) {
    api = (sysDir.match(/android-(\d+)/) || target.match(/^android-(\d+)/))?.[1] || "";
  }
  if (!release && !api) {
    release = target.match(/^android-(.+)$/)?.[1]?.trim() || "";
  }
  return formatAndroidDetail(release, api);
}

export function isEmulatorSerial(serial) {
  return /^emulator-\d+$/.test(serial ?? "");
}

export function parseAdbDevices(output) {
  if (typeof output !== "string") return [];
  const serials = [];
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9._:-]+)[ \t]+device(?:[ \t].*)?$/);
    if (match && match[1] !== "List") serials.push(match[1]);
  }
  return serials;
}

export function formatPhysicalAndroidName({ marketname, manufacturer, model, serial }) {
  const clean = (value) => (typeof value === "string" ? value.trim() : "");
  const market = clean(marketname);
  if (market) return market;
  const mod = clean(model);
  const mfg = clean(manufacturer);
  if (mod && mfg) {
    if (mod.toLowerCase().startsWith(mfg.toLowerCase())) return mod;
    return `${mfg} ${mod}`;
  }
  if (mod) return mod;
  return clean(serial) || "Android device";
}

async function runningAndroid() {
  const output = await adb(["devices"]);
  const serials = parseAdbDevices(output);
  return Promise.all(
    serials.map(async (serial) => {
      const physical = !isEmulatorSerial(serial);
      const propOut = await adb([
        "-s",
        serial,
        "shell",
        "getprop ro.build.version.release; echo ---; getprop ro.build.version.sdk"
      ]).catch(() => "");
      const [releaseRaw = "", apiRaw = ""] = propOut.split("---");
      const release = releaseRaw.trim();
      const api = apiRaw.trim();
      if (physical) {
        const [marketname, manufacturer, model] = await Promise.all([
          adb(["-s", serial, "shell", "getprop", "ro.product.marketname"])
            .then((out) => out.trim())
            .catch(() => ""),
          adb(["-s", serial, "shell", "getprop", "ro.product.manufacturer"])
            .then((out) => out.trim())
            .catch(() => ""),
          adb(["-s", serial, "shell", "getprop", "ro.product.model"])
            .then((out) => out.trim())
            .catch(() => "")
        ]);
        const name = formatPhysicalAndroidName({ marketname, manufacturer, model, serial });
        return { serial, name, release, api, physical: true };
      }
      const name = await adb(["-s", serial, "emu", "avd", "name"])
        .then((out) => out.split(/\r?\n/)[0].trim())
        .catch(() => "");
      return { serial, name, release, api, physical: false };
    })
  );
}

async function listAndroid() {
  const [runningResult, avdsResult] = await Promise.allSettled([runningAndroid(), run(emulator, ["-list-avds"])]);
  if (runningResult.status === "rejected" && avdsResult.status === "rejected") {
    throw runningResult.reason;
  }
  const running = runningResult.status === "fulfilled" ? runningResult.value : [];
  const avds = avdsResult.status === "fulfilled" ? avdsResult.value : "";
  const names = new Set(
    avds
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean)
  );
  const found = new Set();
  const devices = await Promise.all(
    running.map(async ({ serial, name, release, api, physical }) => {
      if (physical) {
        const baseDetail = release || api ? formatAndroidDetail(release, api) : "Android device";
        return {
          id: "android:" + serial,
          target: serial,
          name,
          platform: "android",
          detail: baseDetail + " · Physical",
          state: "running",
          physical: true
        };
      }
      // If multiple instances of an AVD are open, keep each visible and addressable.
      const primary = name && !found.has(name);
      if (name) found.add(name);
      const detail = release || api ? formatAndroidDetail(release, api) : await avdDetail(name);
      return {
        id: primary ? "avd:" + name : "android:" + serial,
        target: serial,
        name: primary ? name : name ? name + " (" + serial + ")" : serial,
        platform: "android",
        detail,
        state: "running"
      };
    })
  );
  const stoppedNames = [...names].filter((name) => !found.has(name));
  const stopped = await Promise.all(
    stoppedNames.map(async (name) => ({
      id: "avd:" + name,
      target: name,
      name,
      platform: "android",
      detail: await avdDetail(name),
      state: "stopped"
    }))
  );
  devices.push(...stopped);
  return devices;
}

async function queryDevices() {
  const [ios, android] = await Promise.allSettled([listIOS(), listAndroid()]);
  const platforms = [
    [ios, "ios"],
    [android, "android"]
  ];
  const issues = {};
  const devices = [];
  for (const [listing, platform] of platforms) {
    if (listing.status === "fulfilled") {
      devices.push(...listing.value);
    } else {
      issues[platform] =
        platform === "ios"
          ? "Couldn’t list simulators. Check the selected Xcode installation."
          : "Couldn’t list emulators. Check Android SDK Platform-Tools and Emulator.";
    }
  }
  devices.sort(
    (a, b) =>
      Number(b.state === "running") - Number(a.state === "running") ||
      a.name.localeCompare(b.name) ||
      a.detail.localeCompare(b.detail)
  );
  return { devices, issues, serverInstanceId, ...(lastAgentOpened ? { lastAgentOpened } : {}) };
}

export function listDevices({ maxAgeMs = 0 } = {}) {
  if (maxAgeMs > 0 && cachedListing && Date.now() - cachedListingAt <= maxAgeMs) {
    return Promise.resolve(cachedListing);
  }
  if (!inFlightList) {
    inFlightList = queryDevices()
      .then((result) => {
        cachedListing = result;
        cachedListingAt = Date.now();
        return result;
      })
      .finally(() => {
        inFlightList = null;
      });
  }
  return inFlightList;
}

async function startAndroid(device) {
  if (device.state === "running") {
    const ready = await adb(["-s", device.target, "shell", "getprop", "sys.boot_completed"]).catch(() => "");
    if (ready.trim() === "1") return device.target;
    return waitForAndroid(device.name, device.target);
  }
  const child = spawn(emulator, ["-avd", device.target, "-no-window", "-gpu", "host"], {
    detached: true,
    stdio: "ignore"
  });
  let failed = false;
  child.on("error", () => {
    failed = true;
  });
  child.on("exit", (code) => {
    if (code) failed = true;
  });
  child.unref();
  return waitForAndroid(device.target, null, () => failed);
}

async function waitForAndroid(name, serial, failed = () => false) {
  const deadline = Date.now() + 85_000;
  while (Date.now() < deadline && !failed()) {
    const running = serial || (await runningAndroid()).find((device) => device.name === name)?.serial;
    if (running) {
      const ready = await adb(["-s", running, "shell", "getprop", "sys.boot_completed"]).catch(() => "");
      if (ready.trim() === "1") return running;
    }
    await delay(750);
  }
  throw new Error("Couldn’t start " + name + ". Check it in Android Studio’s Device Manager, then refresh.");
}

function serveSim() {
  const cli = runtimeToolPath("node_modules/serve-sim/dist/serve-sim.js");
  if (existsSync(cli)) return cli;
  throw new Error("The iOS preview needs the bundled serve-sim package.");
}

async function matches(port, platform, target) {
  const ios = platform === "ios";
  try {
    const response = await fetch(origin(port) + (ios ? "/api" : "/health"), {
      redirect: "error",
      signal: AbortSignal.timeout(650)
    });
    const data = response.ok && (await response.json());
    return Boolean(
      ios
        ? data?.device === target && data.streamUrl
        : data?.ok && data.serial === target && data.status === "streaming"
    );
  } catch {
    return false;
  }
}

function isFree(port) {
  return new Promise((resolve) => {
    const socket = createServer();
    socket.on("error", () => resolve(false));
    socket.listen(port, "127.0.0.1", () => socket.close(() => resolve(true)));
  });
}

async function stream(platform, target) {
  const ios = platform === "ios";
  const ports = ranges[platform];
  const active = await Promise.all(ports.map((port) => matches(port, platform, target)));
  const existing = ports[active.indexOf(true)];
  if (existing) return origin(existing) + "/";

  const available = await Promise.all(ports.map(isFree));
  const port = ports[available.indexOf(true)];
  if (!port) throw new Error("All local " + (ios ? "iOS" : "Android") + " preview ports are in use.");
  const bun = [
    process.env.BUN_INSTALL && join(process.env.BUN_INSTALL, "bin/bun"),
    join(home, ".bun/bin/bun"),
    "/opt/homebrew/bin/bun",
    "/usr/local/bin/bun"
  ].find((candidate) => candidate && existsSync(candidate));
  const iosPreview = pluginPath("src/devices/ios/preview.mjs");
  const androidPreview = pluginPath("src/devices/android/preview.mjs");
  const emuCli = runtimeToolPath("node_modules/serve-emu/src/cli.ts");
  if (!ios && (!existsSync(bun) || !existsSync(emuCli))) {
    throw new Error("The Android preview needs Bun and the bundled serve-emu package.");
  }
  const env = sdk
    ? {
        ...process.env,
        ANDROID_HOME: sdk,
        ANDROID_SDK_ROOT: sdk,
        PATH: join(sdk, "platform-tools") + ":" + (process.env.PATH || "/usr/bin:/bin")
      }
    : process.env;
  const worker = ios
    ? spawn(process.execPath, [iosPreview, serveSim(), String(port), target], {
        stdio: ["ignore", "ignore", "inherit"]
      })
    : spawn(bun, [androidPreview, String(port), target], { stdio: ["ignore", "ignore", "inherit"], env });
  children.set(port, worker);
  let failed = false;
  worker.on("error", () => {
    failed = true;
  });
  worker.on("exit", () => {
    failed = true;
    if (children.get(port) === worker) children.delete(port);
  });

  for (let attempt = 0; attempt < 110; attempt++) {
    if (await matches(port, platform, target)) return origin(port) + "/";
    if (failed) break;
    await delay(attempt < 10 ? 50 : 150);
  }
  worker.kill();
  throw new Error("Couldn’t start the " + (ios ? "iOS" : "Android") + " preview. Try opening the device again.");
}

async function start(id) {
  let { devices } = await listDevices({ maxAgeMs: RESOLVE_CACHE_TTL_MS });
  let device = devices.find((entry) => entry.id === id);
  if (!device) {
    ({ devices } = await listDevices());
    device = devices.find((entry) => entry.id === id);
  }
  if (!device) throw new Error("This device is no longer available. Refresh the device list.");

  let target = device.target;
  if (device.platform === "ios" && device.state !== "running") {
    try {
      await run("/usr/bin/xcrun", ["simctl", "bootstatus", target, "-b"], 85_000);
      invalidateDeviceCache();
    } catch {
      throw new Error("Couldn’t start " + device.name + ". Check it in Xcode, then refresh.");
    }
  }
  if (device.platform === "android") {
    if (device.state !== "running") invalidateDeviceCache();
    target = await startAndroid(device);
  }
  return { device, url: await stream(device.platform, target) };
}

export function openDevice(id, { source = "ui" } = {}) {
  const result = previews.then(async () => {
    const opened = await start(id);
    if (source === "agent") {
      lastAgentOpened = { seq: ++agentOpenSeq, device: { ...opened.device, state: "running" }, url: opened.url };
    }
    return opened;
  });
  previews = result.catch(() => {});
  return result;
}

async function stop(id) {
  const { devices } = await listDevices();
  const device = devices.find((entry) => entry.id === id);
  if (!device) throw new Error("This device is no longer available. Refresh the device list.");

  const ports = ranges[device.platform];
  const active = await Promise.all(ports.map((port) => matches(port, device.platform, device.target)));
  for (let i = 0; i < ports.length; i++) {
    if (active[i]) {
      const worker = children.get(ports[i]);
      if (worker) {
        worker.kill();
        children.delete(ports[i]);
      }
    }
  }

  if (device.state !== "stopped" && !device.physical) {
    if (device.platform === "ios") {
      try {
        await run("/usr/bin/xcrun", ["simctl", "shutdown", device.target], 20_000);
      } catch {
        throw new Error("Couldn’t stop " + device.name + ". Try again or stop it from Xcode.");
      }
    } else if (device.platform === "android") {
      try {
        await run(adbPath, ["-s", device.target, "emu", "kill"], 20_000);
      } catch {
        throw new Error("Couldn’t stop " + device.name + ". Try again or close the emulator.");
      }
      // Match expo-device-hub's waitForEmulatorExit: wait up to 30s (500ms poll)
      // for the emulator serial to disappear from `adb devices` (e.g. while
      // saving its Quick Boot snapshot on exit).
      const startedAt = Date.now();
      const serialPattern = new RegExp(`^${device.target}\\s`, "m");
      while (Date.now() - startedAt < 30_000) {
        const out = await run(adbPath, ["devices"], 5_000).catch(() => "");
        if (!serialPattern.test(out)) break;
        await delay(500);
      }
    }
  }

  if (lastAgentOpened?.device?.id === id) {
    lastAgentOpened = null;
  }

  invalidateDeviceCache();
  return { stopped: device, ...(await queryDevices()) };
}

export function stopDevice(id) {
  const result = previews.then(() => stop(id));
  previews = result.catch(() => {});
  return result;
}

export async function resolveDevice(id) {
  if (typeof id !== "string" || !id || id.length > 200) {
    throw new Error("Select a valid device ID from device_list.");
  }
  let { devices } = await listDevices({ maxAgeMs: RESOLVE_CACHE_TTL_MS });
  let device = devices.find((entry) => entry.id === id);
  if (!device) {
    ({ devices } = await listDevices());
    device = devices.find((entry) => entry.id === id);
  }
  if (!device) throw new Error("This device is no longer available. Refresh the device list.");
  return device;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function extractPng(buffer) {
  if (!buffer || buffer.length < PNG_SIGNATURE.length) return null;
  const start = buffer.indexOf(PNG_SIGNATURE);
  return start === -1 ? null : buffer.subarray(start);
}

export async function screenshotDevice(id) {
  const device = await resolveDevice(id);
  if (device.state !== "running") {
    throw new Error(`${device.name} is not running. Call device_open first.`);
  }
  if (device.platform === "ios") {
    const outPath = join(tmpdir(), `ag-device-shot-${process.pid}-${randomBytes(6).toString("hex")}.png`);
    try {
      await run("/usr/bin/xcrun", ["simctl", "io", device.target, "screenshot", "--type=png", outPath], 15_000);
      const buffer = await readFile(outPath);
      return { device, mimeType: "image/png", data: buffer.toString("base64") };
    } finally {
      await unlink(outPath).catch(() => {});
    }
  }
  if (device.platform === "android") {
    const { stdout } = await exec(adbPath, ["-s", device.target, "exec-out", "screencap", "-p"], {
      encoding: "buffer",
      timeout: 15_000,
      maxBuffer: 25 * 1024 * 1024
    });
    const png = extractPng(stdout);
    if (!png || png.length === 0) {
      throw new Error(`Couldn’t capture a screenshot from ${device.name}.`);
    }
    return { device, mimeType: "image/png", data: png.toString("base64") };
  }
  throw new Error(`Unsupported platform: ${device.platform}`);
}

async function findPreviewPort(platform, target) {
  const ports = ranges[platform];
  if (!ports) return null;
  for (const port of ports) {
    if (await matches(port, platform, target)) return port;
  }
  return null;
}

async function waitForFileReady(filePath, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  let lastSize = -1;
  while (Date.now() < deadline) {
    if (existsSync(filePath)) {
      const size = statSync(filePath).size;
      if (size > 0 && size === lastSize) return true;
      lastSize = size;
    }
    await delay(150);
  }
  return existsSync(filePath) && statSync(filePath).size > 0;
}

async function waitForRemoteScreenrecordExit(serial, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const out = (await adb(["-s", serial, "shell", "pidof", "screenrecord"]).catch(() => "")).trim();
    if (!out) return;
    await delay(150);
  }
}

export async function recordDevice(id, action = "status") {
  if (action !== "start" && action !== "stop" && action !== "status") {
    throw new Error("Invalid record action. Expected start, stop, or status.");
  }
  const device = await resolveDevice(id);
  const localRec = activeRecordings.get(device.id) ?? null;
  const sharedRec = readRecordingState(device.platform, device.target);
  const existing = localRec || sharedRec;

  // Prefer the running preview worker so the UI button and MCP tool share one recording owner.
  if (!localRec) {
    const port = await findPreviewPort(device.platform, device.target);
    if (port !== null) {
      if (action === "start" && device.state !== "running") {
        throw new Error(`${device.name} is not running. Call device_open first.`);
      }
      const method = action === "start" ? "POST" : action === "stop" ? "DELETE" : "GET";
      const response = await fetch(`${origin(port)}/api/record`, {
        method,
        signal: AbortSignal.timeout(20_000)
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || `Couldn’t ${action} recording on ${device.name}.`);
      }
      return {
        device,
        recording: Boolean(data.recording),
        startedAt: data.startedAt ?? null,
        path: data.path ?? null
      };
    }
  }

  if (action === "status") {
    return {
      device,
      recording: Boolean(existing),
      startedAt: existing?.startedAt ?? null,
      path: existing?.path ?? null
    };
  }

  if (action === "start") {
    if (device.state !== "running") {
      throw new Error(`${device.name} is not running. Call device_open first.`);
    }
    if (existing) {
      return {
        device,
        recording: true,
        startedAt: existing.startedAt,
        path: existing.path
      };
    }
    const startedAt = Date.now();
    if (device.platform === "ios") {
      const dest = join(home, "Desktop", recordingFileName(device.name));
      const proc = spawn(
        "/usr/bin/xcrun",
        ["simctl", "io", device.target, "recordVideo", "--codec=h264", "--force", dest],
        {
          stdio: ["ignore", "ignore", "pipe"]
        }
      );
      const rec = {
        proc,
        path: dest,
        startedAt,
        platform: "ios",
        target: device.target,
        mode: "simctl",
        pid: proc.pid
      };
      activeRecordings.set(device.id, rec);
      writeRecordingState("ios", device.target, { path: dest, startedAt, mode: "simctl", pid: proc.pid });
      proc.once("exit", () => {
        if (activeRecordings.get(device.id) === rec) {
          activeRecordings.delete(device.id);
          clearRecordingState("ios", device.target);
        }
      });
      return { device, recording: true, startedAt, path: dest };
    }
    if (device.platform === "android") {
      const isEmulator = /^emulator-\d+$/.test(device.target);
      const previousShowTouches =
        (
          await adb(["-s", device.target, "shell", "settings", "get", "system", "show_touches"]).catch(() => "0")
        ).trim() || "0";
      if (previousShowTouches !== "1") {
        await adb(["-s", device.target, "shell", "settings", "put", "system", "show_touches", "1"]).catch(() => {});
      }
      if (isEmulator) {
        const dest = join(home, "Desktop", recordingFileName(device.name));
        const tempPath = join(
          tmpdir(),
          `ag-emu-record-${device.target.replace(/[^A-Za-z0-9._-]/g, "_")}-${startedAt}.webm`
        );
        const out = await adb(["-s", device.target, "emu", "screenrecord", "start", tempPath]);
        if (/KO:/i.test(out)) {
          if (previousShowTouches !== "1") {
            const val = previousShowTouches === "null" ? "0" : previousShowTouches;
            await adb(["-s", device.target, "shell", "settings", "put", "system", "show_touches", val]).catch(() => {});
          }
          throw new Error(out.trim() || `Couldn’t start recording on ${device.name}.`);
        }
        const state = { path: dest, tempPath, startedAt, mode: "emu-screenrecord", previousShowTouches };
        writeRecordingState("android", device.target, state);
        return { device, recording: true, startedAt, path: dest };
      }
      const dest = join(home, "Desktop", recordingFileName(device.name));
      const remotePath = `/sdcard/ag-record-${startedAt}.mp4`;
      const proc = spawn(adbPath, ["-s", device.target, "shell", "screenrecord", remotePath], {
        stdio: ["ignore", "ignore", "pipe"]
      });
      const rec = {
        proc,
        remotePath,
        path: dest,
        startedAt,
        platform: "android",
        target: device.target,
        mode: "adb-screenrecord",
        pid: proc.pid,
        previousShowTouches
      };
      activeRecordings.set(device.id, rec);
      writeRecordingState("android", device.target, {
        remotePath,
        path: dest,
        startedAt,
        mode: "adb-screenrecord",
        pid: proc.pid,
        previousShowTouches
      });
      proc.once("exit", () => {
        if (activeRecordings.get(device.id) === rec) {
          activeRecordings.delete(device.id);
          clearRecordingState("android", device.target);
        }
      });
      return { device, recording: true, startedAt, path: dest };
    }
    throw new Error(`Unsupported platform: ${device.platform}`);
  }

  // action === "stop"
  if (!existing) {
    return { device, recording: false, startedAt: null, path: null };
  }
  activeRecordings.delete(device.id);
  clearRecordingState(device.platform, device.target);

  if (device.platform === "ios") {
    if (localRec?.proc) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          try {
            localRec.proc.kill("SIGKILL");
          } catch {
            // Process already exited.
          }
          done();
        }, 6_000);
        localRec.proc.once("exit", done);
        try {
          localRec.proc.kill("SIGINT");
        } catch {
          done();
        }
      });
    } else if (sharedRec?.pid) {
      try {
        process.kill(sharedRec.pid, "SIGINT");
      } catch {
        // Already exited.
      }
      const deadline = Date.now() + 6_000;
      while (Date.now() < deadline && isPidAlive(sharedRec.pid)) {
        await delay(100);
      }
      if (isPidAlive(sharedRec.pid)) {
        try {
          process.kill(sharedRec.pid, "SIGKILL");
        } catch {
          // Already exited.
        }
      }
    }
    if (!existsSync(existing.path)) {
      throw new Error(`Couldn’t save recording from ${device.name}.`);
    }
    return { device, recording: false, startedAt: existing.startedAt, path: existing.path };
  }

  if (device.platform === "android") {
    const restoreShowTouches = async () => {
      if (existing.previousShowTouches !== undefined && existing.previousShowTouches !== "1") {
        const val = existing.previousShowTouches === "null" ? "0" : existing.previousShowTouches;
        await adb(["-s", device.target, "shell", "settings", "put", "system", "show_touches", val]).catch(() => {});
      }
    };
    if (existing.mode === "emu-screenrecord") {
      await adb(["-s", device.target, "emu", "screenrecord", "stop"]).catch(() => {});
      await restoreShowTouches();
      const tempPath = existing.tempPath || existing.path;
      const ready = await waitForFileReady(tempPath, 5_000);
      if (!ready) {
        if (tempPath !== existing.path) await unlink(tempPath).catch(() => {});
        throw new Error(`Couldn’t save recording from ${device.name}.`);
      }
      const ffmpeg = findFfmpegPath();
      try {
        await exec(
          ffmpeg,
          [
            "-y",
            "-i",
            tempPath,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            existing.path
          ],
          { timeout: 60_000 }
        );
      } finally {
        if (tempPath !== existing.path) await unlink(tempPath).catch(() => {});
      }
      if (!existsSync(existing.path)) {
        throw new Error(`Couldn’t convert recording to MP4 for ${device.name}. Install ffmpeg (brew install ffmpeg).`);
      }
      return { device, recording: false, startedAt: existing.startedAt, path: existing.path };
    }
    await exec(adbPath, ["-s", device.target, "shell", "pkill", "-INT", "screenrecord"], { timeout: 5_000 }).catch(
      () => {}
    );
    if (localRec?.proc) {
      try {
        localRec.proc.kill("SIGINT");
      } catch {
        // Already exited.
      }
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(done, 4_000);
        localRec.proc.once("exit", done);
      });
    } else if (sharedRec?.pid && isPidAlive(sharedRec.pid)) {
      try {
        process.kill(sharedRec.pid, "SIGINT");
      } catch {
        // Already exited.
      }
    }
    await waitForRemoteScreenrecordExit(device.target, 5_000);
    await restoreShowTouches();
    await exec(adbPath, ["-s", device.target, "pull", existing.remotePath, existing.path], { timeout: 15_000 });
    await exec(adbPath, ["-s", device.target, "shell", "rm", "-f", existing.remotePath], { timeout: 5_000 }).catch(
      () => {}
    );
    if (!existsSync(existing.path)) {
      throw new Error(`Couldn’t save recording from ${device.name}.`);
    }
    return { device, recording: false, startedAt: existing.startedAt, path: existing.path };
  }
  throw new Error(`Unsupported platform: ${device.platform}`);
}

export function stopPreviews() {
  for (const rec of activeRecordings.values()) {
    try {
      rec.proc.kill("SIGINT");
    } catch {
      // Ignore cleanup error.
    }
    clearRecordingState(rec.platform, rec.target);
  }
  activeRecordings.clear();
  for (const worker of children.values()) worker.kill();
}
