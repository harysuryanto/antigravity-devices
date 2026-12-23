import assert from "node:assert/strict";
import test from "node:test";
import {
  hasOpenOverlay,
  isEditableElement,
  rearmServeSimKeyboard,
  requestParentFrameFocus
} from "../src/devices/ios/client/keyboard-focus.mjs";
import {
  createTouchGuard,
  encodeHidFrame,
  HID_TAG_MULTI_TOUCH,
  HID_TAG_TOUCH,
  parseTouchFrame
} from "../src/devices/ios/client/touch-guard.mjs";
import { DTUHIDD_KEY, isDtuhiddActive, readDtuhiddShadowed, repairDtuhiddInput } from "../src/devices/ios/preview.mjs";

const UDID = "11111111-2222-3333-4444-555555555555";

test("isDtuhiddActive and readDtuhiddShadowed detect Xcode 27 input shadowing", async () => {
  assert.equal(isDtuhiddActive(`${DTUHIDD_KEY} 1\n`), true);
  assert.equal(isDtuhiddActive(`${DTUHIDD_KEY} 0\n`), false);
  assert.equal(isDtuhiddActive(""), false);
  assert.equal(isDtuhiddActive(null), false);

  assert.equal(
    await readDtuhiddShadowed(UDID, {
      exec: async () => ({ stdout: `${DTUHIDD_KEY} 1\n` })
    }),
    true
  );
  assert.equal(
    await readDtuhiddShadowed(UDID, {
      exec: async () => ({ stdout: `${DTUHIDD_KEY} 0\n` })
    }),
    false
  );
  assert.equal(
    await readDtuhiddShadowed(UDID, {
      exec: async () => {
        throw new Error("simctl unavailable");
      }
    }),
    false
  );
});

test("repairDtuhiddInput resets flag, restarts backboardd, settles, and resets session in order", async () => {
  const steps = [];
  const exec = async (_cmd, args) => {
    steps.push(args.slice(2).join(" "));
    if (args.includes("-g")) return { stdout: `${DTUHIDD_KEY} 1\n` };
    return { stdout: "" };
  };
  const wait = async (ms) => {
    steps.push(`wait:${ms}`);
  };
  const resetSession = (id) => {
    steps.push(`reset:${id}`);
  };

  const result = await repairDtuhiddInput(UDID, { exec, wait, settleMs: 250, resetSession });
  assert.deepEqual(result, { ok: true, repaired: true, sessionReset: true });
  assert.deepEqual(steps, [
    `${UDID} notifyutil -g ${DTUHIDD_KEY}`,
    `${UDID} notifyutil -s ${DTUHIDD_KEY} 0`,
    `${UDID} launchctl kickstart -k system/com.apple.backboardd`,
    "wait:250",
    `reset:${UDID}`
  ]);
});

test("repairDtuhiddInput skips backboardd restart when dtuhidd is inactive", async () => {
  const steps = [];
  const exec = async (_cmd, args) => {
    steps.push(args.slice(2).join(" "));
    return { stdout: `${DTUHIDD_KEY} 0\n` };
  };
  const wait = async (ms) => {
    steps.push(`wait:${ms}`);
  };
  const resetSession = (id) => {
    steps.push(`reset:${id}`);
  };

  const result = await repairDtuhiddInput(UDID, { exec, wait, settleMs: 250, resetSession });
  assert.deepEqual(result, { ok: true, repaired: false, sessionReset: true });
  assert.deepEqual(steps, [`${UDID} notifyutil -g ${DTUHIDD_KEY}`, `reset:${UDID}`]);
});

test("createTouchGuard leaves normal gestures untouched and releases orphaned single/multi touches", () => {
  const guard = createTouchGuard();
  const ws = { readyState: 1 };
  const synthetic = [];
  const rawSend = (_socket, frame) => synthetic.push(parseTouchFrame(frame));

  // Normal single-finger tap via ArrayBuffer (matches serve-sim l4())
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "begin", x: 0.2, y: 0.4 }).buffer, rawSend);
  assert.equal(guard.hasPending(), true);
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "move", x: 0.25, y: 0.45 }).buffer, rawSend);
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "end", x: 0.25, y: 0.45 }).buffer, rawSend);
  assert.equal(guard.hasPending(), false);
  assert.equal(guard.release(rawSend), false);
  assert.deepEqual(synthetic, []);

  // Orphaned edge swipe released on blur/mouseleave
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "begin", x: 0.5, y: 0.96, edge: 3 }), rawSend);
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "move", x: 0.5, y: 0.7, edge: 3 }), rawSend);
  assert.equal(guard.release(rawSend), true);
  assert.equal(guard.hasPending(), false);
  assert.deepEqual(synthetic, [{ tag: HID_TAG_TOUCH, payload: { type: "end", x: 0.5, y: 0.7, edge: 3 } }]);

  // Back-to-back begin without end auto-closes the stuck multi-touch first
  synthetic.length = 0;
  guard.onOutgoing(
    ws,
    encodeHidFrame(HID_TAG_MULTI_TOUCH, { type: "begin", x1: 0.3, y1: 0.3, x2: 0.7, y2: 0.7 }),
    rawSend
  );
  guard.onOutgoing(ws, encodeHidFrame(HID_TAG_TOUCH, { type: "begin", x: 0.1, y: 0.1 }), rawSend);
  assert.deepEqual(synthetic, [
    { tag: HID_TAG_MULTI_TOUCH, payload: { type: "end", x1: 0.3, y1: 0.3, x2: 0.7, y2: 0.7 } }
  ]);
  assert.equal(guard.hasPending(), true);

  // Non-touch HID frames do not affect touch state
  guard.onOutgoing(ws, encodeHidFrame(7, { orientation: "landscape_right" }), rawSend);
  assert.equal(guard.hasPending(), true);

  // Closing socket clears pending touch cleanly without sending
  guard.onSocketClosed(ws);
  assert.equal(guard.hasPending(), false);
  assert.equal(guard.release(rawSend), false);
});

test("rearmServeSimKeyboard blurs buttons, dispatches non-bubbling pointerdown on device chrome, and focuses window", () => {
  const dispatched = [];
  let blurred = false;
  let focused = 0;

  const buttonEl = {
    tagName: "BUTTON",
    closest: () => null,
    blur: () => {
      blurred = true;
    }
  };
  const deviceEl = {
    dispatchEvent: (event) => {
      dispatched.push({ type: event.type, bubbles: event.bubbles, cancelable: event.cancelable, button: event.button });
      return true;
    }
  };
  const doc = {
    body: {},
    activeElement: buttonEl,
    querySelector: (sel) => (sel === "[data-device-chrome]" ? deviceEl : null),
    querySelectorAll: () => []
  };
  const win = {
    focus: () => {
      focused++;
    }
  };

  assert.equal(rearmServeSimKeyboard(doc, win), true);
  assert.equal(blurred, true);
  assert.equal(focused, 1);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].type, "pointerdown");
  assert.equal(dispatched[0].bubbles, false);
  assert.equal(dispatched[0].cancelable, false);

  // Respects focusWindow: false to avoid redundant focus calls inside focus handlers
  assert.equal(rearmServeSimKeyboard(doc, win, { focusWindow: false }), true);
  assert.equal(focused, 1);
});

test("rearmServeSimKeyboard skips when an overlay is open or an editable input is focused", () => {
  let dispatched = 0;
  const deviceEl = {
    dispatchEvent: () => {
      dispatched++;
      return true;
    }
  };
  const openDrawer = { getAttribute: (name) => (name === "aria-hidden" ? "false" : null) };
  const closedDrawer = { getAttribute: (name) => (name === "aria-hidden" ? "true" : null) };

  const docWithDrawer = {
    body: {},
    activeElement: {},
    querySelector: () => deviceEl,
    querySelectorAll: () => [openDrawer]
  };
  assert.equal(hasOpenOverlay(docWithDrawer), true);
  assert.equal(rearmServeSimKeyboard(docWithDrawer, { focus() {} }), false);
  assert.equal(dispatched, 0);

  const docWithFoldMenu = {
    body: {},
    activeElement: {},
    querySelector: () => deviceEl,
    querySelectorAll: () => [closedDrawer]
  };
  assert.equal(hasOpenOverlay(docWithFoldMenu, { foldMenuOpen: true }), true);
  assert.equal(rearmServeSimKeyboard(docWithFoldMenu, { focus() {} }, { foldMenuOpen: true }), false);
  assert.equal(dispatched, 0);

  const inputEl = { tagName: "INPUT", closest: () => ({}) };
  assert.equal(isEditableElement(inputEl), true);
  assert.equal(isEditableElement({ isContentEditable: true }), true);
  assert.equal(isEditableElement({ tagName: "BUTTON", closest: () => null }), false);

  const docWithInput = {
    body: {},
    activeElement: inputEl,
    querySelector: () => deviceEl,
    querySelectorAll: () => []
  };
  assert.equal(rearmServeSimKeyboard(docWithInput, { focus() {} }), false);
  assert.equal(dispatched, 0);
});

test("requestParentFrameFocus posts ag-focus-frame only to an ancestor window", () => {
  const posted = [];
  const parentWin = {
    postMessage: (msg, origin) => posted.push({ msg, origin })
  };
  const selfWin = { parent: parentWin };
  assert.equal(requestParentFrameFocus(selfWin), true);
  assert.deepEqual(posted, [{ msg: { type: "ag-focus-frame" }, origin: "*" }]);

  const topWin = {};
  topWin.parent = topWin;
  assert.equal(requestParentFrameFocus(topWin), false);
});
