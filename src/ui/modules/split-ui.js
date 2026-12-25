import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import {
  clampSplitRatio,
  DEFAULT_SPLIT_RATIO,
  getActiveSplit,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  STACK_BREAKPOINT_PX
} from "./split-model.mjs";
import { els, PLATFORMS, state } from "./state.js";

function populateMenu(menuEl, items, onClose) {
  menuEl.replaceChildren();
  for (const item of items) {
    if (item.type === "divider") {
      const sep = document.createElement("div");
      sep.className = "menu-divider";
      sep.setAttribute("role", "separator");
      menuEl.append(sep);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "menu-item context-menu-item";
    if (item.danger) btn.classList.add("menu-item-danger");
    btn.setAttribute("role", "menuitem");
    btn.disabled = Boolean(item.disabled);

    if (item.icon) {
      const iconWrap = document.createElement("span");
      iconWrap.className = "context-menu-icon";
      iconWrap.innerHTML = item.icon;
      btn.append(iconWrap);
    }

    const label = document.createElement("span");
    label.className = "menu-item-label";
    label.textContent = item.label;
    btn.append(label);

    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      onClose();
      if (!item.disabled) item.onSelect?.();
    });
    menuEl.append(btn);
  }
}

export function closeSplitMenus() {
  let closed = false;
  if (!els.tabContextMenu.hidden) {
    els.tabContextMenu.hidden = true;
    closed = true;
  }
  if (!els.splitMenu.hidden) {
    els.splitMenu.hidden = true;
    els.splitMenuBtn.setAttribute("aria-expanded", "false");
    closed = true;
  }
  return closed;
}

export function openTabContextMenu(clientX, clientY, items) {
  closeSplitMenus();
  populateMenu(els.tabContextMenu, items, closeSplitMenus);
  els.tabContextMenu.hidden = false;
  els.tabContextMenu.style.left = "0px";
  els.tabContextMenu.style.top = "0px";

  const rect = els.tabContextMenu.getBoundingClientRect();
  const pad = 8;
  const left = Math.max(pad, Math.min(clientX, window.innerWidth - rect.width - pad));
  const top = Math.max(pad, Math.min(clientY, window.innerHeight - rect.height - pad));
  els.tabContextMenu.style.left = `${left}px`;
  els.tabContextMenu.style.top = `${top}px`;

  const firstItem = els.tabContextMenu.querySelector("button:not(:disabled)");
  firstItem?.focus({ preventScroll: true });
}

export function toggleSplitToolbarMenu(items) {
  const wasOpen = !els.splitMenu.hidden;
  closeSplitMenus();
  if (wasOpen) return;
  populateMenu(els.splitMenu, items, closeSplitMenus);
  els.splitMenu.hidden = false;
  els.splitMenuBtn.setAttribute("aria-expanded", "true");
  const firstItem = els.splitMenu.querySelector("button:not(:disabled)");
  firstItem?.focus({ preventScroll: true });
}

export function handleMenuKeydown(event) {
  const menu = !els.tabContextMenu.hidden ? els.tabContextMenu : !els.splitMenu.hidden ? els.splitMenu : null;
  if (!menu) return false;

  if (event.key === "Escape") {
    event.preventDefault();
    const wasToolbar = menu === els.splitMenu;
    closeSplitMenus();
    if (wasToolbar) els.splitMenuBtn.focus();
    return true;
  }

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const buttons = [...menu.querySelectorAll("button:not(:disabled)")];
    if (!buttons.length) return false;
    event.preventDefault();
    const idx = buttons.indexOf(document.activeElement);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next = buttons[(idx + delta + buttons.length) % buttons.length];
    next?.focus({ preventScroll: true });
    return true;
  }

  return false;
}

export function initSplitDivider({ onRatioChange, onResetRatio }) {
  let drag = null;

  const updateFromPointer = (clientX, clientY) => {
    const rect = els.viewer.getBoundingClientRect();
    const span = state.stackedSplit ? rect.height : rect.width;
    if (span <= 0) return;
    const offset = state.stackedSplit ? clientY - rect.top : clientX - rect.left;
    onRatioChange(clampSplitRatio(offset / span));
  };

  els.splitDivider.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || els.splitDivider.hidden) return;
    event.preventDefault();
    drag = { pointerId: event.pointerId };
    els.viewer.dataset.resizing = "true";
    els.splitDivider.dataset.dragging = "true";
    try {
      els.splitDivider.setPointerCapture(event.pointerId);
    } catch {
      // ignore if capture fails
    }
    updateFromPointer(event.clientX, event.clientY);
  });

  els.splitDivider.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    updateFromPointer(event.clientX, event.clientY);
  });

  const endResize = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    delete els.viewer.dataset.resizing;
    delete els.splitDivider.dataset.dragging;
  };
  els.splitDivider.addEventListener("pointerup", endResize);
  els.splitDivider.addEventListener("pointercancel", endResize);

  els.splitDivider.addEventListener("dblclick", (event) => {
    event.preventDefault();
    onResetRatio();
  });

  els.splitDivider.addEventListener("keydown", (event) => {
    const activeSplit = getActiveSplit(state.layout);
    if (!activeSplit) return;
    const step = event.shiftKey ? 0.1 : 0.05;
    if ((!state.stackedSplit && event.key === "ArrowLeft") || (state.stackedSplit && event.key === "ArrowUp")) {
      event.preventDefault();
      onRatioChange(clampSplitRatio(activeSplit.ratio - step));
    } else if (
      (!state.stackedSplit && event.key === "ArrowRight") ||
      (state.stackedSplit && event.key === "ArrowDown")
    ) {
      event.preventDefault();
      onRatioChange(clampSplitRatio(activeSplit.ratio + step));
    } else if (event.key === "Home") {
      event.preventDefault();
      onRatioChange(MIN_SPLIT_RATIO);
    } else if (event.key === "End") {
      event.preventDefault();
      onRatioChange(MAX_SPLIT_RATIO);
    } else if (event.key === "Enter" || event.key === "0") {
      event.preventDefault();
      onResetRatio();
    }
  });
}

export function initViewerResizeObserver({ onStackedChange }) {
  const applyWidth = (width) => {
    const nextStacked = width > 0 && width < STACK_BREAKPOINT_PX;
    if (nextStacked !== state.stackedSplit) {
      state.stackedSplit = nextStacked;
      onStackedChange(nextStacked);
    }
  };

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect?.width ?? els.viewer.clientWidth;
        applyWidth(width);
      }
    });
    observer.observe(els.viewer);
    applyWidth(els.viewer.clientWidth || window.innerWidth);
    return observer;
  }

  addEventListener("resize", () => applyWidth(els.viewer.clientWidth || window.innerWidth));
  applyWidth(els.viewer.clientWidth || window.innerWidth);
  return null;
}

function matchesInlineFilter(device, needle) {
  if (!needle) return true;
  const haystack = [device.name, device.detail, device.state, device.platform, device.physical ? "physical" : ""]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function renderInlineSplitPicker({ onPickOpenTab, onSelectDevice, onCancel, onFocusPane }) {
  const activeSplit = getActiveSplit(state.layout);
  if (!activeSplit) {
    els.splitPicker.replaceChildren();
    return;
  }
  const emptySlot = activeSplit.slots[0] === null ? 0 : activeSplit.slots[1] === null ? 1 : -1;
  if (emptySlot < 0) {
    els.splitPicker.replaceChildren();
    return;
  }

  const partnerId = activeSplit.slots[1 - emptySlot] || "";
  const partnerName = state.openDevices.get(partnerId)?.name || "current device";

  // Keep existing shell and filter input intact so typing is never interrupted by background refreshes.
  let listHost = els.splitPicker.querySelector(".split-picker-body");
  let subtitleEl = els.splitPicker.querySelector(".split-picker-subtitle");
  let filterInput = els.splitPicker.querySelector(".split-picker-input");
  let clearBtn = els.splitPicker.querySelector(".split-picker-clear");

  if (!listHost) {
    els.splitPicker.replaceChildren();

    const inner = document.createElement("div");
    inner.className = "split-picker-inner";
    inner.addEventListener("pointerdown", () => onFocusPane(emptySlot));

    const header = document.createElement("div");
    header.className = "split-picker-header";

    const copy = document.createElement("div");
    copy.className = "split-picker-copy";
    const title = document.createElement("h2");
    title.className = "split-picker-title";
    title.textContent = "Choose a device";
    subtitleEl = document.createElement("p");
    subtitleEl.className = "split-picker-subtitle";
    copy.append(title, subtitleEl);

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "tab-close split-picker-cancel";
    cancelBtn.setAttribute("aria-label", "Cancel split view");
    cancelBtn.title = "Cancel split view";
    cancelBtn.innerHTML = ICONS.close;
    cancelBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      onCancel(activeSplit.id, emptySlot);
    });

    header.append(copy, cancelBtn);

    const search = document.createElement("div");
    search.className = "search split-picker-search";
    search.innerHTML =
      '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7.25" cy="7.25" r="4.5" /><path d="m10.6 10.6 2.9 2.9" /></svg>';
    filterInput = document.createElement("input");
    filterInput.type = "search";
    filterInput.className = "split-picker-input";
    filterInput.placeholder = "Filter devices…";
    filterInput.setAttribute("aria-label", "Filter devices for split view");
    filterInput.autocomplete = "off";
    filterInput.spellcheck = false;
    filterInput.value = state.splitPickerFilter;

    clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "search-clear split-picker-clear";
    clearBtn.setAttribute("aria-label", "Clear split filter");
    clearBtn.innerHTML = ICONS.close;
    clearBtn.hidden = !state.splitPickerFilter;

    filterInput.addEventListener("input", () => {
      state.splitPickerFilter = filterInput.value;
      clearBtn.hidden = !state.splitPickerFilter;
      renderInlineSplitPicker({ onPickOpenTab, onSelectDevice, onCancel, onFocusPane });
    });
    filterInput.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (filterInput.value) {
        state.splitPickerFilter = "";
        filterInput.value = "";
        clearBtn.hidden = true;
        renderInlineSplitPicker({ onPickOpenTab, onSelectDevice, onCancel, onFocusPane });
      } else {
        filterInput.blur();
      }
    });
    clearBtn.addEventListener("click", () => {
      state.splitPickerFilter = "";
      filterInput.value = "";
      clearBtn.hidden = true;
      renderInlineSplitPicker({ onPickOpenTab, onSelectDevice, onCancel, onFocusPane });
      filterInput.focus();
    });

    search.append(filterInput, clearBtn);

    listHost = document.createElement("div");
    listHost.className = "split-picker-body";

    inner.append(header, search, listHost);
    els.splitPicker.append(inner);
  } else {
    const cancelBtn = els.splitPicker.querySelector(".split-picker-cancel");
    if (cancelBtn) {
      cancelBtn.onclick = (event) => {
        event.stopPropagation();
        onCancel(activeSplit.id, emptySlot);
      };
    }
    if (filterInput && filterInput.value !== state.splitPickerFilter) {
      filterInput.value = state.splitPickerFilter;
    }
    if (clearBtn) clearBtn.hidden = !state.splitPickerFilter;
  }

  if (subtitleEl) {
    subtitleEl.textContent = `Split alongside ${partnerName}`;
  }

  const needle = state.splitPickerFilter.trim().toLowerCase();
  const fragment = document.createDocumentFragment();

  // 1. Open tabs section (other open devices ready to pull directly into this split slot)
  const otherOpenTabs = [...state.openDevices.values()].filter(
    (dev) => dev.id !== partnerId && matchesInlineFilter(dev, needle)
  );
  const openIds = new Set(otherOpenTabs.map((d) => d.id));

  if (otherOpenTabs.length > 0) {
    const section = document.createElement("section");
    section.className = "split-picker-section";
    const hdr = document.createElement("div");
    hdr.className = "split-picker-section-title";
    hdr.textContent = "Open tabs";
    section.append(hdr);

    const list = document.createElement("ul");
    list.className = "group-card split-picker-list";
    for (const device of otherOpenTabs) {
      const row = document.createElement("li");
      row.className = "split-picker-row";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "split-picker-item";
      btn.disabled = Boolean(state.busy) || state.busyDevices.has(device.id);
      btn.addEventListener("click", () => onPickOpenTab(activeSplit.id, emptySlot, device));

      const glyph = document.createElement("span");
      glyph.className = "device-glyph";
      glyph.dataset.running = "true";
      glyph.innerHTML = ICONS[device.platform] || ICONS.device;

      const info = document.createElement("span");
      info.className = "split-picker-item-info";
      const name = document.createElement("span");
      name.className = "device-name";
      name.textContent = device.name;
      const meta = document.createElement("span");
      meta.className = "metadata";
      meta.textContent = device.detail || (device.platform === "ios" ? "iOS simulator" : "Android emulator");
      info.append(name, meta);

      const badge = document.createElement("span");
      badge.className = "tab-badge";
      badge.textContent = "Tab";

      btn.append(glyph, info, badge);
      row.append(btn);
      list.append(row);
    }
    section.append(list);
    fragment.append(section);
  }

  // 2. Other available devices (grouped by platform, excluding the paired device and already-listed open tabs)
  const listingDevices = (state.listing?.devices || []).filter(
    (dev) => dev.id !== partnerId && !openIds.has(dev.id) && matchesInlineFilter(dev, needle)
  );

  let renderedAnyDevice = false;
  for (const platform of PLATFORMS) {
    const devices = listingDevices.filter((d) => d.platform === platform.id);
    if (!devices.length) continue;
    renderedAnyDevice = true;

    const section = document.createElement("section");
    section.className = "split-picker-section";
    const hdr = document.createElement("div");
    hdr.className = "split-picker-section-title";
    hdr.innerHTML = ICONS[platform.id];
    const lbl = document.createElement("span");
    lbl.textContent = platform.label;
    hdr.append(lbl);
    section.append(hdr);

    const list = document.createElement("ul");
    list.className = "group-card split-picker-list";
    for (const device of devices) {
      const row = document.createElement("li");
      row.className = "device-row split-picker-device-row";

      const glyph = document.createElement("div");
      glyph.className = "device-glyph";
      glyph.innerHTML = ICONS[device.platform] || ICONS.device;
      if (device.state === "running") {
        glyph.dataset.running = "true";
        const indicator = document.createElement("span");
        indicator.className = "device-running-indicator";
        glyph.append(indicator);
      }

      const info = document.createElement("div");
      info.className = "device-info";
      const name = document.createElement("span");
      name.className = "device-name";
      name.textContent = device.name;
      const meta = document.createElement("span");
      meta.className = "metadata";
      meta.textContent = device.detail;
      info.append(name, meta);

      const deviceBusy = state.busyDevices.get(device.id);
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "open";
      const action = device.state === "stopped" ? "Start" : device.state === "starting" ? "Connect" : "Open";
      actionBtn.dataset.variant = device.state === "stopped" ? "secondary" : "primary";
      actionBtn.disabled = Boolean(state.busy) || Boolean(deviceBusy);
      if (deviceBusy === "open") {
        actionBtn.innerHTML = ICONS.spinner;
        const t = document.createElement("span");
        t.textContent = action === "Start" ? "Starting…" : "Opening…";
        actionBtn.append(t);
      } else {
        actionBtn.textContent = action;
      }
      actionBtn.addEventListener("click", () => onSelectDevice(activeSplit.id, emptySlot, device));

      row.append(glyph, info, actionBtn);
      list.append(row);
    }
    section.append(list);
    fragment.append(section);
  }

  if (!otherOpenTabs.length && !renderedAnyDevice) {
    const empty = document.createElement("div");
    empty.className = "empty-card split-picker-empty";
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = needle
      ? `No other devices match “${state.splitPickerFilter.trim()}”.`
      : "No other simulators or emulators available to pair.";
    empty.append(p);
    fragment.append(empty);
  }

  listHost.replaceChildren(fragment);
}

export function resetSplitRatio(split) {
  if (!split) return DEFAULT_SPLIT_RATIO;
  split.ratio = DEFAULT_SPLIT_RATIO;
  return DEFAULT_SPLIT_RATIO;
}
