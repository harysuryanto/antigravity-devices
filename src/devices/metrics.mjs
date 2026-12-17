import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const PS_TIMEOUT_MS = 4_000;
const PS_MAX_BUFFER = 8 * 1024 * 1024;
const TOP_TIMEOUT_MS = 4_000;
const TOP_MAX_BUFFER = 8 * 1024 * 1024;

const MEM_UNIT_KB = {
  B: 1 / 1024,
  K: 1,
  M: 1024,
  G: 1024 * 1024,
  T: 1024 * 1024 * 1024
};

export function parseTopMemValue(token) {
  if (typeof token !== "string") return null;
  const match = token.trim().match(/^(\d+(?:\.\d+)?)([BKMGT])[+-]?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  const mult = MEM_UNIT_KB[match[2].toUpperCase()];
  if (!Number.isFinite(value) || !mult) return null;
  return value * mult;
}

export function parseTopMemOutput(output) {
  const byPid = new Map();
  if (typeof output !== "string" || !output.trim()) return byPid;
  let inTable = false;
  for (const line of output.split(/\r?\n/)) {
    if (!inTable) {
      if (/^\s*PID\s+MEM\b/i.test(line)) inTable = true;
      continue;
    }
    const match = line.match(/^\s*(\d+)\s+(\S+)/);
    if (!match) continue;
    const pid = Number(match[1]);
    const kb = parseTopMemValue(match[2]);
    if (kb !== null) byPid.set(pid, kb);
  }
  return byPid;
}

export function parsePsTable(output) {
  if (typeof output !== "string" || !output.trim()) return [];
  const rows = [];
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(.*)$/);
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      cpu: Number(match[3]),
      rssKb: Number(match[4]),
      args: match[5]
    });
  }
  return rows;
}

export function extractEmulatorMatch(args) {
  if (typeof args !== "string" || !/\bqemu-system-[^\s/]+/.test(args)) return null;
  let avd = "";
  const avdFlag = args.match(/(?:^|\s)-avd(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/);
  if (avdFlag) {
    avd = avdFlag[1] || avdFlag[2] || avdFlag[3] || "";
  } else {
    const atAvd = args.match(/(?:^|\s)@([^\s"']+)/);
    if (atAvd) avd = atAvd[1];
  }

  let port = "";
  const portFlag = args.match(/(?:^|\s)-port(?:=|\s+)(\d+)/);
  if (portFlag) {
    port = portFlag[1];
  } else {
    const portsFlag = args.match(/(?:^|\s)-ports(?:=|\s+)(\d+),\d+/);
    if (portsFlag) port = portsFlag[1];
  }

  if (!avd && !port) return null;
  return { avd, port };
}

export function extractSimulatorUdid(text) {
  if (typeof text !== "string") return "";
  const envMatch = text.match(
    /\bSIMULATOR_UDID=([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})\b/
  );
  if (envMatch) return envMatch[1].toUpperCase();
  const pathMatch = text.match(
    /CoreSimulator\/Devices\/([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})\b/
  );
  if (pathMatch) return pathMatch[1].toUpperCase();
  return "";
}

export function parsePsEnvOutput(output) {
  const byPid = new Map();
  if (typeof output !== "string" || !output.trim()) return byPid;
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(.*)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const udid = extractSimulatorUdid(match[2]);
    if (udid) byPid.set(pid, udid);
  }
  return byPid;
}

export function aggregateProcessTree(processes, rootPids, footprintKbByPid = null) {
  const byPid = new Map();
  const children = new Map();
  for (const proc of processes) {
    byPid.set(proc.pid, proc);
    let list = children.get(proc.ppid);
    if (!list) {
      list = [];
      children.set(proc.ppid, list);
    }
    list.push(proc.pid);
  }

  const visited = new Set();
  const stack = [...rootPids];
  let cpu = 0;
  let memKb = 0;
  while (stack.length > 0) {
    const pid = stack.pop();
    if (visited.has(pid)) continue;
    visited.add(pid);
    const proc = byPid.get(pid);
    if (!proc) continue;
    cpu += proc.cpu;
    memKb += footprintKbByPid?.has(pid) ? footprintKbByPid.get(pid) : proc.rssKb;
    const kids = children.get(pid);
    if (kids) {
      for (const kid of kids) {
        if (!visited.has(kid)) stack.push(kid);
      }
    }
  }
  return {
    cpu: Math.round(cpu * 10) / 10,
    memoryMb: Math.round(memKb / 1024)
  };
}

export function computeDeviceMetrics(devices, processes, simPidToUdid = new Map(), footprintKbByPid = null) {
  const metrics = {};
  if (!Array.isArray(devices) || devices.length === 0 || !Array.isArray(processes) || processes.length === 0) {
    return metrics;
  }

  const simRootsByUdid = new Map();
  for (const [pid, udid] of simPidToUdid.entries()) {
    let roots = simRootsByUdid.get(udid);
    if (!roots) {
      roots = [];
      simRootsByUdid.set(udid, roots);
    }
    roots.push(pid);
  }

  const qemuEntries = [];
  for (const proc of processes) {
    const match = extractEmulatorMatch(proc.args);
    if (match) qemuEntries.push({ pid: proc.pid, ...match });
  }

  const usedQemuPids = new Set();

  for (const device of devices) {
    if (!device || typeof device.id !== "string") continue;

    if (device.platform === "ios") {
      const udid = String(device.target || "").toUpperCase();
      const roots = udid ? simRootsByUdid.get(udid) : null;
      if (roots && roots.length > 0) {
        metrics[device.id] = aggregateProcessTree(processes, roots, footprintKbByPid);
      }
      continue;
    }

    if (device.platform === "android") {
      const portMatch = String(device.target || "").match(/^emulator-(\d+)$/);
      const port = portMatch ? portMatch[1] : "";
      const avdName = device.id.startsWith("avd:") ? device.id.slice(4) : String(device.name || "");

      let matched = null;
      if (port) {
        matched = qemuEntries.find((entry) => !usedQemuPids.has(entry.pid) && entry.port === port);
      }
      if (!matched && avdName) {
        matched = qemuEntries.find((entry) => !usedQemuPids.has(entry.pid) && entry.avd === avdName);
      }
      if (matched) {
        usedQemuPids.add(matched.pid);
        metrics[device.id] = aggregateProcessTree(processes, [matched.pid], footprintKbByPid);
      }
    }
  }

  return metrics;
}

async function runPs(args) {
  const { stdout } = await exec("/bin/ps", args, {
    timeout: PS_TIMEOUT_MS,
    maxBuffer: PS_MAX_BUFFER
  });
  return stdout;
}

async function runTop(args) {
  const { stdout } = await exec("/usr/bin/top", args, {
    timeout: TOP_TIMEOUT_MS,
    maxBuffer: TOP_MAX_BUFFER
  });
  return stdout;
}

export async function collectDeviceMetrics(devices) {
  const targets = Array.isArray(devices)
    ? devices.filter(
        (d) => d && typeof d.id === "string" && (d.platform === "ios" || d.platform === "android") && !d.physical
      )
    : [];
  if (targets.length === 0) return { metrics: {} };

  const [psOutput, footprintKbByPid] = await Promise.all([
    runPs(["-axo", "pid=,ppid=,%cpu=,rss=,args="]),
    runTop(["-l", "1", "-stats", "pid,mem"])
      .then((out) => parseTopMemOutput(out))
      .catch(() => null)
  ]);
  const processes = parsePsTable(psOutput);

  const simPidToUdid = new Map();
  const hasIos = targets.some((d) => d.platform === "ios");
  if (hasIos) {
    const launchdPids = processes
      .filter((proc) => /(?:^|\/)launchd_sim(?:\s|$)/.test(proc.args))
      .map((proc) => proc.pid);
    if (launchdPids.length > 0) {
      try {
        const envOutput = await runPs(["-eww", "-p", launchdPids.join(","), "-o", "pid=,command="]);
        for (const [pid, udid] of parsePsEnvOutput(envOutput).entries()) {
          simPidToUdid.set(pid, udid);
        }
      } catch {
        // Ignore transient ps errors if a simulator just exited.
      }
    }
  }

  return { metrics: computeDeviceMetrics(targets, processes, simPidToUdid, footprintKbByPid) };
}
