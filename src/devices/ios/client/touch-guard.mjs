const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export const HID_TAG_TOUCH = 3;
export const HID_TAG_MULTI_TOUCH = 5;

export function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

export function encodeHidFrame(tag, payload) {
  const json = utf8Encoder.encode(JSON.stringify(payload));
  const frame = new Uint8Array(1 + json.length);
  frame[0] = tag;
  frame.set(json, 1);
  return frame;
}

export function parseTouchFrame(data) {
  const bytes = toBytes(data);
  if (!bytes || bytes.length < 2) return null;
  const tag = bytes[0];
  if (tag !== HID_TAG_TOUCH && tag !== HID_TAG_MULTI_TOUCH) return null;
  try {
    const payload = JSON.parse(utf8Decoder.decode(bytes.subarray(1)));
    if (!payload || typeof payload !== "object") return null;
    if (payload.type !== "begin" && payload.type !== "move" && payload.type !== "end") return null;
    return { tag, payload };
  } catch {
    return null;
  }
}

/**
 * Tracks in-flight single/multi-touch HID frames so orphaned gestures
 * (right-click, window blur, release outside iframe, tab hide) always emit a
 * matching "end" frame instead of leaving a stuck finger on the digitizer.
 */
export function createTouchGuard() {
  let pending = null;
  let pendingWs = null;

  const isOpen = (ws) => Boolean(ws && ws.readyState === 1);
  const buildEndFrame = (entry) => encodeHidFrame(entry.tag, { ...entry.payload, type: "end" });

  return {
    hasPending() {
      return pending !== null;
    },

    onOutgoing(ws, data, rawSend) {
      const parsed = parseTouchFrame(data);
      if (!parsed) return;
      const { tag, payload } = parsed;
      if (payload.type === "begin") {
        if (pending && isOpen(pendingWs)) {
          rawSend(pendingWs, buildEndFrame(pending));
        }
        pending = { tag, payload };
        pendingWs = ws;
        return;
      }
      if (payload.type === "move") {
        pending = { tag, payload };
        pendingWs = ws;
        return;
      }
      if (payload.type === "end") {
        pending = null;
        pendingWs = null;
      }
    },

    release(rawSend) {
      if (!pending) return false;
      const entry = pending;
      const ws = pendingWs;
      pending = null;
      pendingWs = null;
      if (isOpen(ws)) {
        rawSend(ws, buildEndFrame(entry));
        return true;
      }
      return false;
    },

    onSocketClosed(ws) {
      if (pendingWs === ws) {
        pending = null;
        pendingWs = null;
      }
    }
  };
}
