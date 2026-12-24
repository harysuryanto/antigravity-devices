import { els, state } from "./state.js";

export function postThemeToFrame(entry) {
  if (!entry?.origin || !entry.iframe.contentWindow) return;
  try {
    entry.iframe.contentWindow.postMessage(
      {
        type: "ag-theme",
        theme: state.currentTheme,
        variables: state.currentVariables
      },
      entry.origin
    );
  } catch {
    // Ignore cross-frame timing errors before stream page mounts.
  }
}

export function postMetricsToFrame(entry, text = "") {
  if (!entry?.origin || !entry.iframe.contentWindow) return;
  try {
    entry.iframe.contentWindow.postMessage(
      {
        type: "ag-metrics",
        text
      },
      entry.origin
    );
  } catch {
    // Ignore cross-frame timing errors before stream page mounts.
  }
}

export function postTapToFrame(entry, point, kind = "tap") {
  if (!entry?.origin || !entry.iframe.contentWindow || !point) return;
  if (typeof point.nx !== "number" || typeof point.ny !== "number") return;
  try {
    entry.iframe.contentWindow.postMessage(
      {
        type: "ag-tap",
        nx: point.nx,
        ny: point.ny,
        kind: kind === "longpress" ? "longpress" : "tap"
      },
      entry.origin
    );
  } catch {
    // Ignore cross-frame timing errors before stream page mounts.
  }
}

export function clearStreamMetrics() {
  for (const entry of state.frames.values()) {
    postMetricsToFrame(entry, "");
  }
}

export function syncStreamTheme() {
  for (const entry of state.frames.values()) {
    postThemeToFrame(entry);
  }
}

export function focusActiveFrame() {
  if (!state.activeDevice) return;
  const entry = state.frames.get(state.activeDevice);
  if (!entry || entry.iframe.inert) return;
  entry.iframe.focus({ preventScroll: true });
  if (entry.origin && entry.iframe.contentWindow) {
    try {
      entry.iframe.contentWindow.postMessage({ type: "ag-focus" }, entry.origin);
    } catch {
      // Ignore cross-frame timing errors before stream page mounts.
    }
  }
}

export function updateViewerVisibility() {
  const hasActive = Boolean(state.activeDevice) && state.frames.has(state.activeDevice);
  els.viewer.dataset.inactive = String(!hasActive);
  if (hasActive) els.viewer.removeAttribute("aria-hidden");
  else els.viewer.setAttribute("aria-hidden", "true");
  for (const [id, entry] of state.frames) {
    const isActive = hasActive && id === state.activeDevice;
    if (!isActive && document.activeElement === entry.iframe) entry.iframe.blur();
    entry.iframe.dataset.active = String(isActive);
    entry.iframe.inert = !isActive;
    entry.iframe.tabIndex = isActive ? 0 : -1;
  }
}

export function ensureFrame(device, url) {
  let entry = state.frames.get(device.id);
  if (entry && entry.origin === url.origin) {
    entry.iframe.title = device.name + " live preview";
    return entry;
  }
  if (entry) {
    entry.iframe.src = "about:blank";
    entry.iframe.remove();
    state.frames.delete(device.id);
  }
  const iframe = document.createElement("iframe");
  iframe.title = device.name + " live preview";
  iframe.dataset.device = device.id;
  iframe.dataset.active = "false";
  iframe.inert = true;
  iframe.tabIndex = -1;
  entry = { iframe, origin: url.origin };
  iframe.addEventListener("load", () => {
    postThemeToFrame(entry);
    if (state.activeDevice === device.id && !entry.iframe.inert) {
      focusActiveFrame();
    }
  });
  url.searchParams.set("layout", "compact");
  url.searchParams.set("theme", state.currentTheme);
  if (device.platform === "ios" && /\bduo\b/i.test(device.name || "")) {
    url.searchParams.set("duo", "1");
  }
  iframe.src = url.href;
  els.viewer.append(iframe);
  state.frames.set(device.id, entry);
  return entry;
}

export function destroyFrame(id) {
  const entry = state.frames.get(id);
  if (!entry) return;
  state.frames.delete(id);
  entry.iframe.src = "about:blank";
  entry.iframe.remove();
}
