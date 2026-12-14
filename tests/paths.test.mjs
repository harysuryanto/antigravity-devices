import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  findAdbPath,
  findAvdHome,
  findSdkRoot,
  iniValue,
  PLUGIN_ROOT,
  pluginPath,
  runtimeToolPath
} from "../src/shared/paths.mjs";

test("PLUGIN_ROOT and path helpers resolve repository root and subpaths", () => {
  assert.ok(existsSync(pluginPath("plugin.json")));
  assert.equal(pluginPath("src", "server", "index.mjs"), join(PLUGIN_ROOT, "src/server/index.mjs"));
  assert.equal(runtimeToolPath("node_modules/serve-sim"), join(PLUGIN_ROOT, "runtime-tools/node_modules/serve-sim"));
});

test("findSdkRoot, findAdbPath, and findAvdHome respect environment overrides", () => {
  const temp = mkdtempSync(join(tmpdir(), "ag-paths-test-"));
  try {
    const sdk = join(temp, "sdk");
    const avd = join(temp, "custom-avd");
    mkdirSync(join(sdk, "platform-tools"), { recursive: true });
    writeFileSync(join(sdk, "platform-tools/adb"), "");
    mkdirSync(avd, { recursive: true });

    assert.equal(findSdkRoot({ env: { ANDROID_HOME: sdk }, home: temp, requireAdb: true }), sdk);
    assert.equal(findAdbPath({ env: { ANDROID_HOME: sdk }, home: temp }), join(sdk, "platform-tools/adb"));
    assert.equal(findAvdHome({ env: { ANDROID_AVD_HOME: avd }, home: temp }), avd);
    assert.equal(findSdkRoot({ env: {}, home: temp, requireAdb: true }), "");
    assert.equal(findAdbPath({ env: {}, home: temp }), "adb");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("iniValue parses key-value pairs cleanly", () => {
  const text = "hw.lcd.width=1080\nhw.lcd.height = 2400\nimage.sysdir.1=system-images/android-35/\n";
  assert.equal(iniValue(text, "hw\\.lcd\\.width"), "1080");
  assert.equal(iniValue(text, "image\\.sysdir\\.1"), "system-images/android-35/");
  assert.equal(iniValue(text, "missing\\.key"), "");
});
