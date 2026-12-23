const EDITABLE_SELECTOR = 'input, select, textarea, [contenteditable], [contenteditable="true"]';

export function isEditableElement(el) {
  if (!el || typeof el !== "object") return false;
  if (el.isContentEditable === true) return true;
  if (typeof el.closest === "function" && el.closest(EDITABLE_SELECTOR) != null) return true;
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
}

export function hasOpenOverlay(doc, { foldMenuOpen = false } = {}) {
  if (foldMenuOpen) return true;
  if (!doc || typeof doc.querySelectorAll !== "function") return false;
  for (const el of doc.querySelectorAll("aside.right-3")) {
    if (el.getAttribute?.("aria-hidden") === "false") return true;
  }
  return false;
}

export function createSyntheticPointerDown(win) {
  const PointerEventCtor = win?.PointerEvent ?? globalThis.PointerEvent;
  if (typeof PointerEventCtor === "function") {
    return new PointerEventCtor("pointerdown", {
      bubbles: false,
      cancelable: false,
      button: -1
    });
  }
  const EventCtor = win?.Event ?? globalThis.Event;
  return new EventCtor("pointerdown", { bubbles: false, cancelable: false });
}

/**
 * Re-arms serve-sim's internal keyboard forwarding flag (`w8.current`) without
 * triggering a touch on the simulator screen.
 *
 * serve-sim listens for capture-phase `pointerdown` on `document` and disables
 * keyboard forwarding whenever a pointerdown lands outside `[data-device-chrome]`
 * or its own (hidden) action bar. Because our compact topbar/dock live on
 * `document.body`, clicking any plugin control disables serve-sim keyboard input
 * until a `pointerdown` hits `[data-device-chrome]`.
 *
 * Dispatching a non-bubbling synthetic `pointerdown` directly on
 * `[data-device-chrome]` runs through `document` capture (re-enabling serve-sim's
 * keyboard flag) without descending into child touch overlays or bubbling back
 * to our bubble-phase listeners.
 */
export function rearmServeSimKeyboard(doc, win, { foldMenuOpen = false, focusWindow = true, blurActive = true } = {}) {
  if (!doc || hasOpenOverlay(doc, { foldMenuOpen })) return false;
  if (isEditableElement(doc.activeElement)) return false;

  if (
    blurActive &&
    doc.activeElement &&
    doc.activeElement !== doc.body &&
    typeof doc.activeElement.blur === "function"
  ) {
    doc.activeElement.blur();
  }

  const deviceEl = typeof doc.querySelector === "function" ? doc.querySelector("[data-device-chrome]") : null;
  if (deviceEl && typeof deviceEl.dispatchEvent === "function") {
    deviceEl.dispatchEvent(createSyntheticPointerDown(win));
  }

  if (focusWindow && typeof win?.focus === "function") {
    win.focus();
  }
  return true;
}

export function requestParentFrameFocus(win) {
  if (!win?.parent || win.parent === win) return false;
  try {
    win.parent.postMessage({ type: "ag-focus-frame" }, "*");
    return true;
  } catch {
    return false;
  }
}
