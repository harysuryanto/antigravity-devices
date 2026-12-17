import assert from "node:assert/strict";
import test from "node:test";
import {
  getAndroidRotation,
  nextPortraitLandscapeRotation,
  parseAndroidRotation,
  toggleAndroidRotation
} from "../src/devices/android/rotate.mjs";

test("parseAndroidRotation prefers dumpsys rotation and falls back to settings", () => {
  assert.equal(parseAndroidRotation("  DisplayRotation\n    mRotation=3 mDeferredRotationPauseCount=0\n", "0"), 3);
  assert.equal(
    parseAndroidRotation(
      "overrideConfig={mDisplayRotation=ROTATION_270 mRotation=ROTATION_270}\n    mRotation=1 mDeferredRotationPauseCount=0\n",
      ""
    ),
    1
  );
  assert.equal(parseAndroidRotation("no rotation here", " 2\n"), 2);
  assert.equal(parseAndroidRotation("", "not-a-number"), null);
  assert.equal(parseAndroidRotation(null, undefined), null);
});

test("nextPortraitLandscapeRotation maps even rotations to landscape and odd rotations to portrait", () => {
  assert.equal(nextPortraitLandscapeRotation(0), 1);
  assert.equal(nextPortraitLandscapeRotation(1), 0);
  assert.equal(nextPortraitLandscapeRotation(2), 1);
  assert.equal(nextPortraitLandscapeRotation(3), 0);
  assert.equal(nextPortraitLandscapeRotation(null), 1);
  assert.equal(nextPortraitLandscapeRotation(undefined), 1);
});

test("getAndroidRotation uses dumpsys first and settings as fallback", async () => {
  const dumpsysExec = async (args) => {
    assert.deepEqual(args, ["-s", "emulator-5554", "shell", "dumpsys", "window", "displays"]);
    return { ok: true, stdout: "    mRotation=2 mDeferredRotationPauseCount=0\n", stderr: "" };
  };
  assert.equal(await getAndroidRotation("emulator-5554", dumpsysExec), 2);

  const calls = [];
  const fallbackExec = async (args) => {
    calls.push(args);
    if (args.includes("dumpsys")) return { ok: true, stdout: "no numeric rotation", stderr: "" };
    return { ok: true, stdout: "3\n", stderr: "" };
  };
  assert.equal(await getAndroidRotation("emulator-5554", fallbackExec), 3);
  assert.equal(calls.length, 2);
});

test("toggleAndroidRotation disables auto-rotate and sets the opposite orientation", async () => {
  const portraitCalls = [];
  const portraitExec = async (args) => {
    portraitCalls.push(args);
    if (args.includes("dumpsys")) {
      return { ok: true, stdout: "    mRotation=0 mDeferredRotationPauseCount=0\n", stderr: "" };
    }
    return { ok: true, stdout: "", stderr: "" };
  };
  assert.deepEqual(await toggleAndroidRotation("emulator-5554", portraitExec), { ok: true, rotation: 1 });
  assert.deepEqual(portraitCalls[1], [
    "-s",
    "emulator-5554",
    "shell",
    "settings",
    "put",
    "system",
    "accelerometer_rotation",
    "0"
  ]);
  assert.deepEqual(portraitCalls[2], [
    "-s",
    "emulator-5554",
    "shell",
    "settings",
    "put",
    "system",
    "user_rotation",
    "1"
  ]);

  const landscapeCalls = [];
  const landscapeExec = async (args) => {
    landscapeCalls.push(args);
    if (args.includes("dumpsys")) {
      return { ok: true, stdout: "    mRotation=1 mDeferredRotationPauseCount=0\n", stderr: "" };
    }
    return { ok: true, stdout: "", stderr: "" };
  };
  assert.deepEqual(await toggleAndroidRotation("pixel-9", landscapeExec), { ok: true, rotation: 0 });
  assert.deepEqual(landscapeCalls[2], ["-s", "pixel-9", "shell", "settings", "put", "system", "user_rotation", "0"]);
});

test("toggleAndroidRotation reports failures from adb writes", async () => {
  const failingExec = async (args) => {
    if (args.includes("dumpsys")) {
      return { ok: true, stdout: "    mRotation=0 mDeferredRotationPauseCount=0\n", stderr: "" };
    }
    if (args.includes("accelerometer_rotation")) return { ok: false, stdout: "", stderr: "boom" };
    return { ok: true, stdout: "", stderr: "" };
  };
  assert.deepEqual(await toggleAndroidRotation("emulator-5554", failingExec), { ok: false, rotation: null });
});
