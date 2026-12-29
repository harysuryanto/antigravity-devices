import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import { getActiveSplit, getFocusedDeviceId, getVisibleDeviceIds } from "./split-model.mjs";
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

export function postAgentActionToFrame(entry, event) {
  if (!entry?.origin || !entry.iframe.contentWindow || !event || typeof event !== "object") return;
  try {
    entry.iframe.contentWindow.postMessage(
      {
        type: "ag-agent-action",
        tool: event.tool || "",
        action: event.action || "",
        kind: event.kind || "",
        direction: event.direction || "",
        label: event.label || "",
        phase: event.phase || "",
        statusText: event.statusText || "",
        point: event.point || null,
        rect: event.rect || null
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
  postAgentActionToFrame(entry, {
    tool: "device_act",
    action: kind === "longpress" ? "longpress" : "press",
    point,
    kind: kind === "longpress" ? "longpress" : "tap"
  });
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

export function findFrameDeviceByWindow(win) {
  if (!win) return "";
  for (const [id, entry] of state.frames) {
    if (entry.iframe.contentWindow === win) return id;
  }
  return "";
}

export function focusActiveFrame({ focusInlinePicker = false } = {}) {
  const focusedId = getFocusedDeviceId(state.layout);
  if (focusedId) {
    const entry = state.frames.get(focusedId);
    if (!entry || entry.iframe.inert) return;
    entry.iframe.focus({ preventScroll: true });
    if (entry.origin && entry.iframe.contentWindow) {
      try {
        entry.iframe.contentWindow.postMessage({ type: "ag-focus" }, entry.origin);
      } catch {
        // Ignore cross-frame timing errors before stream page mounts.
      }
    }
    return;
  }
  if (focusInlinePicker && !els.splitPicker.hidden) {
    const input = els.splitPicker.querySelector(".split-picker-input");
    if (input && !input.disabled) input.focus({ preventScroll: true });
  }
}

export function updateViewerVisibility() {
  const activeView = state.layout.activeView;
  const activeSplit = getActiveSplit(state.layout);
  const visibleIds = getVisibleDeviceIds(state.layout);

  let mode = "none";
  if (activeSplit) {
    mode = "split";
  } else if (activeView?.type === "single" && state.frames.has(activeView.id)) {
    mode = "single";
  }

  const hasVisibleStage = mode !== "none";
  els.viewer.dataset.inactive = String(!hasVisibleStage);
  els.viewer.dataset.mode = mode;
  els.viewer.dataset.stacked = String(Boolean(state.stackedSplit));

  if (hasVisibleStage) els.viewer.removeAttribute("aria-hidden");
  else els.viewer.setAttribute("aria-hidden", "true");

  if (activeSplit) {
    const focusSlot = activeView.focusSlot === 1 ? 1 : 0;
    const act0 = activeSplit.slots[0] ? state.agentActivity.get(activeSplit.slots[0]) : null;
    const act1 = activeSplit.slots[1] ? state.agentActivity.get(activeSplit.slots[1]) : null;
    els.viewer.style.setProperty("--split-ratio", String(activeSplit.ratio));
    els.viewer.dataset.focusSlot = String(focusSlot);

    els.splitDivider.hidden = false;
    els.splitDivider.setAttribute("aria-orientation", state.stackedSplit ? "horizontal" : "vertical");
    els.splitDivider.setAttribute("aria-valuenow", String(Math.round(activeSplit.ratio * 100)));
    els.splitDivider.setAttribute("aria-valuemin", "20");
    els.splitDivider.setAttribute("aria-valuemax", "80");

    els.splitPaneRing0.hidden = false;
    els.splitPaneRing1.hidden = false;
    els.splitPaneRing0.dataset.focused = String(focusSlot === 0);
    els.splitPaneRing1.dataset.focused = String(focusSlot === 1);
    els.splitPaneRing0.dataset.agentActive = String(Boolean(act0));
    els.splitPaneRing1.dataset.agentActive = String(Boolean(act1));

    const emptySlot = activeSplit.slots[0] === null ? 0 : activeSplit.slots[1] === null ? 1 : -1;
    if (emptySlot >= 0) {
      els.splitPicker.hidden = false;
      els.splitPicker.dataset.slot = String(emptySlot);
      els.splitPicker.dataset.focused = String(focusSlot === emptySlot);
    } else {
      els.splitPicker.hidden = true;
      delete els.splitPicker.dataset.slot;
    }

    els.splitMenuWrap.hidden = false;
    els.splitMenuBtn.innerHTML = state.stackedSplit ? ICONS.splitStacked : ICONS.split;
  } else {
    const singleActivity = mode === "single" && activeView?.id ? state.agentActivity.get(activeView.id) : null;
    els.viewer.style.removeProperty("--split-ratio");
    delete els.viewer.dataset.focusSlot;
    els.splitDivider.hidden = true;
    els.splitPaneRing0.hidden = !singleActivity;
    els.splitPaneRing0.dataset.focused = "false";
    els.splitPaneRing0.dataset.agentActive = String(Boolean(singleActivity));
    els.splitPaneRing1.hidden = true;
    els.splitPaneRing1.dataset.focused = "false";
    els.splitPaneRing1.dataset.agentActive = "false";
    els.splitPicker.hidden = true;
    delete els.splitPicker.dataset.slot;
    els.splitMenuWrap.hidden = true;
    if (!els.splitMenu.hidden) {
      els.splitMenu.hidden = true;
      els.splitMenuBtn.setAttribute("aria-expanded", "false");
    }
  }

  // Update drop-zone labels for stacked vs side-by-side layout
  const zones = els.splitDropOverlay.querySelectorAll(".split-drop-pill");
  if (zones.length === 2) {
    zones[0].textContent = state.stackedSplit ? "Split Top" : "Split Left";
    zones[1].textContent = state.stackedSplit ? "Split Bottom" : "Split Right";
  }

  for (const [id, entry] of state.frames) {
    let pane = "hidden";
    let focused = false;
    if (mode === "single" && activeView?.id === id) {
      pane = "single";
      focused = true;
    } else if (mode === "split" && activeSplit) {
      if (activeSplit.slots[0] === id) {
        pane = "split-0";
        focused = activeView.focusSlot === 0;
      } else if (activeSplit.slots[1] === id) {
        pane = "split-1";
        focused = activeView.focusSlot === 1;
      }
    }
    const isActive = pane !== "hidden";
    if (!isActive && document.activeElement === entry.iframe) entry.iframe.blur();
    entry.iframe.dataset.active = String(isActive);
    entry.iframe.dataset.pane = pane;
    entry.iframe.dataset.focused = String(focused);
    entry.iframe.inert = !isActive;
    entry.iframe.tabIndex = isActive ? 0 : -1;
  }

  return visibleIds;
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
  iframe.dataset.pane = "hidden";
  iframe.dataset.focused = "false";
  iframe.inert = true;
  iframe.tabIndex = -1;
  entry = { iframe, origin: url.origin };
  iframe.addEventListener("load", () => {
    postThemeToFrame(entry);
    if (getFocusedDeviceId(state.layout) === device.id && !entry.iframe.inert) {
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
