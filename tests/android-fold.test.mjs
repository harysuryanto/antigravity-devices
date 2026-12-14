import assert from "node:assert/strict";
import test from "node:test";
import {
  getFoldStatus,
  isEmulatorSerial,
  resolveFoldableGrpcTouchSize,
  setFoldHingeAngle,
  setFoldPosture
} from "../src/devices/android/fold.mjs";

test("isEmulatorSerial validates emulator serial strings", () => {
  assert.equal(isEmulatorSerial("emulator-5554"), true);
  assert.equal(isEmulatorSerial("emulator-5556"), true);
  assert.equal(isEmulatorSerial("pixel-9"), false);
  assert.equal(isEmulatorSerial("emulator-5554;rm -rf /"), false);
  assert.equal(isEmulatorSerial(null), false);
});

test("resolveFoldableGrpcTouchSize maps unfolded and folded displays accurately", () => {
  const pixelFold = { lcdWidth: 2076, lcdHeight: 2152, foldWidth: 1080, foldHeight: 2424 };

  // Unfolded portrait & landscape
  assert.deepEqual(resolveFoldableGrpcTouchSize(2076, 2152, pixelFold), { width: 2076, height: 2152 });
  assert.deepEqual(resolveFoldableGrpcTouchSize(2152, 2076, pixelFold), { width: 2152, height: 2076 });

  // Folded cover display portrait & landscape (maps to base lcd orientation)
  assert.deepEqual(resolveFoldableGrpcTouchSize(1080, 2424, pixelFold), { width: 2076, height: 2152 });
  assert.deepEqual(resolveFoldableGrpcTouchSize(2424, 1080, pixelFold), { width: 2152, height: 2076 });

  // Missing inputs
  assert.equal(resolveFoldableGrpcTouchSize(0, 100, pixelFold), null);
  assert.equal(resolveFoldableGrpcTouchSize(1080, 2424, null), null);
});

test("getFoldStatus returns unsupported for non-emulator or disabled hinge", async () => {
  assert.deepEqual(await getFoldStatus("bad-serial"), { supported: false, posture: null, hingeAngle: null });

  const disabled = await getFoldStatus("emulator-5554", async () => ({
    ok: true,
    stdout: "KO: 'hinge-angle0' sensor is disabled\nOK",
    stderr: ""
  }));
  assert.deepEqual(disabled, { supported: false, posture: null, hingeAngle: null });
});

test("getFoldStatus parses hinge angle and prefers Base state posture", async () => {
  const calls = [];
  const fakeExec = async (args) => {
    calls.push(args);
    if (args.includes("hinge-angle0")) {
      return { ok: true, stdout: "hinge-angle0 = 130.000\nOK\n", stderr: "" };
    }
    return {
      ok: true,
      stdout: "Committed state: name='REAR_DISPLAY_MODE'\nBase state: DeviceState{identifier=2, name='HALF_OPENED'}\n",
      stderr: ""
    };
  };

  const status = await getFoldStatus("emulator-5554", fakeExec);
  assert.deepEqual(status, { supported: true, posture: "half_opened", hingeAngle: 130 });
  assert.equal(calls.length, 2);
});

test("setFoldPosture executes fold/unfold and confirms posture", async () => {
  let currentAngle = 180;
  let currentState = "OPENED";
  const commands = [];
  const fakeExec = async (args) => {
    commands.push(args.join(" "));
    if (args.includes("fold")) {
      currentAngle = 0;
      currentState = "CLOSED";
      return { ok: true, stdout: "OK\n", stderr: "" };
    }
    if (args.includes("unfold")) {
      currentAngle = 180;
      currentState = "OPENED";
      return { ok: true, stdout: "OK\n", stderr: "" };
    }
    if (args.includes("hinge-angle0") && args.includes("get")) {
      return { ok: true, stdout: `hinge-angle0 = ${currentAngle}\nOK\n`, stderr: "" };
    }
    if (args.includes("base-state")) {
      return { ok: true, stdout: `Base state: name='${currentState}'\n`, stderr: "" };
    }
    return { ok: true, stdout: "OK\n", stderr: "" };
  };

  const folded = await setFoldPosture("emulator-5554", "closed", fakeExec);
  assert.deepEqual(folded, { supported: true, posture: "closed", hingeAngle: 0 });
  assert.ok(commands.some((cmd) => cmd.includes("emu fold")));

  await assert.rejects(() => setFoldPosture("emulator-5554", "invalid", fakeExec), /posture must be/);
});

test("setFoldHingeAngle validates bounds and unfolds before setting intermediate angle", async () => {
  let currentAngle = 0;
  let currentState = "CLOSED";
  const commands = [];
  const fakeExec = async (args) => {
    commands.push(args.join(" "));
    if (args.includes("unfold")) {
      currentAngle = 180;
      currentState = "OPENED";
      return { ok: true, stdout: "OK\n", stderr: "" };
    }
    if (args.includes("set") && args.includes("hinge-angle0")) {
      currentAngle = Number(args.at(-1));
      currentState = "HALF_OPENED";
      return { ok: true, stdout: "OK\n", stderr: "" };
    }
    if (args.includes("get") && args.includes("hinge-angle0")) {
      return { ok: true, stdout: `hinge-angle0 = ${currentAngle}\nOK\n`, stderr: "" };
    }
    return { ok: true, stdout: `Base state: name='${currentState}'\n`, stderr: "" };
  };

  await assert.rejects(() => setFoldHingeAngle("emulator-5554", 200, fakeExec), /between 0 and 180/);

  const book = await setFoldHingeAngle("emulator-5554", 130, fakeExec);
  assert.deepEqual(book, { supported: true, posture: "half_opened", hingeAngle: 130 });
  assert.ok(commands.some((cmd) => cmd.includes("emu unfold")));
  assert.ok(commands.some((cmd) => cmd.includes("sensor set hinge-angle0 130")));
});
