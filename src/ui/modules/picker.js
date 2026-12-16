import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import { destroyFrame, ensureFrame, syncStreamTheme, updateViewerVisibility } from "./frames.js";
import { call, parse } from "./mcp-bridge.js";
import { els, PLATFORMS, showError, state } from "./state.js";
import { createTabsController } from "./tabs.js";

const POLL_STARTING_MS = 3_000;
const POLL_FOCUSED_MS = 5_000;
const POLL_UNFOCUSED_MS = 12_000;
const UNFOCUSED_IDLE_MS = 120_000;
const REFOCUS_COOLDOWN_MS = 2_000;

let tabsCtrl;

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
  header.append(title);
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
    els.groups.replaceChildren(...PLATFORMS.map(makeSkeletonSection));
    return;
  }

  const totalDevices = state.listing.devices.length;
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
  if (!nextId) return null;
  const restarted = Boolean(state.liveServerInstanceId) && state.liveServerInstanceId !== nextId;
  state.liveServerInstanceId = nextId;
  if (!restarted) return null;
  for (const id of [...state.frames.keys()]) {
    destroyFrame(id);
  }
  if (state.activeDevice && state.openDevices.has(state.activeDevice)) {
    const current = devices.find((d) => d.id === state.activeDevice);
    if (current && current.state === "running") return current;
  }
  return null;
}

export function consumePendingRestore() {
  if (!state.pendingRestoreDevice || !state.liveServerInstanceId || state.busy) return;
  const target = state.pendingRestoreDevice;
  state.pendingRestoreDevice = null;
  const liveDevice = state.listing?.devices?.find((d) => d.id === target.id);
  if (liveDevice && liveDevice.state === "running") {
    void select(liveDevice, true);
  }
}

export function applyListing(data, { shouldDraw = true, fromToolResult = false } = {}) {
  if (!data || !Array.isArray(data.devices)) return false;
  const isCurrentServer = Boolean(state.liveServerInstanceId) && data.serverInstanceId === state.liveServerInstanceId;
  if (fromToolResult && !isCurrentServer) {
    const event = data.lastAgentOpened;
    if (event && typeof event.seq === "number" && event.seq > state.lastSeenOpenSeq && event.device?.id) {
      state.lastSeenOpenSeq = event.seq;
      state.pendingRestoreDevice = event.device;
    }
    if (state.liveServerInstanceId) {
      consumePendingRestore();
      return false;
    }
  } else if (!fromToolResult) {
    const deviceToReopen = reconcileServerInstance(data.serverInstanceId, data.devices);
    if (deviceToReopen) state.pendingRestoreDevice = deviceToReopen;
  }
  const nextSignature = computeListingSignature(data);
  const changed = !state.listing || nextSignature !== state.listingSignature;
  state.listing = data;
  state.listingSignature = nextSignature;
  state.lastRefreshedAt = Date.now();
  if (changed) state.lastActivityAt = state.lastRefreshedAt;
  const pruned = tabsCtrl.pruneStoppedTabs(data.devices);
  const opened = !fromToolResult || isCurrentServer ? tabsCtrl.openFromAgent(data.lastAgentOpened) : false;
  if (shouldDraw && changed && !pruned && !opened) draw();
  return changed;
}

export function stopAutoRefresh() {
  if (state.autoRefreshTimer) {
    clearTimeout(state.autoRefreshTimer);
    state.autoRefreshTimer = 0;
  }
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
  if (!delay) return;
  state.autoRefreshTimer = setTimeout(() => {
    state.autoRefreshTimer = 0;
    void reload({ silent: true });
  }, delay);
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
    if (restoreFocus) focusDevice(restoreFocus);
    scheduleAutoRefresh();
    consumePendingRestore();
  }
}

export function showPicker(focusId) {
  state.activeDevice = "";
  els.picker.hidden = false;
  state.lastActivityAt = Date.now();
  updateViewerVisibility();
  if (state.listing) {
    draw();
    tabsCtrl.drawTabs();
    if (focusId) focusDevice(focusId);
    void reload({ silent: true });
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
    state.activeDevice = opened.id;
    els.picker.hidden = true;
    updateViewerVisibility();
    syncStreamTheme();
  } catch (error) {
    if (fromTab) {
      state.activeDevice = "";
      els.picker.hidden = false;
      updateViewerVisibility();
    }
    showError(error.message);
  } finally {
    state.busyDevices.delete(device.id);
    draw();
    tabsCtrl.drawTabs(els.picker.hidden || fromTab ? device.id : "");
    if (!els.picker.hidden && !fromTab) focusDevice(device.id);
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
      state.openDevices.delete(device.id);
      destroyFrame(device.id);
      if (state.activeDevice === device.id) {
        state.activeDevice = "";
        els.picker.hidden = false;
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
        state.openDevices.delete(device.id);
        destroyFrame(device.id);
        if (state.activeDevice === device.id) {
          state.activeDevice = "";
          els.picker.hidden = false;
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
    scheduleAutoRefresh();
  }
}

tabsCtrl = createTabsController({
  draw,
  showPicker,
  select,
  scheduleAutoRefresh,
  stopAutoRefresh
});
