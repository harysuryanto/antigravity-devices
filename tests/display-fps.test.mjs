import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MAX_FPS,
  detectMonitorMaxFps,
  MAX_MONITOR_FPS,
  parseDisplayRefreshRates
} from "../src/shared/display-fps.mjs";

test("parseDisplayRefreshRates parses single and multi-monitor refresh rates", () => {
  assert.deepEqual(parseDisplayRefreshRates("60"), [60]);
  assert.deepEqual(parseDisplayRefreshRates("100\n"), [100]);
  assert.deepEqual(parseDisplayRefreshRates("60,120"), [60, 120]);
  assert.deepEqual(parseDisplayRefreshRates("100, 144\n240"), [100, 144, 240]);
});

test("parseDisplayRefreshRates rounds decimals, clamps to MAX_MONITOR_FPS, and ignores invalid tokens", () => {
  assert.deepEqual(parseDisplayRefreshRates("119.88"), [120]);
  assert.deepEqual(parseDisplayRefreshRates("500"), [MAX_MONITOR_FPS]);
  assert.deepEqual(parseDisplayRefreshRates("0, -1, NaN, 20, 1200, abc"), []);
  assert.deepEqual(parseDisplayRefreshRates(""), []);
  assert.deepEqual(parseDisplayRefreshRates(null), []);
});

test("detectMonitorMaxFps picks the highest attached macOS display refresh rate", () => {
  assert.equal(
    detectMonitorMaxFps({
      platform: "darwin",
      exec: () => "60,120\n"
    }),
    120
  );
  assert.equal(
    detectMonitorMaxFps({
      platform: "darwin",
      exec: () => "100\n"
    }),
    100
  );
});

test("detectMonitorMaxFps falls back to DEFAULT_MAX_FPS on non-darwin or errors", () => {
  let called = false;
  assert.equal(
    detectMonitorMaxFps({
      platform: "linux",
      exec: () => {
        called = true;
        return "120";
      }
    }),
    DEFAULT_MAX_FPS
  );
  assert.equal(called, false);

  assert.equal(
    detectMonitorMaxFps({
      platform: "darwin",
      exec: () => {
        throw new Error("osascript failed");
      }
    }),
    DEFAULT_MAX_FPS
  );

  assert.equal(
    detectMonitorMaxFps({
      platform: "darwin",
      exec: () => ""
    }),
    DEFAULT_MAX_FPS
  );
});
