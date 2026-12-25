import {
  findFrameDeviceByWindow,
  focusActiveFrame,
  syncStreamTheme,
  updateViewerVisibility
} from "./modules/frames.js";
import { applyHostContext, broadcast, openExternalLink, parse } from "./modules/mcp-bridge.js";
import {
  applyListing,
  draw,
  getBackFocusDeviceId,
  reload,
  scheduleAutoRefresh,
  showPicker,
  stopAllRunning,
  stopAutoRefresh,
  syncFollowAgentEnabled,
  syncMetricsEnabled,
  tabsCtrl,
  wakeAndRefresh
} from "./modules/picker.js";
import { loadSettings, toggleAgentControl, toggleFollowAgent, toggleShowMetrics } from "./modules/settings.js";
import { getVisibleDeviceIds } from "./modules/split-model.mjs";
import { closeSplitMenus, handleMenuKeydown, initSplitDivider, initViewerResizeObserver } from "./modules/split-ui.js";
import { els, showError, state } from "./modules/state.js";
import { checkUpdate, drawUpdate, runUpdate } from "./modules/updater.js";

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
  if (state.hostPinnedTheme) return;
  state.currentTheme = event.matches ? "dark" : "light";
  syncStreamTheme();
});

function setDevicesMenuOpen(open) {
  els.devicesMenu.hidden = !open;
  els.devicesMenuBtn.setAttribute("aria-expanded", String(open));
}

els.devicesMenuBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  closeSplitMenus();
  setDevicesMenuOpen(els.devicesMenu.hidden);
});
els.splitMenuBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  if (!els.devicesMenu.hidden) setDevicesMenuOpen(false);
  tabsCtrl.openSplitToolbarMenu();
});
els.showMetricsToggle.addEventListener("click", () => {
  void toggleShowMetrics({ onShowMetricsChange: syncMetricsEnabled });
});
els.followAgentToggle.addEventListener("click", () => {
  void toggleFollowAgent({ onFollowAgentChange: syncFollowAgentEnabled });
});
document.addEventListener("click", (event) => {
  if (!els.devicesMenu.hidden && !event.target.closest(".title-menu-wrap")) {
    setDevicesMenuOpen(false);
  }
  if (
    (!els.tabContextMenu.hidden && !event.target.closest("#tab-context-menu")) ||
    (!els.splitMenu.hidden && !event.target.closest("#split-menu-wrap"))
  ) {
    closeSplitMenus();
  }
  const link = event.target.closest("a[data-external-link]");
  if (!link) return;
  event.preventDefault();
  setDevicesMenuOpen(false);
  openExternalLink(link.href);
});

els.stopAll.addEventListener("click", () => stopAllRunning());
els.agentControlToggle.addEventListener("click", () => {
  void toggleAgentControl();
});
els.refresh.addEventListener("click", async () => {
  await reload();
  els.refresh.focus();
});
els.back.addEventListener("click", () => {
  closeSplitMenus();
  if (state.layout.activeView) showPicker(getBackFocusDeviceId());
});
els.dismissError.addEventListener("click", () => {
  showError("");
});
els.updateAction.addEventListener("click", () => {
  void runUpdate();
});
els.dismissUpdate.addEventListener("click", () => {
  state.updateDismissed = true;
  drawUpdate();
});
els.filterInput.addEventListener("input", () => {
  state.filterQuery = els.filterInput.value;
  draw();
});
els.filterInput.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  if (els.filterInput.value) {
    state.filterQuery = "";
    els.filterInput.value = "";
    draw();
  }
  els.filterInput.blur();
});
els.clearFilter.addEventListener("click", () => {
  state.filterQuery = "";
  els.filterInput.value = "";
  draw();
  els.filterInput.focus();
});
addEventListener("keydown", (event) => {
  if (handleMenuKeydown(event)) return;
  if (event.key === "Escape" && !els.devicesMenu.hidden) {
    event.preventDefault();
    setDevicesMenuOpen(false);
    els.devicesMenuBtn.focus();
    return;
  }
  if (event.key !== "/" || els.picker.hidden || els.searchWrap.hidden) return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
  event.preventDefault();
  els.filterInput.focus();
});

initSplitDivider({
  onRatioChange: (ratio) => tabsCtrl.updateActiveSplitRatio(ratio),
  onResetRatio: () => tabsCtrl.resetActiveSplitRatio()
});

initViewerResizeObserver({
  onStackedChange: () => {
    updateViewerVisibility();
  }
});

draw();

addEventListener("message", ({ source, data }) => {
  if (data?.type === "ag-focus-frame") {
    const senderDeviceId = findFrameDeviceByWindow(source);
    if (!senderDeviceId) return;
    if (getVisibleDeviceIds(state.layout).includes(senderDeviceId)) {
      closeSplitMenus();
      tabsCtrl.focusPaneDevice(senderDeviceId);
      if (data.rearm !== false) focusActiveFrame();
    }
    return;
  }
  if (source !== parent || data?.jsonrpc !== "2.0") return;
  if (data.method === "ping" && data.id !== undefined) {
    broadcast({ id: data.id, result: {} });
    return;
  }
  if (data.id === 1 && data.result) {
    state.connected = true;
    applyHostContext(data.result.hostContext);
    broadcast({ method: "ui/notifications/initialized" });
    draw();
    void reload();
    void loadSettings({ onShowMetricsChange: syncMetricsEnabled, onFollowAgentChange: syncFollowAgentEnabled });
    void checkUpdate();
    return;
  }
  if (data.method === "ui/notifications/host-context-changed") {
    applyHostContext(data.params);
    return;
  }
  if (data.method === "ui/notifications/tool-result") {
    try {
      const payload = parse(data.params);
      if (Array.isArray(payload?.devices)) {
        const isCurrentServer =
          Boolean(state.liveServerInstanceId) && payload.serverInstanceId === state.liveServerInstanceId;
        if (isCurrentServer) state.listingVersion++;
        applyListing(payload, { fromToolResult: true });
        scheduleAutoRefresh();
      }
    } catch (error) {
      if (!state.listing) showError(error.message);
    }
    return;
  }
  const pending = state.requests.get(data.id);
  if (pending) {
    state.requests.delete(data.id);
    clearTimeout(pending.timeout);
    if (data.error) pending.reject(new Error(data.error.message));
    else pending.resolve(data.result);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopAutoRefresh();
  else wakeAndRefresh();
});
addEventListener("focus", () => wakeAndRefresh());
addEventListener("blur", () => {
  closeSplitMenus();
  // Fallback cross-iframe focus detection: clicking directly inside an iframe moves document.activeElement to that iframe.
  const activeEl = document.activeElement;
  if (activeEl?.tagName === "IFRAME" && activeEl.dataset.device) {
    const devId = activeEl.dataset.device;
    if (getVisibleDeviceIds(state.layout).includes(devId)) {
      tabsCtrl.focusPaneDevice(devId);
    }
  }
  scheduleAutoRefresh();
});
els.picker.addEventListener("pointerenter", () => {
  if (!state.autoRefreshTimer && !state.backgroundRefreshing) wakeAndRefresh();
  else state.lastActivityAt = Date.now();
});

broadcast({
  id: 1,
  method: "ui/initialize",
  params: { protocolVersion: "2026-01-26", appInfo: { name: "Devices", version: "0.6.0" }, appCapabilities: {} }
});
