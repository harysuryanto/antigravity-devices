const MAX_EVENTS = 32;
const MAX_LABEL_LEN = 48;
const VALID_DIRECTIONS = new Set(["up", "down", "left", "right", "top", "bottom"]);
const VALID_PHASES = new Set(["start", "done"]);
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

function clampUnit(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

export function sanitizeEventLabel(value, maxLen = MAX_LABEL_LEN) {
  if (typeof value !== "string") return "";
  const compact = value.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function normalizePoint(x, y, viewport) {
  const nx = normalizeUnit(x, viewport?.width);
  const ny = normalizeUnit(y, viewport?.height);
  if (nx === null || ny === null) return null;
  return { nx, ny };
}

export function normalizeRect(rect, viewport) {
  if (!rect || typeof rect !== "object" || !viewport) return null;
  if (
    typeof rect.x !== "number" ||
    !Number.isFinite(rect.x) ||
    typeof rect.y !== "number" ||
    !Number.isFinite(rect.y) ||
    typeof rect.width !== "number" ||
    !Number.isFinite(rect.width) ||
    typeof rect.height !== "number" ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null;
  }
  if (
    typeof viewport.width !== "number" ||
    !Number.isFinite(viewport.width) ||
    viewport.width <= 0 ||
    typeof viewport.height !== "number" ||
    !Number.isFinite(viewport.height) ||
    viewport.height <= 0
  ) {
    return null;
  }
  const x0 = Math.max(0, Math.min(viewport.width, rect.x));
  const y0 = Math.max(0, Math.min(viewport.height, rect.y));
  const x1 = Math.max(0, Math.min(viewport.width, rect.x + rect.width));
  const y1 = Math.max(0, Math.min(viewport.height, rect.y + rect.height));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  const nx = clampUnit(x0 / viewport.width);
  const ny = clampUnit(y0 / viewport.height);
  const nw = clampUnit(w / viewport.width);
  const nh = clampUnit(h / viewport.height);
  if (nx === null || ny === null || nw === null || nh === null || nw <= 0 || nh <= 0) return null;
  return { nx, ny, nw, nh };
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

export function resolveCachedTarget(deviceId, target) {
  if (!deviceId || typeof target !== "string") return null;
  const trimmed = target.trim();
  const cached = snapshotCache.get(deviceId);
  if (!cached?.viewport) return null;

  const coords = parseCoordinateTarget(trimmed);
  if (coords) {
    const point = normalizePoint(coords.x, coords.y, cached.viewport);
    return point ? { point, rect: null, label: "" } : null;
  }

  const refMatch = trimmed.match(/^(@e\d+)(?:-s\d+)?$/);
  if (refMatch) {
    const entry = cached.refs.get(refMatch[1]);
    if (entry && typeof entry.x === "number" && typeof entry.y === "number") {
      const cx = entry.x + (typeof entry.width === "number" ? entry.width / 2 : 0);
      const cy = entry.y + (typeof entry.height === "number" ? entry.height / 2 : 0);
      const point = normalizePoint(cx, cy, cached.viewport);
      const rect = normalizeRect(entry, cached.viewport);
      const label = sanitizeEventLabel(entry.label || "");
      if (point || rect) {
        return { point, rect, label };
      }
    }
  }

  return null;
}

export function resolveCachedPoint(deviceId, target) {
  return resolveCachedTarget(deviceId, target)?.point || null;
}

export function recordAgentEvent({
  tool,
  action = "",
  deviceId,
  deviceName = "",
  platform = "",
  point = null,
  rect = null,
  kind = "",
  direction = "",
  label = "",
  phase = ""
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
  const validRect =
    rect &&
    typeof rect.nx === "number" &&
    Number.isFinite(rect.nx) &&
    rect.nx >= 0 &&
    rect.nx <= 1 &&
    typeof rect.ny === "number" &&
    Number.isFinite(rect.ny) &&
    rect.ny >= 0 &&
    rect.ny <= 1 &&
    typeof rect.nw === "number" &&
    Number.isFinite(rect.nw) &&
    rect.nw > 0 &&
    rect.nw <= 1 &&
    typeof rect.nh === "number" &&
    Number.isFinite(rect.nh) &&
    rect.nh > 0 &&
    rect.nh <= 1
      ? { nx: rect.nx, ny: rect.ny, nw: rect.nw, nh: rect.nh }
      : null;
  const normalizedDir = typeof direction === "string" ? direction.trim().toLowerCase() : "";
  const validDirection = VALID_DIRECTIONS.has(normalizedDir) ? normalizedDir : "";
  const validLabel = sanitizeEventLabel(label);
  const validPhase = typeof phase === "string" && VALID_PHASES.has(phase) ? phase : "";
  const entry = {
    seq: ++eventSeq,
    at: Date.now(),
    tool,
    ...(action ? { action } : {}),
    deviceId,
    ...(deviceName ? { deviceName } : {}),
    ...(platform ? { platform } : {}),
    ...(validPoint ? { point: validPoint } : {}),
    ...(validRect ? { rect: validRect } : {}),
    ...(kind ? { kind } : {}),
    ...(validDirection ? { direction: validDirection } : {}),
    ...(validLabel ? { label: validLabel } : {}),
    ...(validPhase ? { phase: validPhase } : {})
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
