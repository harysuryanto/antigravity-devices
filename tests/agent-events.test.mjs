import assert from "node:assert/strict";
import test from "node:test";
import {
  extractDispatchedPoint,
  extractDispatchedTarget,
  extractSnapshotGeometry
} from "../src/devices/agent-device.mjs";
import {
  clearAgentEvents,
  getAgentEvents,
  normalizePoint,
  normalizeRect,
  parseCoordinateTarget,
  recordAgentEvent,
  resolveCachedPoint,
  resolveCachedTarget,
  sanitizeEventLabel,
  setDeviceSnapshotCache
} from "../src/server/agent-events.mjs";
import { buildTouchCursorInjection } from "../src/shared/touch-cursor.mjs";

test("agent-events records monotonic events, filters by sinceSeq, and caps buffer", () => {
  clearAgentEvents();
  const first = recordAgentEvent({
    tool: "device_act",
    action: "press",
    deviceId: "ios:ABC",
    deviceName: "iPhone 16",
    platform: "ios",
    point: { nx: 0.5, ny: 0.25 },
    kind: "tap"
  });
  assert.equal(first.seq, 1);
  assert.deepEqual(first.point, { nx: 0.5, ny: 0.25 });

  const afterZero = getAgentEvents({ sinceSeq: 0 });
  assert.equal(afterZero.latestSeq, 1);
  assert.equal(afterZero.events.length, 1);

  const afterOne = getAgentEvents({ sinceSeq: 1 });
  assert.equal(afterOne.latestSeq, 1);
  assert.equal(afterOne.events.length, 0);

  for (let i = 0; i < 40; i++) {
    recordAgentEvent({ tool: "device_act", action: "press", deviceId: "ios:ABC" });
  }
  const capped = getAgentEvents({ sinceSeq: 0 });
  assert.equal(capped.latestSeq, 41);
  assert.equal(capped.events.length, 32);
  assert.equal(capped.events[0].seq, 10);
});

test("coordinate parsing, normalization, and snapshot ref cache resolution", () => {
  clearAgentEvents();
  assert.deepEqual(parseCoordinateTarget("200 450"), { x: 200, y: 450 });
  assert.deepEqual(parseCoordinateTarget("12.5, 99.5"), { x: 12.5, y: 99.5 });
  assert.equal(parseCoordinateTarget("@e12"), null);
  assert.equal(parseCoordinateTarget("Sign in"), null);

  assert.deepEqual(normalizePoint(100, 200, { width: 400, height: 800 }), { nx: 0.25, ny: 0.25 });
  assert.equal(normalizePoint(500, 200, { width: 400, height: 800 }), null);

  setDeviceSnapshotCache("ios:ABC", {
    viewport: { width: 400, height: 800 },
    refs: new Map([["@e12", { x: 100, y: 300, width: 200, height: 100 }]])
  });
  assert.deepEqual(resolveCachedPoint("ios:ABC", "@e12"), { nx: 0.5, ny: 0.4375 });
  assert.deepEqual(resolveCachedPoint("ios:ABC", "@e12-s3"), { nx: 0.5, ny: 0.4375 });
  assert.deepEqual(resolveCachedPoint("ios:ABC", "100 400"), { nx: 0.25, ny: 0.5 });
  assert.equal(resolveCachedPoint("ios:ABC", "@e99"), null);
  assert.equal(resolveCachedPoint("ios:UNKNOWN", "100 400"), null);
});

test("extractSnapshotGeometry and extractDispatchedPoint handle structured JSON payloads", () => {
  const geometry = extractSnapshotGeometry({
    data: {
      viewport: { width: 1080, height: 2400 },
      nodes: [
        { ref: "e1", rect: { x: 0, y: 0, width: 1080, height: 200 } },
        { ref: "@e2", bounds: { x: 100, y: 1000, width: 200, height: 100 } }
      ]
    }
  });
  assert.deepEqual(geometry.viewport, { width: 1080, height: 2400 });
  assert.deepEqual(geometry.refs.get("@e1"), { x: 0, y: 0, width: 1080, height: 200 });
  assert.deepEqual(geometry.refs.get("@e2"), { x: 100, y: 1000, width: 200, height: 100 });

  assert.deepEqual(extractDispatchedPoint({ data: { point: { x: 540, y: 1200 } } }, geometry.viewport), {
    nx: 0.5,
    ny: 0.5
  });
  assert.deepEqual(extractDispatchedPoint({ x: 270, y: 600 }, geometry.viewport), {
    nx: 0.25,
    ny: 0.25
  });
  assert.deepEqual(
    extractDispatchedPoint({ data: { rect: { x: 100, y: 1000, width: 200, height: 400 } } }, geometry.viewport),
    { nx: 200 / 1080, ny: 0.5 }
  );
});

test("buildTouchCursorInjection embeds style and listener for target canvas selector", () => {
  const html = buildTouchCursorInjection(".device-frame .device canvas");
  assert.ok(html.includes('id="ag-touch-cursor-style"'));
  assert.ok(html.includes('id="ag-touch-cursor-script"'));
  assert.ok(html.includes("ag-tap"));
  assert.ok(html.includes("ag-agent-action"));
  assert.ok(html.includes("ag-agent-cursor"));
  assert.ok(html.includes("ag-agent-cursor-pill"));
  assert.ok(html.includes("ag-agent-rect"));
  assert.ok(html.includes("ag-agent-swipe"));
  assert.ok(html.includes("ag-agent-scan"));
  assert.ok(html.includes("ag-agent-flash"));
  assert.ok(html.includes("--ag-agent"));
  assert.ok(html.includes(".device-frame .device canvas"));
});

test("enriched agent events validate rect, direction, label sanitization, and phase", () => {
  clearAgentEvents();
  assert.deepEqual(normalizeRect({ x: 100, y: 200, width: 200, height: 100 }, { width: 400, height: 800 }), {
    nx: 0.25,
    ny: 0.25,
    nw: 0.5,
    nh: 0.125
  });
  assert.equal(normalizeRect({ x: 0, y: 0, width: 0, height: 100 }, { width: 400, height: 800 }), null);
  assert.equal(sanitizeEventLabel("  Sign   in   now  "), "Sign in now");
  assert.equal(sanitizeEventLabel("a".repeat(60), 10), "aaaaaaaaa…");

  setDeviceSnapshotCache("ios:ABC", {
    viewport: { width: 400, height: 800 },
    refs: new Map([["@e5", { x: 40, y: 160, width: 320, height: 80, label: "Continue" }]])
  });
  assert.deepEqual(resolveCachedTarget("ios:ABC", "@e5"), {
    point: { nx: 0.5, ny: 0.25 },
    rect: { nx: 0.1, ny: 0.2, nw: 0.8, nh: 0.1 },
    label: "Continue"
  });

  const geometry = extractSnapshotGeometry({
    data: {
      viewport: { width: 400, height: 800 },
      nodes: [{ ref: "@e9", label: "Sign in", rect: { x: 20, y: 400, width: 360, height: 48 } }]
    }
  });
  assert.deepEqual(geometry.refs.get("@e9"), { x: 20, y: 400, width: 360, height: 48, label: "Sign in" });

  assert.deepEqual(
    extractDispatchedTarget({ data: { rect: { x: 100, y: 200, width: 200, height: 100 } } }, geometry.viewport),
    {
      point: { nx: 0.5, ny: 0.3125 },
      rect: { nx: 0.25, ny: 0.25, nw: 0.5, nh: 0.125 }
    }
  );

  const event = recordAgentEvent({
    tool: "device_act",
    action: "scroll",
    deviceId: "ios:ABC",
    rect: { nx: 0.1, ny: 0.2, nw: 0.8, nh: 0.1 },
    direction: "DOWN",
    label: "   Submit   button   ",
    phase: "start"
  });
  assert.deepEqual(event.rect, { nx: 0.1, ny: 0.2, nw: 0.8, nh: 0.1 });
  assert.equal(event.direction, "down");
  assert.equal(event.label, "Submit button");
  assert.equal(event.phase, "start");
  clearAgentEvents();
});
