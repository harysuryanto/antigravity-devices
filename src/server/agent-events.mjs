const MAX_EVENTS = 32;
let eventSeq = 0;
const events = [];
const snapshotCache = new Map();

function normalizeUnit(value, size) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) return null;
  const ratio = value / size;
  if (ratio < 0 || ratio > 1) return null;
  return ratio;
}

export function normalizePoint(x, y, viewport) {
  const nx = normalizeUnit(x, viewport?.width);
  const ny = normalizeUnit(y, viewport?.height);
  if (nx === null || ny === null) return null;
  return { nx, ny };
}

export function parseCoordinateTarget(target) {
  if (typeof target !== "string") return null;
  const match = target.trim().match(/^(\d+(?:\.\d+)?)\s*(?:,|\s+)\s*(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return null;
  return { x, y };
}

export function setDeviceSnapshotCache(deviceId, cache) {
  if (!deviceId || !cache || typeof cache !== "object") return;
  const viewport =
    cache.viewport &&
    typeof cache.viewport.width === "number" &&
    cache.viewport.width > 0 &&
    typeof cache.viewport.height === "number" &&
    cache.viewport.height > 0
      ? { width: cache.viewport.width, height: cache.viewport.height }
      : null;
  const refs = cache.refs instanceof Map ? cache.refs : new Map(Object.entries(cache.refs || {}));
  snapshotCache.set(deviceId, { viewport, refs, at: Date.now() });
}

export function getDeviceSnapshotViewport(deviceId) {
  return snapshotCache.get(deviceId)?.viewport || null;
}

export function resolveCachedPoint(deviceId, target) {
  if (!deviceId || typeof target !== "string") return null;
  const trimmed = target.trim();
  const cached = snapshotCache.get(deviceId);
  if (!cached?.viewport) return null;

  const coords = parseCoordinateTarget(trimmed);
  if (coords) {
    return normalizePoint(coords.x, coords.y, cached.viewport);
  }

  const refMatch = trimmed.match(/^(@e\d+)(?:-s\d+)?$/);
  if (refMatch) {
    const rect = cached.refs.get(refMatch[1]);
    if (rect && typeof rect.x === "number" && typeof rect.y === "number") {
      const cx = rect.x + (typeof rect.width === "number" ? rect.width / 2 : 0);
      const cy = rect.y + (typeof rect.height === "number" ? rect.height / 2 : 0);
      return normalizePoint(cx, cy, cached.viewport);
    }
  }

  return null;
}

export function recordAgentEvent({
  tool,
  action = "",
  deviceId,
  deviceName = "",
  platform = "",
  point = null,
  kind = ""
}) {
  if (!tool || !deviceId) return null;
  const validPoint =
    point &&
    typeof point.nx === "number" &&
    Number.isFinite(point.nx) &&
    point.nx >= 0 &&
    point.nx <= 1 &&
    typeof point.ny === "number" &&
    Number.isFinite(point.ny) &&
    point.ny >= 0 &&
    point.ny <= 1
      ? { nx: point.nx, ny: point.ny }
      : null;
  const entry = {
    seq: ++eventSeq,
    at: Date.now(),
    tool,
    ...(action ? { action } : {}),
    deviceId,
    ...(deviceName ? { deviceName } : {}),
    ...(platform ? { platform } : {}),
    ...(validPoint ? { point: validPoint } : {}),
    ...(kind ? { kind } : {})
  };
  events.push(entry);
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }
  return entry;
}

export function getAgentEvents({ sinceSeq = 0 } = {}) {
  const after = typeof sinceSeq === "number" && Number.isFinite(sinceSeq) && sinceSeq > 0 ? sinceSeq : 0;
  return {
    latestSeq: eventSeq,
    events: events.filter((event) => event.seq > after)
  };
}

export function clearAgentEvents() {
  eventSeq = 0;
  events.length = 0;
  snapshotCache.clear();
}
