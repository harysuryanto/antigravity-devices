import assert from "node:assert/strict";
import test from "node:test";
import { getAndroidSkinResponse } from "../src/devices/android/skin.mjs";
import { formatPhysicalAndroidName, isEmulatorSerial, parseAdbDevices } from "../src/devices/registry.mjs";

test("isEmulatorSerial distinguishes emulators from physical serials", () => {
  assert.equal(isEmulatorSerial("emulator-5554"), true);
  assert.equal(isEmulatorSerial("emulator-5556"), true);
  assert.equal(isEmulatorSerial("R58M1234ABC"), false);
  assert.equal(isEmulatorSerial("192.168.1.42:5555"), false);
  assert.equal(isEmulatorSerial("adb-R58M1234ABC-abc123._adb-tls-connect._tcp"), false);
  assert.equal(isEmulatorSerial(""), false);
});

test("parseAdbDevices extracts online emulator and physical serials only", () => {
  const output = [
    "List of devices attached",
    "emulator-5554\tdevice",
    "R58M1234ABC\tdevice",
    "192.168.1.42:5555\tdevice",
    "adb-R58M1234ABC-abc123._adb-tls-connect._tcp\tdevice",
    "OFFLINE123\toffline",
    "UNAUTH456\tunauthorized",
    ""
  ].join("\n");

  assert.deepEqual(parseAdbDevices(output), [
    "emulator-5554",
    "R58M1234ABC",
    "192.168.1.42:5555",
    "adb-R58M1234ABC-abc123._adb-tls-connect._tcp"
  ]);
});

test("formatPhysicalAndroidName prefers marketname, then manufacturer + model, then serial", () => {
  assert.equal(
    formatPhysicalAndroidName({
      marketname: "Pixel 9 Pro",
      manufacturer: "Google",
      model: "Pixel 9 Pro",
      serial: "ABC123"
    }),
    "Pixel 9 Pro"
  );
  assert.equal(
    formatPhysicalAndroidName({
      marketname: "",
      manufacturer: "Samsung",
      model: "SM-S928B",
      serial: "R58M1234ABC"
    }),
    "Samsung SM-S928B"
  );
  assert.equal(
    formatPhysicalAndroidName({
      marketname: "",
      manufacturer: "Google",
      model: "Google Pixel 8",
      serial: "XYZ"
    }),
    "Google Pixel 8"
  );
  assert.equal(
    formatPhysicalAndroidName({
      marketname: "",
      manufacturer: "",
      model: "",
      serial: "R58M1234ABC"
    }),
    "R58M1234ABC"
  );
});

test("getAndroidSkinResponse returns unavailable for physical device serials", () => {
  const result = getAndroidSkinResponse("R58M1234ABC");
  assert.equal(result.available, false);
});
