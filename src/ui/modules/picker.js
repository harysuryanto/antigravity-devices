import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import {
  clearStreamMetrics,
  destroyFrame,
  ensureFrame,
  focusActiveFrame,
  postAgentActionToFrame,
  postMetricsToFrame,
  syncStreamTheme,
  updateViewerVisibility
} from "./frames.js";
import { call, parse } from "./mcp-bridge.js";
import {
  fillSplitSlot,
  findDeviceLocation,
  findSplitById,
  getPrimaryActiveDeviceId,
  getVisibleDeviceIds,
  openTab,
  removeDevice,
  showAllDevices
} from "./split-model.mjs";
import { els, PLATFORMS, showError, state } from "./state.js";
import { createTabsController } from "./tabs.js";

const POLL_STARTING_MS = 3_000;
const POLL_FOCUSED_MS = 5_000;
const POLL_UNFOCUSED_MS = 12_000;
const METRICS_FOCUSED_MS = 3_000;
const METRICS_UNFOCUSED_MS = 8_000;
const AGENT_EVENTS_FOCUSED_MS = 250;
const AGENT_EVENTS_ACTIVE_UNFOCUSED_MS = 400;
const AGENT_EVENTS_UNFOCUSED_MS = 1_500;
const AGENT_RECENT_WINDOW_MS = 15_000;
const AGENT_ACTIVITY_TTL_MS = 3_200;
const AGENT_WAIT_TTL_MS = 15_000;
const AGENT_DONE_TTL_MS = 1_200;
const UNFOCUSED_IDLE_MS = 120_000;
const REFOCUS_COOLDOWN_MS = 2_000;

let tabsCtrl;

function formatDeviceMetrics(metric) {
  if (!metric || typeof metric.cpu !== "number" || typeof metric.memoryMb !== "number") return "";
  const cpuText = metric.cpu < 10 ? `${metric.cpu.toFixed(1)}%` : `${Math.round(metric.cpu)}%`;
  const memText = metric.memoryMb >= 1024 ? `${(metric.memoryMb / 1024).toFixed(1)} GB` : `${metric.memoryMb} MB`;
  return `CPU ${cpuText} · Memory ${memText}`;
}

function getRunningVirtualDevices() {
  return (state.listing?.devices || []).filter((d) => d.state === "running" && !d.physical);
}

function getMetricsTargets() {
  if (!els.picker.hidden) return getRunningVirtualDevices();
  const visibleIds = getVisibleDeviceIds(state.layout);
  if (!visibleIds.length) return [];
  const targets = [];
  for (const id of visibleIds) {
    const dev = state.openDevices.get(id) || state.listing?.devices?.find((d) => d.id === id);
    if (dev && !dev.physical) targets.push(dev);
  }
  return targets;
}

function updateMetricsDom() {
  for (const el of els.groups.querySelectorAll("[data-metrics-for]")) {
    const text = formatDeviceMetrics(state.deviceMetrics.get(el.dataset.metricsFor));
    el.textContent = text || "CPU — · Memory —";
  }
}

function makeSkeletonSection(platform) {
  const section = document.createElement("section");
  section.className = "platform-group";
  const header = document.createElement("div");
  header.className = "group-header";
  const title = document.createElement("h2");
  title.className = "group-title";
  title.innerHTML = ICONS[platform.id];
  const label = document.createElement("span");
  label.textContent = platform.label;
  title.append(label);
  const count = document.createElement("span");
  count.className = "skeleton-bar skeleton-count";
  count.setAttribute("aria-hidden", "true");
  header.append(title, count);
  section.append(header);

  const list = document.createElement("ul");
  list.className = "group-card";
  list.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 2; i++) {
    const row = document.createElement("li");
    row.className = "device-row";
    const glyph = document.createElement("div");
    glyph.className = "device-glyph skeleton-bar";
    const info = document.createElement("div");
    info.className = "device-info";
    const sName = document.createElement("div");
    sName.className = "skeleton-bar skeleton-name";
    const sMeta = document.createElement("div");
    sMeta.className = "skeleton-bar skeleton-meta";
    info.append(sName, sMeta);
    const sBtn = document.createElement("div");
    sBtn.className = "skeleton-bar skeleton-btn";
    row.append(glyph, info, sBtn);
    list.append(row);
  }
  section.append(list);
  return section;
}

function makeRow(device) {
  const row = document.createElement("li");
  row.className = "device-row";

  const glyph = document.createElement("div");
  glyph.className = "device-glyph";
  glyph.innerHTML = ICONS[device.platform] || ICONS.device;
  if (device.state === "running") {
    glyph.dataset.running = "true";
    const indicator = document.createElement("span");
    indicator.className = "device-running-indicator";
    indicator.setAttribute("role", "img");
    indicator.setAttribute("aria-label", "Running");
    glyph.append(indicator);
  }

  const info = document.createElement("div");
  info.className = "device-info";

  const titleRow = document.createElement("div");
  titleRow.className = "device-title-row";
  const name = document.createElement("span");
  name.className = "device-name";
  name.textContent = device.name;
  titleRow.append(name);

  const metadata = document.createElement("span");
  metadata.className = "metadata";
  const detail = document.createElement("span");
  detail.textContent = device.detail;
  metadata.append(detail);

  info.append(titleRow, metadata);

  if (state.settingsState.showMetrics && device.state === "running" && !device.physical) {
    const metricsEl = document.createElement("span");
    metricsEl.className = "metadata metrics-line";
    metricsEl.dataset.metricsFor = device.id;
    const text = formatDeviceMetrics(state.deviceMetrics.get(device.id));
    metricsEl.textContent = text || "CPU — · Memory —";
    info.append(metricsEl);
  }

  const actions = document.createElement("div");
  actions.className = "row-actions";

  const deviceBusy = state.busyDevices.get(device.id);
  const rowBusy = Boolean(deviceBusy) || Boolean(state.busy);

  if (device.state === "running" && !device.physical) {
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "stop-btn";
    stopBtn.setAttribute("aria-label", "Stop " + device.name);
    stopBtn.title = "Stop " + device.name;
    stopBtn.innerHTML = deviceBusy === "stop" ? ICONS.spinner : ICONS.stop;
    stopBtn.disabled = rowBusy;
    stopBtn.addEventListener("click", () => stopOne(device));
    actions.append(stopBtn);
  }

  const open = document.createElement("button");
  open.type = "button";
  open.className = "open";
  open.dataset.device = device.id;
  const action = device.state === "stopped" ? "Start" : device.state === "starting" ? "Connect" : "Open";
  open.dataset.variant = device.state === "stopped" ? "secondary" : "primary";
  open.setAttribute("aria-label", action + " " + device.name);
  if (deviceBusy === "open") {
    open.innerHTML = ICONS.spinner;
    const lbl = document.createElement("span");
    lbl.textContent = action === "Start" ? "Starting…" : "Opening…";
    open.append(lbl);
  } else {
    open.textContent = action;
  }
  open.disabled = rowBusy;
  open.addEventListener("click", () => select(device));
  actions.append(open);

  row.append(glyph, info, actions);
  return row;
}

function matchesFilter(device, needle) {
  if (!needle) return true;
  const haystack = [device.name, device.detail, device.state, device.platform, device.physical ? "physical" : ""]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function focusDevice(id) {
  [...els.groups.querySelectorAll("button[data-device]")].find((button) => button.dataset.device === id)?.focus();
}

export function draw() {
  const hasRunning = Boolean(state.listing?.devices?.some((d) => d.state === "running" && !d.physical));
  els.refresh.disabled = !state.connected || Boolean(state.busy);
  els.refresh.dataset.spinning = String(state.busy === "refresh");
  els.stopAll.hidden = !hasRunning;
  els.stopAll.disabled = !state.connected || Boolean(state.busy);
  els.picker.setAttribute("aria-busy", String(Boolean(state.busy) || state.busyDevices.size > 0 || !state.listing));

  if (!state.listing) {
    els.searchWrap.hidden = false;
    els.filterInput.disabled = true;
    els.clearFilter.hidden = true;
    els.searchKbd.hidden = false;
    els.groups.replaceChildren(...PLATFORMS.map(makeSkeletonSection));
    return;
  }

  const totalDevices = state.listing.devices.length;
  els.filterInput.disabled = false;
  els.searchWrap.hidden = totalDevices === 0 && !state.filterQuery;
  els.clearFilter.hidden = !state.filterQuery;
  els.searchKbd.hidden = Boolean(state.filterQuery);

  const needle = state.filterQuery.trim().toLowerCase();
  const focused = document.activeElement?.dataset?.device;

  const sections = PLATFORMS.map((platform) => {
    const section = document.createElement("section");
    section.className = "platform-group";

    const allForPlatform = state.listing.devices.filter((device) => device.platform === platform.id);
    const devices = allForPlatform.filter((device) => matchesFilter(device, needle));
    const runningCount = allForPlatform.filter((device) => device.state === "running").length;

    const header = document.createElement("div");
    header.className = "group-header";
    const title = document.createElement("h2");
    title.className = "group-title";
    title.innerHTML = ICONS[platform.id];
    const titleText = document.createElement("span");
    titleText.textContent = platform.label;
    title.append(titleText);

    const count = document.createElement("span");
    count.className = "group-count";
    if (allForPlatform.length > 0) {
      const baseCount = needle ? `${devices.length} of ${allForPlatform.length}` : String(allForPlatform.length);
      count.textContent = runningCount > 0 ? `${runningCount} running · ${baseCount}` : baseCount;
    }
    header.append(title, count);
    section.append(header);

    if (devices.length) {
      const list = document.createElement("ul");
      list.className = "group-card";
      list.append(...devices.map(makeRow));
      section.append(list);
    } else {
      const card = document.createElement("div");
      card.className = "empty-card";
      card.innerHTML = ICONS[platform.id];
      const empty = document.createElement("p");
      empty.className = "empty";
      if (needle && allForPlatform.length > 0) {
        empty.textContent = `No ${platform.noun} match “${state.filterQuery.trim()}”.`;
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "empty-action";
        reset.textContent = "Clear filter";
        reset.addEventListener("click", () => {
          state.filterQuery = "";
          els.filterInput.value = "";
          draw();
          els.filterInput.focus();
        });
        card.append(empty, reset);
      } else {
        empty.textContent = state.listing.issues?.[platform.id] || platform.empty;
        card.append(empty);
      }
      section.append(card);
    }
    return section;
  });
  els.groups.replaceChildren(...sections);
  if (focused && !state.busy) focusDevice(focused);
}

function computeListingSignature(data) {
  if (!data || !Array.isArray(data.devices)) return "";
  return JSON.stringify({
    devices: data.devices.map((d) => [d.id, d.name, d.platform, d.detail, d.state]),
    issues: data.issues || {}
  });
}

function reconcileServerInstance(nextId, devices) {
  if (!nextId) return [];
  const restarted = Boolean(state.liveServerInstanceId) && state.liveServerInstanceId !== nextId;
  state.liveServerInstanceId = nextId;
  if (!restarted) return [];
  for (const id of [...state.frames.keys()]) {
    destroyFrame(id);
  }
  const visibleIds = getVisibleDeviceIds(state.layout);
  const toReopen = [];
  for (const id of visibleIds) {
    if (!state.openDevices.has(id)) continue;
    const current = devices.find((d) => d.id === id);
    if (current && current.state === "running") toReopen.push(current);
  }
  return toReopen;
}

export function consumePendingRestore() {
  if (!state.pendingRestoreDevices.length || !state.liveServerInstanceId || state.busy) return;
  const targets = state.pendingRestoreDevices.splice(0);
  for (const target of targets) {
    const liveDevice = state.listing?.devices?.find((d) => d.id === target.id);
    if (liveDevice?.state !== "running") continue;
    const loc = findDeviceLocation(state.layout, liveDevice.id);
    if (loc?.item.type === "split") {
      void selectIntoSplitSlot(loc.item.id, loc.slotIndex, liveDevice);
    } else {
      void select(liveDevice, true);
    }
  }
}

export function applyListing(data, { shouldDraw = true, fromToolResult = false } = {}) {
  if (!data || !Array.isArray(data.devices)) return false;
  const isCurrentServer = Boolean(state.liveServerInstanceId) && data.serverInstanceId === state.liveServerInstanceId;
  if (fromToolResult && !isCurrentServer) {
    const event = data.lastAgentOpened;
    if (event && typeof event.seq === "number" && event.seq > state.lastSeenOpenSeq && event.device?.id) {
      state.lastSeenOpenSeq = event.seq;
      if (!state.pendingRestoreDevices.some((d) => d.id === event.device.id)) {
        state.pendingRestoreDevices.push(event.device);
      }
    }
    if (state.liveServerInstanceId) {
      consumePendingRestore();
      return false;
    }
  } else if (!fromToolResult) {
    const devicesToReopen = reconcileServerInstance(data.serverInstanceId, data.devices);
    for (const dev of devicesToReopen) {
      if (!state.pendingRestoreDevices.some((d) => d.id === dev.id)) {
        state.pendingRestoreDevices.push(dev);
      }
    }
  }
  const nextSignature = computeListingSignature(data);
  const changed = !state.listing || nextSignature !== state.listingSignature;
  state.listing = data;
  state.listingSignature = nextSignature;
  state.lastRefreshedAt = Date.now();
  if (changed) state.lastActivityAt = state.lastRefreshedAt;
  const pruned = tabsCtrl.pruneStoppedTabs(data.devices);
  const runningIds = new Set(data.devices.filter((d) => d.state === "running" && !d.physical).map((d) => d.id));
  for (const id of [...state.deviceMetrics.keys()]) {
    if (!runningIds.has(id)) state.deviceMetrics.delete(id);
  }
  const opened = !fromToolResult || isCurrentServer ? tabsCtrl.openFromAgent(data.lastAgentOpened) : false;
  if (shouldDraw && changed && !pruned && !opened) {
    draw();
    tabsCtrl.drawInlinePicker();
  }
  if (state.settingsState.showMetrics && !els.picker.hidden && runningIds.size > 0 && !state.metricsRefreshing) {
    void refreshMetrics();
  }
  return changed;
}

export function stopMetricsPolling() {
  if (state.metricsTimer) {
    clearTimeout(state.metricsTimer);
    state.metricsTimer = 0;
  }
}

function getMetricsPollDelay() {
  if (
    !state.connected ||
    !state.settingsState.showMetrics ||
    document.hidden ||
    state.busy ||
    state.metricsRefreshing ||
    getMetricsTargets().length === 0
  ) {
    return 0;
  }
  if (document.hasFocus()) return METRICS_FOCUSED_MS;
  if (Date.now() - state.lastActivityAt >= UNFOCUSED_IDLE_MS) return 0;
  return METRICS_UNFOCUSED_MS;
}

function scheduleMetricsPolling() {
  stopMetricsPolling();
  const delay = getMetricsPollDelay();
  if (!delay) return;
  state.metricsTimer = setTimeout(() => {
    state.metricsTimer = 0;
    void refreshMetrics();
  }, delay);
}

export function syncMetricsEnabled(enabled) {
  if (!enabled) {
    stopMetricsPolling();
    state.deviceMetrics.clear();
    clearStreamMetrics();
    draw();
    return;
  }
  draw();
  void refreshMetrics();
}

async function refreshMetrics() {
  if (
    !state.connected ||
    !state.settingsState.showMetrics ||
    document.hidden ||
    state.busy ||
    state.metricsRefreshing
  ) {
    return;
  }
  const targets = getMetricsTargets();
  if (targets.length === 0) {
    stopMetricsPolling();
    return;
  }
  stopMetricsPolling();
  state.metricsRefreshing = true;
  try {
    const payload = targets.map(({ id, platform, target, name }) => ({ id, platform, target, name }));
    const data = parse(await call("device_metrics", { devices: payload }));
    if (data?.metrics && typeof data.metrics === "object") {
      if (!els.picker.hidden) {
        const next = new Map();
        for (const dev of targets) {
          const entry = data.metrics[dev.id];
          if (entry && typeof entry.cpu === "number" && typeof entry.memoryMb === "number") {
            next.set(dev.id, entry);
          }
        }
        state.deviceMetrics = next;
        updateMetricsDom();
      } else {
        for (const dev of targets) {
          const entry = data.metrics[dev.id];
          if (entry && typeof entry.cpu === "number" && typeof entry.memoryMb === "number") {
            state.deviceMetrics.set(dev.id, entry);
            postMetricsToFrame(state.frames.get(dev.id), formatDeviceMetrics(entry));
          } else {
            state.deviceMetrics.delete(dev.id);
            postMetricsToFrame(state.frames.get(dev.id), "");
          }
        }
      }
    }
  } catch {
    // Silent background metrics poll: keep last known values.
  } finally {
    state.metricsRefreshing = false;
    scheduleMetricsPolling();
  }
}

export function stopAgentEventsPolling() {
  if (state.agentEventsTimer) {
    clearTimeout(state.agentEventsTimer);
    state.agentEventsTimer = 0;
  }
}

function getAgentEventsPollDelay() {
  if (!state.connected || !state.settingsState.agentControl || document.hidden || state.agentEventsPolling) {
    return 0;
  }
  if (document.hasFocus()) return AGENT_EVENTS_FOCUSED_MS;
  if (Date.now() - state.lastAgentEventAt < AGENT_RECENT_WINDOW_MS) return AGENT_EVENTS_ACTIVE_UNFOCUSED_MS;
  if (Date.now() - state.lastActivityAt >= UNFOCUSED_IDLE_MS) return 0;
  return AGENT_EVENTS_UNFOCUSED_MS;
}

function scheduleAgentEventsPolling() {
  stopAgentEventsPolling();
  const delay = getAgentEventsPollDelay();
  if (!delay) return;
  state.agentEventsTimer = setTimeout(() => {
    state.agentEventsTimer = 0;
    void pollAgentEvents();
  }, delay);
}

export function syncFollowAgentEnabled() {
  scheduleAgentEventsPolling();
}

function formatAgentActionLabel(event) {
  const tool = event?.tool || "";
  const action = event?.action || "";
  const label = typeof event?.label === "string" ? event.label.trim() : "";
  const dir = typeof event?.direction === "string" ? event.direction.trim() : "";

  if (tool === "device_open") return "Opening device…";
  if (tool === "device_open_app") return label ? `Opening ${label}` : "Opening app…";
  if (tool === "device_snapshot") return "Scanning UI…";
  if (tool === "device_screenshot") return "Captured screenshot";
  if (tool === "device_record") return action === "stop" ? "Recording saved" : "Recording started";
  if (tool === "device_wait") {
    if (event.phase === "done") return "UI ready";
    if (action === "text" && label) return `Waiting for "${label}"…`;
    if (action === "absent" && label) return `Waiting for "${label}" to clear…`;
    return "Waiting for UI…";
  }
  if (tool === "device_act") {
    if (action === "press" || action === "click") return label ? `Tap "${label}"` : "Tap";
    if (action === "longpress") return label ? `Long press "${label}"` : "Long press";
    if (action === "fill") return label ? `Type ${label}` : "Typing…";
    if (action === "scroll") {
      const base = dir ? `Scroll ${dir}` : "Scroll";
      return label ? `${base} until "${label}"` : base;
    }
    if (action === "back") return "Navigate back";
    if (action === "home") return "Go home";
    if (action === "fold") return label ? `Fold to ${label}` : "Folding device";
    if (action === "unfold") return label ? `Unfold to ${label}` : "Unfolding device";
  }
  return "Agent active";
}

function markAgentActivity(event) {
  if (!event?.deviceId) return;
  const prev = state.agentActivity.get(event.deviceId);
  if (prev?.timerId) clearTimeout(prev.timerId);

  const text = formatAgentActionLabel(event);
  const ttl =
    event.phase === "done"
      ? AGENT_DONE_TTL_MS
      : event.tool === "device_wait" && event.phase === "start"
        ? AGENT_WAIT_TTL_MS
        : AGENT_ACTIVITY_TTL_MS;

  const timerId = setTimeout(() => {
    const current = state.agentActivity.get(event.deviceId);
    if (current?.timerId === timerId) {
      state.agentActivity.delete(event.deviceId);
      updateViewerVisibility();
      tabsCtrl?.drawTabs();
    }
  }, ttl);

  state.agentActivity.set(event.deviceId, {
    seq: event.seq || Date.now(),
    text,
    tool: event.tool || "",
    action: event.action || "",
    phase: event.phase || "",
    updatedAt: Date.now(),
    timerId
  });
  state.lastAgentEventAt = Date.now();
  state.lastActivityAt = Date.now();
  updateViewerVisibility();
  tabsCtrl?.drawTabs();
  return text;
}

async function handleAgentEvent(event) {
  if (!event || typeof event.deviceId !== "string") return;
  const follow = Boolean(state.settingsState.followAgent);
  const existing =
    state.openDevices.get(event.deviceId) || state.listing?.devices?.find((d) => d.id === event.deviceId);
  const visibleIds = getVisibleDeviceIds(state.layout);
  const isVisible = visibleIds.includes(event.deviceId);
  let switchedOrOpened = false;

  if (isVisible) {
    // Stay in Split View (or single view) and focus the pane receiving the agent action.
    if (follow) {
      tabsCtrl.focusPaneDevice(event.deviceId);
    }
  } else if (follow && !state.busy && !state.busyDevices.has(event.deviceId)) {
    if (existing && state.frames.has(existing.id)) {
      tabsCtrl.activateTab(existing);
      switchedOrOpened = true;
    } else if (existing && existing.state === "running") {
      await select(existing);
      switchedOrOpened = getVisibleDeviceIds(state.layout).includes(existing.id);
    } else if (!existing) {
      await reload({ silent: true });
      const resolved =
        state.openDevices.get(event.deviceId) || state.listing?.devices?.find((d) => d.id === event.deviceId);
      if (resolved && state.frames.has(resolved.id)) {
        tabsCtrl.activateTab(resolved);
        switchedOrOpened = true;
      } else if (resolved && resolved.state === "running") {
        await select(resolved);
        switchedOrOpened = getVisibleDeviceIds(state.layout).includes(resolved.id);
      }
    }
  }

  const statusText = markAgentActivity(event);

  if (getVisibleDeviceIds(state.layout).includes(event.deviceId) && state.frames.has(event.deviceId)) {
    const entry = state.frames.get(event.deviceId);
    const frameEvent = { ...event, statusText };
    if (switchedOrOpened) {
      setTimeout(() => postAgentActionToFrame(entry, frameEvent), 90);
    } else {
      postAgentActionToFrame(entry, frameEvent);
    }
  }
}

async function pollAgentEvents() {
  if (!state.connected || !state.settingsState.agentControl || document.hidden || state.agentEventsPolling) {
    return;
  }
  stopAgentEventsPolling();
  state.agentEventsPolling = true;
  try {
    const isInitialSync = !state.agentEventsSynced;
    const data = parse(await call("get_agent_events", { sinceSeq: state.lastSeenAgentSeq }));
    state.agentEventsSynced = true;
    const latestSeq = typeof data?.latestSeq === "number" ? data.latestSeq : state.lastSeenAgentSeq;
    const list = Array.isArray(data?.events) ? data.events : [];
    state.lastSeenAgentSeq = Math.max(state.lastSeenAgentSeq, latestSeq);
    if (!isInitialSync && list.length > 0) {
      for (const event of list) {
        await handleAgentEvent(event);
      }
    }
  } catch {
    // Silent background poll.
  } finally {
    state.agentEventsPolling = false;
    scheduleAgentEventsPolling();
  }
}

export function stopAutoRefresh() {
  if (state.autoRefreshTimer) {
    clearTimeout(state.autoRefreshTimer);
    state.autoRefreshTimer = 0;
  }
  stopMetricsPolling();
  stopAgentEventsPolling();
}

function getAutoRefreshDelay() {
  if (
    !state.connected ||
    document.hidden ||
    (els.picker.hidden && state.openDevices.size === 0) ||
    state.busy ||
    state.backgroundRefreshing
  ) {
    return 0;
  }
  if (state.listing?.devices?.some((device) => device.state === "starting")) return POLL_STARTING_MS;
  if (document.hasFocus()) return POLL_FOCUSED_MS;
  if (Date.now() - state.lastActivityAt >= UNFOCUSED_IDLE_MS) return 0;
  return POLL_UNFOCUSED_MS;
}

export function scheduleAutoRefresh() {
  stopAutoRefresh();
  const delay = getAutoRefreshDelay();
  if (delay) {
    state.autoRefreshTimer = setTimeout(() => {
      state.autoRefreshTimer = 0;
      void reload({ silent: true });
    }, delay);
  }
  scheduleMetricsPolling();
  scheduleAgentEventsPolling();
}

export function wakeAndRefresh() {
  state.lastActivityAt = Date.now();
  if (!state.connected || document.hidden || (els.picker.hidden && state.openDevices.size === 0) || state.busy) {
    scheduleAutoRefresh();
    return;
  }
  if (Date.now() - state.lastRefreshedAt >= REFOCUS_COOLDOWN_MS) {
    void reload({ silent: true });
  } else {
    scheduleAutoRefresh();
  }
}

export async function reload({ silent = false, restoreFocus = "" } = {}) {
  if (silent) {
    if (
      !state.connected ||
      document.hidden ||
      (els.picker.hidden && state.openDevices.size === 0) ||
      state.busy ||
      state.backgroundRefreshing
    ) {
      return;
    }
    stopAutoRefresh();
    state.backgroundRefreshing = true;
    const version = ++state.listingVersion;
    try {
      const data = parse(await call("list_devices"));
      if (version !== state.listingVersion || state.busy) return;
      applyListing(data);
    } catch {
      // Silent background refresh: keep current list and don't clobber UI errors.
    } finally {
      state.backgroundRefreshing = false;
      scheduleAutoRefresh();
      consumePendingRestore();
    }
    return;
  }

  if (state.busy) return;
  stopAutoRefresh();
  const version = ++state.listingVersion;
  state.lastActivityAt = Date.now();
  state.busy = "refresh";
  showError("");
  draw();
  tabsCtrl.drawTabs();
  try {
    const data = parse(await call("list_devices"));
    if (version === state.listingVersion) applyListing(data, { shouldDraw: false });
  } catch (error) {
    if (version === state.listingVersion) showError(error.message);
  } finally {
    state.busy = "";
    draw();
    tabsCtrl.drawTabs();
    tabsCtrl.drawInlinePicker();
    if (restoreFocus) focusDevice(restoreFocus);
    scheduleAutoRefresh();
    consumePendingRestore();
  }
}

export function showPicker(focusId) {
  showAllDevices(state.layout);
  els.picker.hidden = false;
  state.lastActivityAt = Date.now();
  updateViewerVisibility();
  if (state.listing) {
    draw();
    tabsCtrl.drawTabs();
    if (focusId) focusDevice(focusId);
    void reload({ silent: true });
    void refreshMetrics();
  } else {
    void reload({ restoreFocus: focusId });
  }
}

export async function select(device, fromTab = false) {
  if (state.busy || state.busyDevices.has(device.id)) return;
  if (!fromTab && device.state === "running" && state.openDevices.has(device.id) && state.frames.has(device.id)) {
    tabsCtrl.activateTab(device);
    return;
  }
  stopAutoRefresh();
  state.busyDevices.set(device.id, "open");
  showError("");
  draw();
  tabsCtrl.drawTabs();
  try {
    const data = parse(await call("open_device", { id: device.id }));
    const url = new URL(data.url);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/") {
      throw new Error("The preview didn’t return a local URL.");
    }
    state.listingVersion++;
    const opened = { ...data.device, state: "running" };
    state.openDevices.set(opened.id, opened);
    ensureFrame(opened, url);
    openTab(state.layout, opened.id, { activate: true });
    els.picker.hidden = true;
    updateViewerVisibility();
    syncStreamTheme();
    if (state.settingsState.showMetrics) {
      postMetricsToFrame(state.frames.get(opened.id), formatDeviceMetrics(state.deviceMetrics.get(opened.id)));
    }
  } catch (error) {
    if (fromTab) {
      showAllDevices(state.layout);
      els.picker.hidden = false;
      updateViewerVisibility();
    }
    showError(error.message);
  } finally {
    state.busyDevices.delete(device.id);
    draw();
    tabsCtrl.drawTabs();
    tabsCtrl.drawInlinePicker();
    if (els.picker.hidden) focusActiveFrame();
    else if (!fromTab) focusDevice(device.id);
    scheduleAutoRefresh();
  }
}

export async function selectIntoSplitSlot(splitId, slotIndex, device) {
  if (state.busy || state.busyDevices.has(device.id)) return;
  if (!findSplitById(state.layout, splitId)) return;

  stopAutoRefresh();
  state.busyDevices.set(device.id, "open");
  showError("");
  draw();
  tabsCtrl.drawTabs();
  tabsCtrl.drawInlinePicker();
  try {
    const data = parse(await call("open_device", { id: device.id }));
    const url = new URL(data.url);
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/") {
      throw new Error("The preview didn’t return a local URL.");
    }
    state.listingVersion++;
    const opened = { ...data.device, state: "running" };
    state.openDevices.set(opened.id, opened);
    ensureFrame(opened, url);
    if (findSplitById(state.layout, splitId)) {
      fillSplitSlot(state.layout, splitId, slotIndex, opened.id);
    } else {
      openTab(state.layout, opened.id, { activate: true });
    }
    els.picker.hidden = Boolean(state.layout.activeView);
    updateViewerVisibility();
    syncStreamTheme();
    if (state.settingsState.showMetrics) {
      postMetricsToFrame(state.frames.get(opened.id), formatDeviceMetrics(state.deviceMetrics.get(opened.id)));
    }
  } catch (error) {
    showError(error.message);
  } finally {
    state.busyDevices.delete(device.id);
    draw();
    tabsCtrl.drawTabs();
    tabsCtrl.drawInlinePicker();
    if (els.picker.hidden) focusActiveFrame();
    scheduleAutoRefresh();
  }
}

export async function stopOne(device) {
  if (state.busy || state.busyDevices.has(device.id)) return;
  stopAutoRefresh();
  state.busyDevices.set(device.id, "stop");
  showError("");
  draw();
  tabsCtrl.drawTabs();
  try {
    const data = parse(await call("stop_device", { id: device.id }));
    if (state.openDevices.has(device.id)) {
      const res = removeDevice(state.layout, device.id);
      state.openDevices.delete(device.id);
      destroyFrame(device.id);
      if (res.wasActive) {
        els.picker.hidden = Boolean(state.layout.activeView);
        updateViewerVisibility();
      }
    }
    if (Array.isArray(data?.devices)) {
      state.listingVersion++;
      applyListing(data);
    }
  } catch (error) {
    showError(error.message);
  } finally {
    state.busyDevices.delete(device.id);
    draw();
    tabsCtrl.drawTabs();
    tabsCtrl.drawInlinePicker();
    scheduleAutoRefresh();
  }
}

export async function stopAllRunning() {
  if (state.busy) return;
  const running = (state.listing?.devices || []).filter((d) => d.state === "running" && !d.physical);
  if (!running.length) return;
  stopAutoRefresh();
  state.busy = "stop-all";
  showError("");
  draw();
  tabsCtrl.drawTabs();
  try {
    for (const device of running) {
      const data = parse(await call("stop_device", { id: device.id }));
      if (state.openDevices.has(device.id)) {
        const res = removeDevice(state.layout, device.id);
        state.openDevices.delete(device.id);
        destroyFrame(device.id);
        if (res.wasActive) {
          els.picker.hidden = Boolean(state.layout.activeView);
          updateViewerVisibility();
        }
      }
      if (Array.isArray(data?.devices)) {
        state.listingVersion++;
        applyListing(data);
      }
    }
  } catch (error) {
    showError(error.message);
  } finally {
    state.busy = "";
    draw();
    tabsCtrl.drawTabs();
    tabsCtrl.drawInlinePicker();
    scheduleAutoRefresh();
  }
}

export function getBackFocusDeviceId() {
  return getPrimaryActiveDeviceId(state.layout);
}

tabsCtrl = createTabsController({
  draw,
  showPicker,
  select,
  selectIntoSplitSlot,
  scheduleAutoRefresh,
  stopAutoRefresh
});

export { tabsCtrl };
