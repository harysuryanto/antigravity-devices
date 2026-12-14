import assert from "node:assert/strict";
import test from "node:test";
import { buildActArgs, buildTargetArgs, buildWaitArgs, resolveSafeCwd } from "../src/devices/agent-device.mjs";

test("buildTargetArgs maps iOS and Android devices", () => {
  assert.deepEqual(buildTargetArgs({ platform: "ios", target: "UUID-123" }), [
    "--platform",
    "ios",
    "--udid",
    "UUID-123"
  ]);
  assert.deepEqual(buildTargetArgs({ platform: "android", target: "emulator-5554" }), [
    "--platform",
    "android",
    "--serial",
    "emulator-5554"
  ]);
  assert.throws(() => buildTargetArgs({ platform: "web", target: "x" }), /Unsupported platform/);
});

test("buildActArgs validates and builds arguments for all supported actions", () => {
  assert.deepEqual(buildActArgs({ action: "press", target: " @e12 " }), ["press", "@e12", "--settle"]);
  assert.deepEqual(buildActArgs({ action: "click", target: "Submit", settle: false }), ["click", "Submit"]);
  assert.deepEqual(buildActArgs({ action: "longpress", target: "@e3" }), ["longpress", "@e3", "--settle"]);
  assert.deepEqual(buildActArgs({ action: "fill", target: "@e5", text: "hello@example.com" }), [
    "fill",
    "@e5",
    "hello@example.com",
    "--settle"
  ]);
  assert.deepEqual(buildActArgs({ action: "scroll", direction: "UP", until: "Settings" }), [
    "scroll",
    "up",
    "--until",
    "Settings",
    "--settle"
  ]);
  assert.deepEqual(buildActArgs({ action: "scroll" }), ["scroll", "down", "--settle"]);
  assert.deepEqual(buildActArgs({ action: "back" }), ["back", "--settle"]);
  assert.deepEqual(buildActArgs({ action: "home", settle: true }), ["home"]);
});

test("buildActArgs rejects invalid inputs", () => {
  assert.throws(() => buildActArgs({ action: "unknown" }), /Unsupported action/);
  assert.throws(() => buildActArgs({ action: "press", target: "   " }), /requires a target/);
  assert.throws(() => buildActArgs({ action: "fill", target: "@e1" }), /requires text/);
  assert.throws(() => buildActArgs({ action: "scroll", direction: "diagonal" }), /Invalid scroll direction/);
});

test("buildWaitArgs validates and builds wait arguments", () => {
  assert.deepEqual(buildWaitArgs({}), ["wait", "stable"]);
  assert.deepEqual(buildWaitArgs({ mode: "text", value: " Welcome ", timeoutMs: 4999.6 }), [
    "wait",
    "text",
    "Welcome",
    "--timeout",
    "5000"
  ]);
  assert.deepEqual(buildWaitArgs({ mode: "absent", value: "Loading" }), ["wait", "absent", "Loading"]);
  assert.throws(() => buildWaitArgs({ mode: "invalid" }), /Unsupported wait mode/);
  assert.throws(() => buildWaitArgs({ mode: "text", value: "" }), /requires a non-empty value/);
});

test("resolveSafeCwd returns a non-empty directory path", () => {
  const cwd = resolveSafeCwd();
  assert.equal(typeof cwd, "string");
  assert.ok(cwd.length > 0);
});
