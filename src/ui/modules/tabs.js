import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import { destroyFrame, ensureFrame, focusActiveFrame, syncStreamTheme, updateViewerVisibility } from "./frames.js";
import { els, showError, state } from "./state.js";

export function createTabsController({ draw, showPicker, select, scheduleAutoRefresh, stopAutoRefresh }) {
  function activateTab(device) {
    if (state.busy || state.busyDevices.has(device.id)) return;
    if (!state.frames.has(device.id)) {
      void select(device, true);
      return;
    }
    stopAutoRefresh();
    showError("");
    state.activeDevice = device.id;
    els.picker.hidden = true;
    updateViewerVisibility();
    syncStreamTheme();
    draw();
    drawTabs();
    focusActiveFrame();
    scheduleAutoRefresh();
  }

  function drawTabs(focusId = "") {
    els.views.hidden = state.openDevices.size === 0;
    els.back.disabled = Boolean(state.busy);
    els.back.setAttribute("aria-current", String(!state.activeDevice));
    els.openCount.textContent = String(state.openDevices.size);
    els.openCount.hidden = state.openDevices.size === 0;

    function closeTab(device) {
      if (state.busy || state.busyDevices.has(device.id) || !state.openDevices.has(device.id)) return;
      const ids = [...state.openDevices.keys()];
      const index = ids.indexOf(device.id);
      const neighbor = state.openDevices.get(ids[index + 1] ?? ids[index - 1] ?? "");
      const wasActive = state.activeDevice === device.id;
      state.openDevices.delete(device.id);
      destroyFrame(device.id);
      if (wasActive && neighbor) {
        activateTab(neighbor);
      } else if (wasActive) {
        showPicker(device.id);
      } else {
        updateViewerVisibility();
        drawTabs();
        draw();
        if (!state.activeDevice) (els.views.hidden ? els.refresh : els.back).focus();
        else focusActiveFrame();
      }
    }

    // Timestamp until which the next click is the tail of a drag, not a tap.
    let suppressTabClickUntil = 0;

    function moveTab(device, insertPos) {
      const entries = [...state.openDevices.entries()];
      const from = entries.findIndex(([id]) => id === device.id);
      if (from < 0) return;
      const [entry] = entries.splice(from, 1);
      entries.splice(Math.min(insertPos, entries.length), 0, entry);
      if (entries.every(([id], i) => id === [...state.openDevices.keys()][i])) return;
      state.openDevices.clear();
      for (const [id, dev] of entries) state.openDevices.set(id, dev);
      drawTabs(device.id);
    }

    let focus;
    const elements = [...state.openDevices.values()].map((device) => {
      const item = document.createElement("div");
      item.className = "device-tab";

      const tabBusy = Boolean(state.busy) || state.busyDevices.has(device.id);
      const show = document.createElement("button");
      show.type = "button";
      show.className = "tab-name";
      show.title = device.name;
      show.setAttribute("aria-current", String(state.activeDevice === device.id));
      show.disabled = tabBusy;

      const label = document.createElement("span");
      label.className = "tab-name-label";
      label.textContent = device.name;
      show.append(label);

      show.addEventListener("click", () => {
        if (performance.now() < suppressTabClickUntil) return;
        if (state.activeDevice !== device.id) activateTab(device);
      });
      if (focusId === device.id) focus = show;

      const close = document.createElement("button");
      close.type = "button";
      close.className = "tab-close";
      close.setAttribute("aria-label", "Close " + device.name + " tab");
      close.title = "Close " + device.name + " tab";
      close.disabled = tabBusy;
      close.innerHTML = ICONS.close;
      close.addEventListener("click", () => closeTab(device));

      // Chrome-style: middle-click anywhere on the tab closes it. Closing on
      // mousedown keeps this working if the webview suppresses auxclick after
      // autoscroll prevention; closeTab's guard makes the auxclick a no-op then.
      item.addEventListener("mousedown", (event) => {
        if (event.button === 1) {
          event.preventDefault();
          closeTab(device);
        }
      });
      item.addEventListener("auxclick", (event) => {
        if (event.button === 1) closeTab(device);
      });

      // Drag to reorder (Chrome/VS Code style). Pointer capture keeps move/up
      // flowing to this tab; a 5px threshold lets plain clicks activate as before.
      let drag = null;
      const dropAt = (clientX) => {
        const others = [...els.tabs.querySelectorAll(".device-tab:not(.dragging)")];
        const index = others.findIndex((el) => {
          const r = el.getBoundingClientRect();
          return clientX < (r.left + r.right) / 2;
        });
        return { others, insertPos: index < 0 ? others.length : index };
      };
      const paintDrop = (clientX) => {
        for (const el of els.tabs.querySelectorAll(".tab-drop-before, .tab-drop-after")) {
          el.classList.remove("tab-drop-before", "tab-drop-after");
        }
        const { others, insertPos } = dropAt(clientX);
        if (!others.length) return insertPos;
        if (insertPos < others.length) others[insertPos].classList.add("tab-drop-before");
        else others[others.length - 1].classList.add("tab-drop-after");
        return insertPos;
      };
      item.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || state.busy || state.openDevices.size < 2) return;
        if (event.target.closest(".tab-close")) return;
        drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
      });
      item.addEventListener("pointermove", (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!item.classList.contains("dragging")) {
          if (Math.hypot(dx, dy) < 5) return;
          item.classList.add("dragging");
          try {
            item.setPointerCapture(event.pointerId);
          } catch {
            // already released
          }
        }
        item.style.transform = `translateX(${dx}px)`;
        const bar = els.tabs.getBoundingClientRect();
        if (event.clientX < bar.left + 24) els.tabs.scrollLeft -= 12;
        else if (event.clientX > bar.right - 24) els.tabs.scrollLeft += 12;
        paintDrop(event.clientX);
      });
      const endDrag = (event, commit) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const wasDragging = item.classList.contains("dragging");
        const insertPos = wasDragging ? dropAt(event.clientX).insertPos : -1;
        drag = null;
        item.classList.remove("dragging", "tab-drop-before", "tab-drop-after");
        item.style.transform = "";
        for (const el of els.tabs.querySelectorAll(".tab-drop-before, .tab-drop-after")) {
          el.classList.remove("tab-drop-before", "tab-drop-after");
        }
        if (!wasDragging) return;
        suppressTabClickUntil = performance.now() + 50;
        if (commit && !state.busy) moveTab(device, insertPos);
      };
      item.addEventListener("pointerup", (event) => endDrag(event, true));
      item.addEventListener("pointercancel", (event) => endDrag(event, false));

      item.append(show, close);
      return item;
    });
    els.tabs.replaceChildren(...elements);
    focus?.focus();
  }

  function pruneStoppedTabs(devices) {
    if (!state.openDevices.size || !Array.isArray(devices)) return false;
    const byId = new Map(devices.map((d) => [d.id, d]));
    let closed = false;
    let closedActive = false;
    for (const id of [...state.openDevices.keys()]) {
      const current = byId.get(id);
      if (!current || current.state === "stopped") {
        state.openDevices.delete(id);
        destroyFrame(id);
        closed = true;
        if (state.activeDevice === id) closedActive = true;
      }
    }
    if (closedActive) {
      const next = state.openDevices.values().next().value;
      if (next && state.frames.has(next.id)) {
        state.activeDevice = next.id;
        els.picker.hidden = true;
      } else {
        state.activeDevice = "";
        els.picker.hidden = false;
      }
      updateViewerVisibility();
    }
    if (closed) {
      draw();
      drawTabs();
      if (closedActive && state.activeDevice) focusActiveFrame();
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
      if (state.settingsState.followAgent) {
        state.activeDevice = opened.id;
        els.picker.hidden = true;
        updateViewerVisibility();
        syncStreamTheme();
        draw();
        drawTabs();
        focusActiveFrame();
        scheduleAutoRefresh();
      } else {
        draw();
        drawTabs();
      }
      return true;
    } catch {
      return false;
    }
  }

  return { activateTab, drawTabs, pruneStoppedTabs, openFromAgent };
}
