import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateProcessTree,
  computeDeviceMetrics,
  extractEmulatorMatch,
  extractSimulatorUdid,
  parsePsEnvOutput,
  parsePsTable,
  parseTopMemOutput,
  parseTopMemValue
} from "../src/devices/metrics.mjs";

test("parsePsTable parses macOS ps output rows", () => {
  const sample = [
    "  101     1  12.5 524288 /Applications/Xcode.app/Contents/Developer/Platforms/iPhoneOS.platform/Library/Developer/CoreSimulator/Profiles/Runtimes/iOS.simruntime/Contents/Resources/RuntimeRoot/sbin/launchd_sim",
    "  202   101   3.2 102400 /usr/libexec/SpringBoard",
    "  303     1  45.0 2097152 /Users/me/Library/Android/sdk/emulator/qemu/darwin-aarch64/qemu-system-aarch64 -avd Pixel_8 -port 5554"
  ].join("\n");

  const rows = parsePsTable(sample);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    pid: 101,
    ppid: 1,
    cpu: 12.5,
    rssKb: 524288,
    args: "/Applications/Xcode.app/Contents/Developer/Platforms/iPhoneOS.platform/Library/Developer/CoreSimulator/Profiles/Runtimes/iOS.simruntime/Contents/Resources/RuntimeRoot/sbin/launchd_sim"
  });
  assert.equal(rows[2].pid, 303);
  assert.equal(rows[2].cpu, 45.0);
  assert.equal(rows[2].rssKb, 2097152);
});

test("extractEmulatorMatch extracts AVD name and console port from qemu args", () => {
  assert.deepEqual(
    extractEmulatorMatch("/sdk/emulator/qemu/darwin-aarch64/qemu-system-aarch64 -avd Pixel_8_Pro -port 5554"),
    { avd: "Pixel_8_Pro", port: "5554" }
  );
  assert.deepEqual(extractEmulatorMatch("/sdk/qemu-system-x86_64 @Medium_Phone -ports 5556,5557"), {
    avd: "Medium_Phone",
    port: "5556"
  });
  assert.equal(extractEmulatorMatch("/usr/bin/python3 -m http.server"), null);
});

test("extractSimulatorUdid and parsePsEnvOutput find simulator UDIDs", () => {
  const udid = "A1B2C3D4-E5F6-4789-ABCD-0123456789AB";
  assert.equal(extractSimulatorUdid(`launchd_sim FOO=1 SIMULATOR_UDID=${udid.toLowerCase()} BAR=2`), udid);
  assert.equal(extractSimulatorUdid(`/Users/me/Library/Developer/CoreSimulator/Devices/${udid}/data`), udid);

  const map = parsePsEnvOutput(`  101 /sbin/launchd_sim SIMULATOR_UDID=${udid}\n  102 /sbin/other`);
  assert.equal(map.get(101), udid);
  assert.equal(map.has(102), false);
});

test("aggregateProcessTree sums CPU and RSS across descendants", () => {
  const procs = [
    { pid: 10, ppid: 1, cpu: 1.5, rssKb: 102400, args: "launchd_sim" },
    { pid: 11, ppid: 10, cpu: 4.2, rssKb: 204800, args: "SpringBoard" },
    { pid: 12, ppid: 11, cpu: 2.3, rssKb: 51200, args: "MyApp" },
    { pid: 99, ppid: 1, cpu: 50.0, rssKb: 999999, args: "unrelated" }
  ];
  assert.deepEqual(aggregateProcessTree(procs, [10]), {
    cpu: 8,
    memoryMb: 350
  });
});

test("computeDeviceMetrics maps iOS process trees and Android qemu instances by port and AVD", () => {
  const udid = "A1B2C3D4-E5F6-4789-ABCD-0123456789AB";
  const procs = [
    { pid: 100, ppid: 1, cpu: 2.0, rssKb: 102400, args: "/sbin/launchd_sim" },
    { pid: 101, ppid: 100, cpu: 6.4, rssKb: 409600, args: "/usr/libexec/SpringBoard" },
    { pid: 200, ppid: 1, cpu: 22.6, rssKb: 1572864, args: "/sdk/qemu-system-aarch64 -avd Pixel_8 -port 5554" },
    { pid: 201, ppid: 1, cpu: 14.1, rssKb: 1048576, args: "/sdk/qemu-system-aarch64 -avd Pixel_8 -port 5556" }
  ];
  const simMap = new Map([[100, udid]]);
  const devices = [
    { id: `ios:${udid}`, platform: "ios", target: udid, name: "iPhone 16 Pro" },
    { id: "avd:Pixel_8", platform: "android", target: "emulator-5554", name: "Pixel_8" },
    { id: "android:emulator-5556", platform: "android", target: "emulator-5556", name: "Pixel_8 (emulator-5556)" }
  ];

  const result = computeDeviceMetrics(devices, procs, simMap);
  assert.deepEqual(result, {
    [`ios:${udid}`]: { cpu: 8.4, memoryMb: 500 },
    "avd:Pixel_8": { cpu: 22.6, memoryMb: 1536 },
    "android:emulator-5556": { cpu: 14.1, memoryMb: 1024 }
  });
});

test("parseTopMemValue and parseTopMemOutput parse macOS top phys_footprint values", () => {
  assert.equal(parseTopMemValue("0B"), 0);
  assert.equal(parseTopMemValue("512B"), 0.5);
  assert.equal(parseTopMemValue("4096K"), 4096);
  assert.equal(parseTopMemValue("12M+"), 12 * 1024);
  assert.equal(parseTopMemValue("1.5G-"), 1.5 * 1024 * 1024);
  assert.equal(parseTopMemValue("invalid"), null);

  const sample = [
    "Processes: 512 total, 2 running, 510 sleeping, 2400 threads",
    "2026/12/17 15:30:00",
    "PhysMem: 12G used (2048M wired, 3072M compressor), 4096M unused.",
    "",
    "PID    MEM",
    "100    24M",
    "101    128M+",
    "200    1024M-"
  ].join("\n");

  const map = parseTopMemOutput(sample);
  assert.equal(map.get(100), 24 * 1024);
  assert.equal(map.get(101), 128 * 1024);
  assert.equal(map.get(200), 1024 * 1024);
  assert.equal(map.size, 3);
});

test("aggregateProcessTree prefers phys_footprint over rssKb and falls back when missing", () => {
  const procs = [
    { pid: 10, ppid: 1, cpu: 1.5, rssKb: 500 * 1024, args: "launchd_sim" },
    { pid: 11, ppid: 10, cpu: 4.2, rssKb: 800 * 1024, args: "SpringBoard" },
    { pid: 12, ppid: 11, cpu: 2.3, rssKb: 50 * 1024, args: "MyApp" }
  ];
  const footprint = new Map([
    [10, 20 * 1024],
    [11, 130 * 1024]
  ]);
  // PID 12 is missing from footprint map, so it falls back to rssKb (50 MB)
  assert.deepEqual(aggregateProcessTree(procs, [10], footprint), {
    cpu: 8,
    memoryMb: 200
  });
});
