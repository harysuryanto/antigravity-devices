import assert from "node:assert/strict";
import test from "node:test";
import { extractDispatchedPoint, extractSnapshotGeometry } from "../src/devices/agent-device.mjs";
import {
  clearAgentEvents,
  getAgentEvents,
  normalizePoint,
  parseCoordinateTarget,
  recordAgentEvent,
  resolveCachedPoint,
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
  assert.ok(html.includes(".device-frame .device canvas"));
});
