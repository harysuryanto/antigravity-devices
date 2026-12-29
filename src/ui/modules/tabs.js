import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import { destroyFrame, ensureFrame, focusActiveFrame, syncStreamTheme, updateViewerVisibility } from "./frames.js";
import {
  activateSingleTab,
  activateSplitTab,
  closeSingleTab,
  closeSplit,
  closeSplitSlot,
  createSplitByDrop,
  createSplitWithCurrent,
  DEFAULT_SPLIT_RATIO,
  fillSplitSlot,
  findDeviceLocation,
  findSplitById,
  focusVisibleDevice,
  getActiveSplit,
  getSingleTabSplitLabel,
  getTabItemKey,
  getVisibleDeviceIds,
  moveTabItem,
  openTab,
  removeDevice,
  separateSplit,
  setSplitRatio,
  swapSplit
} from "./split-model.mjs";
import { closeSplitMenus, openTabContextMenu, renderInlineSplitPicker, toggleSplitToolbarMenu } from "./split-ui.js";
import { els, showError, state } from "./state.js";

export function createTabsController({
  draw,
  showPicker,
  select,
  selectIntoSplitSlot,
  scheduleAutoRefresh,
  stopAutoRefresh
}) {
  function syncActiveStage({ focusFrame = true, focusInlinePicker = false } = {}) {
    const activeView = state.layout.activeView;
    const hasStage = Boolean(activeView);
    els.picker.hidden = hasStage;
    updateViewerVisibility();
    if (hasStage) {
      syncStreamTheme();
      drawInlinePicker();
    }
    draw();
    drawTabs();
    if (hasStage && focusFrame) {
      focusActiveFrame({ focusInlinePicker });
    } else if (!hasStage) {
      (els.views.hidden ? els.refresh : els.back).focus();
    }
    scheduleAutoRefresh();
  }

  function ensureFramesForView(view) {
    if (!view) return [];
    if (view.type === "single") {
      return state.frames.has(view.id) ? [] : [view.id];
    }
    const split = findSplitById(state.layout, view.id)?.item;
    if (!split) return [];
    return split.slots.filter((id) => Boolean(id) && !state.frames.has(id));
  }

  function activateTab(device) {
    if (state.busy || state.busyDevices.has(device.id)) return;
    const loc = findDeviceLocation(state.layout, device.id);
    if (!loc) return;

    if (loc.item.type === "split") {
      activateSplit(loc.item.id, loc.slotIndex);
      return;
    }
    if (!state.frames.has(device.id)) {
      void select(device, true);
      return;
    }
    closeSplitMenus();
    stopAutoRefresh();
    showError("");
    activateSingleTab(state.layout, device.id);
    syncActiveStage({ focusFrame: true });
  }

  function activateSplit(splitId, focusSlot = 0) {
    if (state.busy) return;
    const found = findSplitById(state.layout, splitId);
    if (!found) return;
    const split = found.item;
    if (split.slots.some((id) => id && state.busyDevices.has(id))) return;

    closeSplitMenus();
    stopAutoRefresh();
    showError("");
    activateSplitTab(state.layout, splitId, focusSlot);
    const missing = ensureFramesForView(state.layout.activeView);
    if (missing.length > 0) {
      for (const id of missing) {
        const dev = state.openDevices.get(id);
        const slotIndex = split.slots.indexOf(id);
        if (dev && slotIndex >= 0) void selectIntoSplitSlot(splitId, slotIndex, dev);
      }
    }
    const isEmptyFocused = split.slots[focusSlot] === null;
    syncActiveStage({ focusFrame: true, focusInlinePicker: isEmptyFocused });
  }

  function focusPaneDevice(deviceId) {
    if (!focusVisibleDevice(state.layout, deviceId)) return false;
    updateViewerVisibility();
    drawTabs();
    return true;
  }

  function focusPaneSlot(slotIndex) {
    const activeSplit = getActiveSplit(state.layout);
    if (!activeSplit) return false;
    const normalized = slotIndex === 1 ? 1 : 0;
    if (state.layout.activeView.focusSlot === normalized) return false;
    state.layout.activeView = { type: "split", id: activeSplit.id, focusSlot: normalized };
    updateViewerVisibility();
    drawTabs();
    return true;
  }

  function drawInlinePicker() {
    renderInlineSplitPicker({
      onPickOpenTab: (splitId, slotIndex, device) => {
        if (state.busy || state.busyDevices.has(device.id)) return;
        closeSplitMenus();
        state.splitPickerFilter = "";
        if (!state.frames.has(device.id)) {
          void selectIntoSplitSlot(splitId, slotIndex, device);
          return;
        }
        if (fillSplitSlot(state.layout, splitId, slotIndex, device.id)) {
          syncActiveStage({ focusFrame: true });
        }
      },
      onSelectDevice: (splitId, slotIndex, device) => {
        state.splitPickerFilter = "";
        void selectIntoSplitSlot(splitId, slotIndex, device);
      },
      onCancel: (splitId, slotIndex) => {
        closeSlot(splitId, slotIndex);
      },
      onFocusPane: (slotIndex) => {
        focusPaneSlot(slotIndex);
      }
    });
  }

  function splitWithCurrent(deviceId) {
    if (state.busy || state.busyDevices.has(deviceId)) return;
    closeSplitMenus();
    const split = createSplitWithCurrent(state.layout, deviceId);
    if (!split) return;
    state.splitPickerFilter = "";
    const missing = ensureFramesForView(state.layout.activeView);
    for (const id of missing) {
      const dev = state.openDevices.get(id);
      const slotIndex = split.slots.indexOf(id);
      if (dev && slotIndex >= 0) void selectIntoSplitSlot(split.id, slotIndex, dev);
    }
    const emptyFocused = split.slots[state.layout.activeView.focusSlot] === null;
    syncActiveStage({ focusFrame: true, focusInlinePicker: emptyFocused });
  }

  function splitByDrop(deviceId, side) {
    if (state.busy || state.busyDevices.has(deviceId)) return;
    closeSplitMenus();
    const split = createSplitByDrop(state.layout, deviceId, side);
    if (!split) return;
    const missing = ensureFramesForView(state.layout.activeView);
    for (const id of missing) {
      const dev = state.openDevices.get(id);
      const slotIndex = split.slots.indexOf(id);
      if (dev && slotIndex >= 0) void selectIntoSplitSlot(split.id, slotIndex, dev);
    }
    syncActiveStage({ focusFrame: true });
  }

  function swapSplitViews(splitId) {
    if (state.busy) return;
    closeSplitMenus();
    if (!swapSplit(state.layout, splitId)) return;
    syncActiveStage({ focusFrame: true });
  }

  function separateSplitViews(splitId) {
    if (state.busy) return;
    closeSplitMenus();
    if (!separateSplit(state.layout, splitId)) return;
    syncActiveStage({ focusFrame: true });
  }

  function updateActiveSplitRatio(ratio) {
    const activeSplit = getActiveSplit(state.layout);
    if (!activeSplit) return;
    setSplitRatio(state.layout, activeSplit.id, ratio);
    els.viewer.style.setProperty("--split-ratio", String(activeSplit.ratio));
    els.splitDivider.setAttribute("aria-valuenow", String(Math.round(activeSplit.ratio * 100)));
  }

  function resetActiveSplitRatio() {
    updateActiveSplitRatio(DEFAULT_SPLIT_RATIO);
  }

  function finalizeCloseResult(result, focusFallbackId = "") {
    for (const id of result.closedDeviceIds) {
      state.openDevices.delete(id);
      destroyFrame(id);
    }
    if (!state.layout.activeView) {
      if (result.wasActive) showPicker(focusFallbackId);
      else {
        updateViewerVisibility();
        drawTabs();
        draw();
        (els.views.hidden ? els.refresh : els.back).focus();
      }
      return;
    }
    const missing = ensureFramesForView(state.layout.activeView);
    if (missing.length > 0 && state.layout.activeView.type === "single") {
      const dev = state.openDevices.get(missing[0]);
      if (dev) {
        void select(dev, true);
        return;
      }
    }
    syncActiveStage({ focusFrame: result.wasActive });
  }

  function closeTab(device) {
    if (state.busy || state.busyDevices.has(device.id) || !state.openDevices.has(device.id)) return;
    closeSplitMenus();
    const loc = findDeviceLocation(state.layout, device.id);
    if (!loc) return;
    const result =
      loc.item.type === "single"
        ? closeSingleTab(state.layout, device.id)
        : closeSplitSlot(state.layout, loc.item.id, loc.slotIndex);
    finalizeCloseResult(result, device.id);
  }

  function closeSlot(splitId, slotIndex) {
    if (state.busy) return;
    const found = findSplitById(state.layout, splitId);
    if (!found) return;
    const targetId = found.item.slots[slotIndex];
    if (targetId && state.busyDevices.has(targetId)) return;
    closeSplitMenus();
    const result = closeSplitSlot(state.layout, splitId, slotIndex);
    finalizeCloseResult(result, targetId || "");
  }

  function closeSplitView(splitId) {
    if (state.busy) return;
    const found = findSplitById(state.layout, splitId);
    if (!found) return;
    if (found.item.slots.some((id) => id && state.busyDevices.has(id))) return;
    closeSplitMenus();
    const result = closeSplit(state.layout, splitId);
    finalizeCloseResult(result, result.closedDeviceIds[0] || "");
  }

  function buildSplitMenuItems(split, clickedSlot = -1) {
    const firstLabel = state.stackedSplit ? "Close Top View" : "Close Left View";
    const secondLabel = state.stackedSplit ? "Close Bottom View" : "Close Right View";
    const bothFilled = Boolean(split.slots[0] && split.slots[1]);

    const items = [
      {
        label: "Swap Views",
        icon: ICONS.swap,
        onSelect: () => swapSplitViews(split.id)
      }
    ];
    if (bothFilled) {
      items.push({
        label: "Separate Views",
        icon: ICONS.separate,
        onSelect: () => separateSplitViews(split.id)
      });
    }
    items.push({ type: "divider" });

    if (clickedSlot === 0 || clickedSlot === 1) {
      items.push({
        label: "Close Tab",
        icon: ICONS.close,
        onSelect: () => closeSlot(split.id, clickedSlot)
      });
    } else {
      items.push(
        {
          label: firstLabel,
          icon: ICONS.close,
          onSelect: () => closeSlot(split.id, 0)
        },
        {
          label: secondLabel,
          icon: ICONS.close,
          onSelect: () => closeSlot(split.id, 1)
        }
      );
    }

    items.push({
      label: "Close Split View",
      icon: ICONS.close,
      onSelect: () => closeSplitView(split.id)
    });
    return items;
  }

  function openSplitToolbarMenu() {
    const activeSplit = getActiveSplit(state.layout);
    if (!activeSplit || state.busy) return;
    toggleSplitToolbarMenu(buildSplitMenuItems(activeSplit, -1));
  }

  // Timestamp until which the next click is the tail of a drag, not a tap.
  let suppressTabClickUntil = 0;

  function drawTabs(focusId = "") {
    const hasItems = state.layout.tabItems.length > 0;
    els.views.hidden = !hasItems;
    els.back.disabled = Boolean(state.busy);
    els.back.setAttribute("aria-current", String(state.layout.activeView === null));
    els.openCount.textContent = String(state.openDevices.size);
    els.openCount.hidden = state.openDevices.size === 0;

    function attachTabDrag(itemEl, tabItem) {
      const itemKey = getTabItemKey(tabItem);
      const canStageSnap = () =>
        tabItem.type === "single" &&
        state.layout.activeView?.type === "single" &&
        state.layout.activeView.id !== tabItem.id &&
        els.picker.hidden;

      let drag = null;

      const dropAt = (clientX) => {
        const others = [...els.tabs.querySelectorAll(".device-tab:not(.dragging)")];
        const index = others.findIndex((el) => {
          const r = el.getBoundingClientRect();
          return clientX < (r.left + r.right) / 2;
        });
        return { others, insertPos: index < 0 ? others.length : index };
      };

      const clearTabDropIndicators = () => {
        for (const el of els.tabs.querySelectorAll(".tab-drop-before, .tab-drop-after")) {
          el.classList.remove("tab-drop-before", "tab-drop-after");
        }
      };

      const paintTabDrop = (clientX) => {
        clearTabDropIndicators();
        const { others, insertPos } = dropAt(clientX);
        if (!others.length) return insertPos;
        if (insertPos < others.length) others[insertPos].classList.add("tab-drop-before");
        else others[others.length - 1].classList.add("tab-drop-after");
        return insertPos;
      };

      const updateStageDrop = (clientX, clientY) => {
        if (!canStageSnap()) {
          els.splitDropOverlay.hidden = true;
          return -1;
        }
        const navRect = els.views.getBoundingClientRect();
        const viewerRect = els.viewer.getBoundingClientRect();
        const overStage = clientY > navRect.bottom + 8 && viewerRect.width > 0 && viewerRect.height > 0;
        if (!overStage) {
          els.splitDropOverlay.hidden = true;
          for (const z of els.splitDropOverlay.querySelectorAll(".split-drop-zone")) {
            delete z.dataset.hover;
          }
          return -1;
        }

        clearTabDropIndicators();
        els.splitDropOverlay.hidden = false;
        const side = state.stackedSplit
          ? clientY < viewerRect.top + viewerRect.height / 2
            ? 0
            : 1
          : clientX < viewerRect.left + viewerRect.width / 2
            ? 0
            : 1;
        for (const z of els.splitDropOverlay.querySelectorAll(".split-drop-zone")) {
          z.dataset.hover = String(Number(z.dataset.side) === side);
        }
        return side;
      };

      const onWindowPointerMove = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!itemEl.classList.contains("dragging")) {
          if (Math.hypot(dx, dy) < 5) return;
          itemEl.classList.add("dragging");
          try {
            itemEl.setPointerCapture(event.pointerId);
          } catch {
            // already released
          }
        }
        const stageSide = updateStageDrop(event.clientX, event.clientY);
        drag.stageSide = stageSide;
        if (stageSide >= 0) {
          itemEl.style.transform = `translate(${dx}px, ${Math.min(Math.max(dy, 0), 28)}px)`;
          return;
        }
        itemEl.style.transform = `translateX(${dx}px)`;
        const bar = els.tabs.getBoundingClientRect();
        if (event.clientX < bar.left + 24) els.tabs.scrollLeft -= 12;
        else if (event.clientX > bar.right - 24) els.tabs.scrollLeft += 12;
        paintTabDrop(event.clientX);
      };

      const endDrag = (event, commit) => {
        if (!drag || (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
        window.removeEventListener("pointermove", onWindowPointerMove);
        window.removeEventListener("pointerup", onWindowPointerUp);
        window.removeEventListener("pointercancel", onWindowPointerCancel);
        window.removeEventListener("blur", onWindowBlur);
        const wasDragging = itemEl.classList.contains("dragging");
        const stageSide = wasDragging ? drag.stageSide : -1;
        const insertPos = wasDragging && stageSide < 0 && event ? dropAt(event.clientX).insertPos : -1;
        drag = null;
        itemEl.classList.remove("dragging", "tab-drop-before", "tab-drop-after");
        itemEl.style.transform = "";
        delete els.viewer.dataset.resizing;
        els.splitDropOverlay.hidden = true;
        for (const z of els.splitDropOverlay.querySelectorAll(".split-drop-zone")) {
          delete z.dataset.hover;
        }
        clearTabDropIndicators();
        if (!wasDragging) return;
        suppressTabClickUntil = performance.now() + 50;
        if (!commit || state.busy) return;
        if (stageSide >= 0 && tabItem.type === "single") {
          splitByDrop(tabItem.id, stageSide);
        } else if (insertPos >= 0 && moveTabItem(state.layout, itemKey, insertPos)) {
          drawTabs(tabItem.type === "single" ? tabItem.id : "");
        }
      };

      const onWindowPointerUp = (event) => endDrag(event, true);
      const onWindowPointerCancel = (event) => endDrag(event, false);
      const onWindowBlur = () => endDrag(null, false);

      itemEl.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || state.busy) return;
        if (event.target.closest(".tab-close")) return;
        if (state.layout.tabItems.length < 2 && !canStageSnap()) return;
        // Disable iframe pointer-events immediately on pointerdown so even a single-frame fast drag into #viewer is never swallowed.
        els.viewer.dataset.resizing = "true";
        drag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          stageSide: -1
        };
        window.addEventListener("pointermove", onWindowPointerMove);
        window.addEventListener("pointerup", onWindowPointerUp);
        window.addEventListener("pointercancel", onWindowPointerCancel);
        window.addEventListener("blur", onWindowBlur);
      });
    }

    let focusEl;
    const elements = state.layout.tabItems
      .map((tabItem) => {
        if (tabItem.type === "single") {
          const device = state.openDevices.get(tabItem.id);
          if (!device) return null;
          const item = document.createElement("div");
          item.className = "device-tab";
          item.dataset.tabKey = device.id;
          item.dataset.tabType = "single";

          const isCurrent = state.layout.activeView?.type === "single" && state.layout.activeView.id === device.id;
          const isAgentActive = state.agentActivity.has(device.id);
          const tabBusy = Boolean(state.busy) || state.busyDevices.has(device.id);
          if (isAgentActive) item.dataset.agentActive = "true";

          const show = document.createElement("button");
          show.type = "button";
          show.className = "tab-name";
          show.title = device.name;
          show.setAttribute("aria-current", String(isCurrent));
          show.disabled = tabBusy;

          if (isAgentActive) {
            show.insertAdjacentHTML("beforeend", ICONS.agentCursor);
          }

          const label = document.createElement("span");
          label.className = "tab-name-label";
          label.textContent = device.name;
          show.append(label);

          show.addEventListener("click", () => {
            if (performance.now() < suppressTabClickUntil) return;
            if (!isCurrent) activateTab(device);
          });
          if (focusId === device.id) focusEl = show;

          const close = document.createElement("button");
          close.type = "button";
          close.className = "tab-close";
          close.setAttribute("aria-label", "Close " + device.name + " tab");
          close.title = "Close " + device.name + " tab";
          close.disabled = tabBusy;
          close.innerHTML = ICONS.close;
          close.addEventListener("click", () => closeTab(device));

          item.addEventListener("mousedown", (event) => {
            if (event.button === 1) {
              event.preventDefault();
              closeTab(device);
            }
          });
          item.addEventListener("auxclick", (event) => {
            if (event.button === 1) closeTab(device);
          });
          item.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            if (tabBusy) return;
            openTabContextMenu(event.clientX, event.clientY, [
              {
                label: getSingleTabSplitLabel(state.layout),
                icon: ICONS.split,
                onSelect: () => splitWithCurrent(device.id)
              },
              { type: "divider" },
              {
                label: "Close Tab",
                icon: ICONS.close,
                onSelect: () => closeTab(device)
              }
            ]);
          });

          attachTabDrag(item, tabItem);
          item.append(show, close);
          return item;
        }

        // Joined Chrome-style split tab
        const split = tabItem;
        const item = document.createElement("div");
        item.className = "device-tab device-tab-split";
        item.dataset.tabKey = split.id;
        item.dataset.tabType = "split";

        const isSplitActive = state.layout.activeView?.type === "split" && state.layout.activeView.id === split.id;
        const focusedSlot = isSplitActive ? state.layout.activeView.focusSlot : -1;
        item.dataset.active = String(isSplitActive);

        for (let slotIndex = 0; slotIndex < 2; slotIndex++) {
          if (slotIndex === 1) {
            const sep = document.createElement("span");
            sep.className = "split-tab-sep";
            sep.setAttribute("aria-hidden", "true");
            item.append(sep);
          }

          const slotDeviceId = split.slots[slotIndex];
          const device = slotDeviceId ? state.openDevices.get(slotDeviceId) : null;
          const isSlotAgentActive = Boolean(slotDeviceId && state.agentActivity.has(slotDeviceId));
          const slotBusy = Boolean(state.busy) || (slotDeviceId ? state.busyDevices.has(slotDeviceId) : false);
          const isSlotFocused = isSplitActive && focusedSlot === slotIndex;

          const half = document.createElement("div");
          half.className = "split-tab-half";
          half.dataset.slot = String(slotIndex);
          half.dataset.focused = String(isSlotFocused);
          if (isSlotAgentActive) half.dataset.agentActive = "true";
          if (!device) half.dataset.placeholder = "true";

          const show = document.createElement("button");
          show.type = "button";
          show.className = "tab-name split-tab-name";
          const displayName = device ? device.name : "Choose device";
          show.title = displayName;
          show.setAttribute("aria-current", String(isSlotFocused));
          show.disabled = slotBusy;

          if (isSlotAgentActive) {
            show.insertAdjacentHTML("beforeend", ICONS.agentCursor);
          }

          const label = document.createElement("span");
          label.className = "tab-name-label";
          label.textContent = displayName;
          show.append(label);

          show.addEventListener("click", () => {
            if (performance.now() < suppressTabClickUntil) return;
            activateSplit(split.id, slotIndex);
          });
          if (slotDeviceId && focusId === slotDeviceId) focusEl = show;

          const close = document.createElement("button");
          close.type = "button";
          close.className = "tab-close";
          close.setAttribute("aria-label", "Close " + displayName + " view");
          close.title = "Close " + displayName + " view";
          close.disabled = slotBusy;
          close.innerHTML = ICONS.close;
          close.addEventListener("click", (event) => {
            event.stopPropagation();
            closeSlot(split.id, slotIndex);
          });

          half.addEventListener("mousedown", (event) => {
            if (event.button === 1) {
              event.preventDefault();
              closeSlot(split.id, slotIndex);
            }
          });
          half.addEventListener("auxclick", (event) => {
            if (event.button === 1) closeSlot(split.id, slotIndex);
          });
          half.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            if (slotBusy) return;
            openTabContextMenu(event.clientX, event.clientY, buildSplitMenuItems(split, slotIndex));
          });

          half.append(show, close);
          item.append(half);
        }

        attachTabDrag(item, split);
        return item;
      })
      .filter(Boolean);

    els.tabs.replaceChildren(...elements);
    focusEl?.focus();
  }

  function pruneStoppedTabs(devices) {
    if (!state.openDevices.size || !Array.isArray(devices)) return false;
    const byId = new Map(devices.map((d) => [d.id, d]));
    let closed = false;
    let closedActive = false;

    for (const id of [...state.openDevices.keys()]) {
      const current = byId.get(id);
      if (!current || current.state === "stopped") {
        const res = removeDevice(state.layout, id);
        state.openDevices.delete(id);
        destroyFrame(id);
        closed = true;
        if (res.wasActive) closedActive = true;
      }
    }

    if (closed) {
      if (closedActive) {
        const visibleIds = getVisibleDeviceIds(state.layout);
        const hasVisibleStage =
          Boolean(state.layout.activeView) && (visibleIds.length > 0 || Boolean(getActiveSplit(state.layout)));
        els.picker.hidden = hasVisibleStage;
        updateViewerVisibility();
        drawInlinePicker();
      } else {
        drawInlinePicker();
      }
      draw();
      drawTabs();
      if (closedActive && state.layout.activeView) focusActiveFrame();
    }
    return closed;
  }

  function openFromAgent(event) {
    if (!event || typeof event.seq !== "number" || event.seq <= state.lastSeenOpenSeq) return false;
    state.lastSeenOpenSeq = event.seq;
    if (!event.device?.id || !event.url) return false;
    try {
      const url = new URL(event.url);
      if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/") return false;
      const opened = { ...event.device, state: "running" };
      state.openDevices.set(opened.id, opened);
      ensureFrame(opened, url);

      const visibleIds = getVisibleDeviceIds(state.layout);
      if (visibleIds.includes(opened.id)) {
        // Already visible in the active view (single or split) — stay in Split View and focus its pane!
        if (state.settingsState.followAgent) {
          focusPaneDevice(opened.id);
          focusActiveFrame();
        }
        draw();
        drawTabs();
        return true;
      }

      openTab(state.layout, opened.id, { activate: Boolean(state.settingsState.followAgent) });
      if (state.settingsState.followAgent) {
        syncActiveStage({ focusFrame: true });
      } else {
        drawInlinePicker();
        draw();
        drawTabs();
      }
      return true;
    } catch {
      return false;
    }
  }

  return {
    activateTab,
    activateSplit,
    drawTabs,
    drawInlinePicker,
    focusPaneDevice,
    focusPaneSlot,
    openSplitToolbarMenu,
    updateActiveSplitRatio,
    resetActiveSplitRatio,
    pruneStoppedTabs,
    openFromAgent,
    syncActiveStage
  };
}
