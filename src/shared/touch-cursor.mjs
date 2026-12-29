export const TOUCH_CURSOR_CSS = `
:root {
  --ag-agent: #7c3aed;
  --ag-agent-solid: #7c3aed;
  --ag-pill-bg: rgba(124, 58, 237, 0.96);
  --ag-pill-border: rgba(255, 255, 255, 0.26);
  --ag-pill-fg: rgba(255, 255, 255, 0.84);
  --ag-pill-shimmer: #ffffff;
  --ag-pill-shadow: 0 4px 14px rgba(109, 40, 217, 0.34), 0 2px 6px rgba(0, 0, 0, 0.22);
  --ag-dots-fg: #7c3aed;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --ag-agent: #a78bfa;
    --ag-agent-solid: #7c3aed;
    --ag-pill-bg: rgba(124, 58, 237, 0.95);
    --ag-pill-border: rgba(255, 255, 255, 0.24);
    --ag-pill-fg: rgba(255, 255, 255, 0.8);
    --ag-pill-shimmer: #ffffff;
    --ag-pill-shadow: 0 4px 16px rgba(109, 40, 217, 0.45), 0 2px 8px rgba(0, 0, 0, 0.36);
    --ag-dots-fg: #a78bfa;
  }
}
:root[data-theme="dark"] {
  --ag-agent: #a78bfa;
  --ag-agent-solid: #7c3aed;
  --ag-pill-bg: rgba(124, 58, 237, 0.95);
  --ag-pill-border: rgba(255, 255, 255, 0.24);
  --ag-pill-fg: rgba(255, 255, 255, 0.8);
  --ag-pill-shimmer: #ffffff;
  --ag-pill-shadow: 0 4px 16px rgba(109, 40, 217, 0.45), 0 2px 8px rgba(0, 0, 0, 0.36);
  --ag-dots-fg: #a78bfa;
}
.ag-touch-cursor {
  position: fixed;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ag-agent, #a78bfa) 22%, transparent);
  border: 2px solid color-mix(in srgb, var(--ag-agent, #a78bfa) 78%, transparent);
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.65),
    0 0 14px color-mix(in srgb, var(--ag-agent, #a78bfa) 42%, transparent);
  pointer-events: none;
  z-index: 99998;
  transform: translate(-50%, -50%) scale(1);
  opacity: 0;
  animation: ag-touch-tap 650ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-touch-cursor::after {
  content: "";
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--ag-agent, #a78bfa) 70%, transparent);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.55);
  opacity: 0;
  animation: ag-touch-ripple 650ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.ag-touch-cursor[data-kind="longpress"] {
  animation: ag-touch-longpress 950ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-touch-cursor[data-kind="longpress"]::after {
  animation: ag-touch-ripple 950ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.ag-agent-cursor {
  position: fixed;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 100000;
  opacity: 0;
  transition:
    left 260ms cubic-bezier(0.22, 1, 0.36, 1),
    top 260ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease;
}
.ag-agent-cursor[data-visible="true"] {
  opacity: 1;
}
.ag-agent-cursor-arrow {
  display: block;
  width: 20px;
  height: 20px;
  transform: translate(-2px, -1px) scale(1);
  transform-origin: 2px 1px;
  transition:
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 150ms ease;
  filter: drop-shadow(0 1.5px 4px rgba(0, 0, 0, 0.36));
}
.ag-agent-cursor[data-press="true"] .ag-agent-cursor-arrow {
  transform: translate(-2px, -1px) scale(0.86);
}
.ag-agent-cursor[data-mode="working"] .ag-agent-cursor-arrow {
  opacity: 0;
  transform: translate(-2px, -1px) scale(0.75);
}
.ag-agent-cursor-dots {
  position: absolute;
  left: 0;
  top: 0;
  width: 16px;
  height: 16px;
  display: grid;
  grid-template-columns: repeat(2, 6px);
  grid-template-rows: repeat(2, 6px);
  gap: 4px;
  opacity: 0;
  transform: scale(0.78);
  transition:
    opacity 150ms ease,
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.32));
}
.ag-agent-cursor[data-mode="working"] .ag-agent-cursor-dots {
  opacity: 1;
  transform: scale(1);
}
.ag-agent-cursor-dots span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ag-dots-fg, #a78bfa);
  opacity: 0.28;
  animation: ag-dots-wave 1.1s ease-in-out infinite;
}
.ag-agent-cursor-dots span:nth-child(1) {
  animation-delay: 0s;
}
.ag-agent-cursor-dots span:nth-child(2) {
  animation-delay: 0.275s;
}
.ag-agent-cursor-dots span:nth-child(4) {
  animation-delay: 0.55s;
}
.ag-agent-cursor-dots span:nth-child(3) {
  animation-delay: 0.825s;
}
.ag-agent-cursor-pill {
  position: absolute;
  left: 22px;
  top: -4px;
  display: inline-flex;
  align-items: center;
  max-width: 210px;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--ag-pill-bg, rgba(124, 58, 237, 0.95));
  color: var(--ag-pill-fg, rgba(255, 255, 255, 0.84));
  border: 1px solid var(--ag-pill-border, rgba(255, 255, 255, 0.24));
  box-shadow: var(--ag-pill-shadow, 0 4px 16px rgba(109, 40, 217, 0.42));
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font-family:
    var(--ag-font, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.3;
  white-space: nowrap;
  opacity: 0;
  transform: translateY(1px) scale(0.95);
  transition:
    opacity 180ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ag-agent-cursor-pill[data-active="true"] {
  opacity: 1;
  transform: translateY(0) scale(1);
}
.ag-agent-cursor[data-align-x="left"] .ag-agent-cursor-pill {
  left: auto;
  right: 8px;
}
.ag-agent-cursor[data-align-y="top"] .ag-agent-cursor-pill {
  top: -26px;
}
.ag-agent-cursor-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-agent-cursor-pill[data-working="true"] .ag-agent-cursor-label {
  background: linear-gradient(
    90deg,
    var(--ag-pill-fg, #9ca0aa) 0%,
    var(--ag-pill-fg, #9ca0aa) 32%,
    var(--ag-pill-shimmer, #ffffff) 50%,
    var(--ag-pill-fg, #9ca0aa) 68%,
    var(--ag-pill-fg, #9ca0aa) 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: ag-pill-shimmer 1.8s linear infinite;
}
.ag-agent-trail {
  position: fixed;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ag-agent, #a78bfa);
  box-shadow: 0 0 8px color-mix(in srgb, var(--ag-agent, #a78bfa) 65%, transparent);
  pointer-events: none;
  z-index: 99997;
  transform: translate(-50%, -50%) scale(1);
  animation: ag-trail-fade 380ms ease-out forwards;
}
.ag-agent-rect {
  position: fixed;
  border-radius: 6px;
  border: 2px solid var(--ag-agent, #a78bfa);
  background: color-mix(in srgb, var(--ag-agent, #a78bfa) 14%, transparent);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.55),
    0 0 16px color-mix(in srgb, var(--ag-agent, #a78bfa) 35%, transparent);
  pointer-events: none;
  z-index: 99996;
  animation: ag-rect-flash 760ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-swipe {
  position: fixed;
  pointer-events: none;
  z-index: 99997;
  overflow: visible;
  animation: ag-swipe-fade 740ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-swipe-line {
  fill: none;
  stroke: var(--ag-agent, #a78bfa);
  stroke-width: 4;
  stroke-linecap: round;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--ag-agent, #a78bfa) 75%, transparent));
  stroke-dasharray: 240;
  stroke-dashoffset: 240;
  animation: ag-swipe-draw 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-swipe-halo {
  fill: none;
  stroke: rgba(255, 255, 255, 0.85);
  stroke-width: 7;
  stroke-linecap: round;
  opacity: 0.55;
  stroke-dasharray: 240;
  stroke-dashoffset: 240;
  animation: ag-swipe-draw 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-swipe-head {
  fill: var(--ag-agent, #a78bfa);
  stroke: #ffffff;
  stroke-width: 1.5;
  opacity: 0;
  animation: ag-swipe-head 740ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-scan {
  position: fixed;
  pointer-events: none;
  z-index: 99995;
  overflow: hidden;
  border-radius: 10px;
}
.ag-agent-scan-beam {
  position: absolute;
  left: 0;
  right: 0;
  top: -20%;
  height: 24%;
  background: linear-gradient(
    to bottom,
    transparent 0%,
    color-mix(in srgb, var(--ag-agent, #a78bfa) 24%, transparent) 78%,
    var(--ag-agent, #a78bfa) 100%
  );
  box-shadow: 0 2px 14px color-mix(in srgb, var(--ag-agent, #a78bfa) 65%, transparent);
  animation: ag-scan-sweep 680ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
}
.ag-agent-flash {
  position: fixed;
  pointer-events: none;
  z-index: 99996;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.48);
  box-shadow: inset 0 0 0 3px var(--ag-agent, #a78bfa);
  animation: ag-shutter-flash 340ms ease-out forwards;
}
.ag-agent-edge-cue {
  position: fixed;
  pointer-events: none;
  z-index: 99996;
  border-radius: 999px;
  background: var(--ag-agent, #a78bfa);
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.8),
    0 0 16px color-mix(in srgb, var(--ag-agent, #a78bfa) 75%, transparent);
}
.ag-agent-edge-cue[data-cue="back"] {
  width: 6px;
  height: 54px;
  transform: translate(0, -50%);
  animation: ag-cue-back 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-edge-cue[data-cue="home"] {
  width: 72px;
  height: 5px;
  transform: translate(-50%, 0);
  animation: ag-cue-home 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-agent-edge-cue[data-cue="fold"] {
  width: 3px;
  transform: translate(-50%, 0);
  animation: ag-cue-fold 640ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes ag-dots-wave {
  0%,
  100% {
    opacity: 0.25;
  }
  30% {
    opacity: 1;
  }
  65% {
    opacity: 0.35;
  }
}
@keyframes ag-pill-shimmer {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -100% 0;
  }
}
@keyframes ag-touch-tap {
  0% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.18);
  }
  16% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.72);
  }
  58% {
    opacity: 0.96;
    transform: translate(-50%, -50%) scale(0.84);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.18);
  }
}
@keyframes ag-touch-longpress {
  0% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.18);
  }
  12% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.72);
  }
  74% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.72);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.22);
  }
}
@keyframes ag-touch-ripple {
  0% {
    opacity: 0;
    transform: scale(0.85);
  }
  18% {
    opacity: 0.95;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(1.95);
  }
}
@keyframes ag-trail-fade {
  0% {
    opacity: 0.65;
    transform: translate(-50%, -50%) scale(0.95);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.25);
  }
}
@keyframes ag-rect-flash {
  0% {
    opacity: 0;
    transform: scale(0.96);
  }
  18% {
    opacity: 1;
    transform: scale(1);
  }
  72% {
    opacity: 0.85;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(1.01);
  }
}
@keyframes ag-swipe-draw {
  0% {
    stroke-dashoffset: 240;
  }
  100% {
    stroke-dashoffset: 0;
  }
}
@keyframes ag-swipe-head {
  0%,
  30% {
    opacity: 0;
  }
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
@keyframes ag-swipe-fade {
  0% {
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  76% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
  }
}
@keyframes ag-scan-sweep {
  0% {
    top: -24%;
    opacity: 0.2;
  }
  15% {
    opacity: 0.95;
  }
  85% {
    opacity: 0.9;
  }
  100% {
    top: 102%;
    opacity: 0;
  }
}
@keyframes ag-shutter-flash {
  0% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
  }
}
@keyframes ag-cue-back {
  0% {
    opacity: 0;
    transform: translate(0, -50%) scaleY(0.7);
  }
  20% {
    opacity: 1;
    transform: translate(12px, -50%) scaleY(1);
  }
  100% {
    opacity: 0;
    transform: translate(34px, -50%) scaleY(0.85);
  }
}
@keyframes ag-cue-home {
  0% {
    opacity: 0;
    transform: translate(-50%, 6px) scaleX(0.8);
  }
  22% {
    opacity: 1;
    transform: translate(-50%, -6px) scaleX(1.08);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -22px) scaleX(0.9);
  }
}
@keyframes ag-cue-fold {
  0% {
    opacity: 0;
    transform: translate(-50%, 0) scaleX(0.5);
  }
  25% {
    opacity: 1;
    transform: translate(-50%, 0) scaleX(2.4);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, 0) scaleX(0.5);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ag-agent-cursor {
    transition: opacity 150ms ease;
  }
  .ag-touch-cursor,
  .ag-touch-cursor[data-kind="longpress"],
  .ag-agent-rect,
  .ag-agent-swipe,
  .ag-agent-flash,
  .ag-agent-edge-cue {
    animation: ag-touch-fade 360ms ease-out forwards;
  }
  .ag-touch-cursor::after,
  .ag-agent-trail,
  .ag-agent-scan {
    animation: none;
    display: none;
  }
  .ag-agent-cursor-dots span,
  .ag-agent-cursor-pill[data-working="true"] .ag-agent-cursor-label {
    animation: none;
    background: none;
    color: var(--ag-pill-fg, #9ca0aa);
    opacity: 0.9;
  }
  @keyframes ag-touch-fade {
    0% {
      opacity: 0.92;
    }
    100% {
      opacity: 0;
    }
  }
}
`.trim();

export function createAgentOverlayController() {
  let cursorEl = null;
  let pillEl = null;
  let labelEl = null;
  let lastPos = null;
  let lastNorm = null;
  let lastCanvas = null;
  let pressTimer = 0;
  let pillTimer = 0;
  let resizeBound = false;

  function ensureCursor() {
    if (cursorEl?.isConnected) return cursorEl;
    const el = document.createElement("div");
    el.className = "ag-agent-cursor";
    el.setAttribute("aria-hidden", "true");
    el.dataset.alignX = "right";
    el.dataset.alignY = "bottom";
    el.dataset.mode = "pointer";
    el.innerHTML =
      '<svg class="ag-agent-cursor-arrow" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M2 1.5L22 11.2L12.8 13.4L9.8 22.5L2 1.5Z" fill="var(--ag-agent-solid, #7c3aed)" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>' +
      "</svg>" +
      '<div class="ag-agent-cursor-dots" aria-hidden="true">' +
      "<span></span><span></span><span></span><span></span>" +
      "</div>" +
      '<div class="ag-agent-cursor-pill" data-active="false" data-working="false">' +
      '<span class="ag-agent-cursor-label"></span>' +
      "</div>";
    document.body.append(el);
    cursorEl = el;
    pillEl = el.querySelector(".ag-agent-cursor-pill");
    labelEl = el.querySelector(".ag-agent-cursor-label");
    if (!resizeBound && typeof window !== "undefined") {
      resizeBound = true;
      window.addEventListener("resize", () => {
        if (!cursorEl?.isConnected || !lastCanvas?.isConnected || !lastNorm) return;
        const rect = lastCanvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = rect.left + lastNorm.nx * rect.width;
        const y = rect.top + lastNorm.ny * rect.height;
        cursorEl.style.transition = "none";
        cursorEl.style.left = `${x}px`;
        cursorEl.style.top = `${y}px`;
        lastPos = { x, y };
        void cursorEl.offsetWidth;
        cursorEl.style.transition = "";
      });
    }
    return el;
  }

  function updateCursorPill(text, { working = false, showDots = false, ttlMs = 3200 } = {}) {
    const el = ensureCursor();
    if (!pillEl || !labelEl) return;
    if (pillTimer) {
      clearTimeout(pillTimer);
      pillTimer = 0;
    }
    const clean = typeof text === "string" ? text.trim() : "";
    if (!clean) {
      el.dataset.mode = "pointer";
      pillEl.dataset.active = "false";
      pillEl.dataset.working = "false";
      return;
    }
    el.dataset.mode = showDots ? "working" : "pointer";
    labelEl.textContent = clean;
    pillEl.dataset.working = String(Boolean(working));
    pillEl.dataset.active = "true";
    pillTimer = setTimeout(() => {
      pillTimer = 0;
      if (cursorEl) cursorEl.dataset.mode = "pointer";
      if (pillEl) {
        pillEl.dataset.active = "false";
        pillEl.dataset.working = "false";
      }
    }, ttlMs);
  }

  function spawnTrail(x0, y0, x1, y1) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist < 18) return;
    const steps = [0.25, 0.5, 0.75];
    steps.forEach((t, index) => {
      const dot = document.createElement("div");
      dot.className = "ag-agent-trail";
      dot.setAttribute("aria-hidden", "true");
      dot.style.left = `${x0 + (x1 - x0) * t}px`;
      dot.style.top = `${y0 + (y1 - y0) * t}px`;
      dot.style.animationDelay = `${index * 35}ms`;
      const cleanup = () => dot.remove();
      dot.addEventListener("animationend", cleanup, { once: true });
      setTimeout(cleanup, 520);
      document.body.append(dot);
    });
  }

  function moveCursor(canvas, canvasRect, nx, ny, { press = false } = {}) {
    const el = ensureCursor();
    const clampedNx = Math.max(0.02, Math.min(0.98, nx));
    const clampedNy = Math.max(0.02, Math.min(0.98, ny));
    const x = canvasRect.left + clampedNx * canvasRect.width;
    const y = canvasRect.top + clampedNy * canvasRect.height;
    const wasVisible = el.dataset.visible === "true";
    if (wasVisible && lastPos) {
      spawnTrail(lastPos.x, lastPos.y, x, y);
    } else {
      el.style.transition = "none";
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      void el.offsetWidth;
      el.style.transition = "";
    }
    el.dataset.alignX = clampedNx > 0.54 ? "left" : "right";
    el.dataset.alignY = clampedNy > 0.86 ? "top" : "bottom";
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.dataset.visible = "true";
    lastCanvas = canvas;
    lastNorm = { nx: clampedNx, ny: clampedNy };
    lastPos = { x, y };
    if (press) {
      if (pressTimer) clearTimeout(pressTimer);
      el.dataset.press = "true";
      pressTimer = setTimeout(() => {
        pressTimer = 0;
        if (cursorEl) cursorEl.dataset.press = "false";
      }, 220);
    }
  }

  function ensureCursorPositioned(canvas, canvasRect, fallbackNx = 0.5, fallbackNy = 0.5) {
    if (lastNorm) {
      moveCursor(canvas, canvasRect, lastNorm.nx, lastNorm.ny, { press: false });
    } else {
      moveCursor(canvas, canvasRect, fallbackNx, fallbackNy, { press: false });
    }
  }

  function showRipple(x, y, kind = "tap") {
    const dot = document.createElement("div");
    dot.className = "ag-touch-cursor";
    if (kind === "longpress") dot.dataset.kind = "longpress";
    dot.setAttribute("aria-hidden", "true");
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    const cleanup = () => dot.remove();
    dot.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, kind === "longpress" ? 1050 : 700);
    document.body.append(dot);
  }

  function showRectHighlight(canvasRect, rect) {
    if (!rect || typeof rect.nx !== "number" || typeof rect.ny !== "number") return;
    if (typeof rect.nw !== "number" || typeof rect.nh !== "number" || rect.nw <= 0 || rect.nh <= 0) return;
    const box = document.createElement("div");
    box.className = "ag-agent-rect";
    box.setAttribute("aria-hidden", "true");
    box.style.left = `${canvasRect.left + rect.nx * canvasRect.width}px`;
    box.style.top = `${canvasRect.top + rect.ny * canvasRect.height}px`;
    box.style.width = `${Math.max(12, rect.nw * canvasRect.width)}px`;
    box.style.height = `${Math.max(12, rect.nh * canvasRect.height)}px`;
    const cleanup = () => box.remove();
    box.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 820);
    document.body.append(box);
  }

  function showSwipe(canvas, canvasRect, direction = "down") {
    let sx = 0.5;
    let sy = 0.72;
    let ex = 0.5;
    let ey = 0.28;
    if (direction === "up" || direction === "top") {
      sy = 0.28;
      ey = 0.72;
    } else if (direction === "left") {
      sx = 0.24;
      sy = 0.5;
      ex = 0.76;
      ey = 0.5;
    } else if (direction === "right") {
      sx = 0.76;
      sy = 0.5;
      ex = 0.24;
      ey = 0.5;
    }

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ag-agent-swipe");
    svg.setAttribute("aria-hidden", "true");
    svg.style.left = `${canvasRect.left}px`;
    svg.style.top = `${canvasRect.top}px`;
    svg.style.width = `${canvasRect.width}px`;
    svg.style.height = `${canvasRect.height}px`;
    svg.setAttribute("viewBox", `0 0 ${canvasRect.width} ${canvasRect.height}`);

    const lx1 = sx * canvasRect.width;
    const ly1 = sy * canvasRect.height;
    const lx2 = ex * canvasRect.width;
    const ly2 = ey * canvasRect.height;
    const angle = Math.atan2(ly2 - ly1, lx2 - lx1);
    const headLen = 11;
    const p1x = lx2 - headLen * Math.cos(angle - Math.PI / 6);
    const p1y = ly2 - headLen * Math.sin(angle - Math.PI / 6);
    const p2x = lx2 - headLen * Math.cos(angle + Math.PI / 6);
    const p2y = ly2 - headLen * Math.sin(angle + Math.PI / 6);

    const halo = document.createElementNS("http://www.w3.org/2000/svg", "line");
    halo.setAttribute("class", "ag-agent-swipe-halo");
    halo.setAttribute("x1", String(lx1));
    halo.setAttribute("y1", String(ly1));
    halo.setAttribute("x2", String(lx2));
    halo.setAttribute("y2", String(ly2));

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "ag-agent-swipe-line");
    line.setAttribute("x1", String(lx1));
    line.setAttribute("y1", String(ly1));
    line.setAttribute("x2", String(lx2));
    line.setAttribute("y2", String(ly2));

    const head = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    head.setAttribute("class", "ag-agent-swipe-head");
    head.setAttribute("points", `${lx2},${ly2} ${p1x},${p1y} ${p2x},${p2y}`);

    svg.append(halo, line, head);
    const cleanup = () => svg.remove();
    svg.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 800);
    document.body.append(svg);

    moveCursor(canvas, canvasRect, sx, sy, { press: false });
    setTimeout(() => moveCursor(canvas, canvasRect, ex, ey, { press: false }), 60);
  }

  function showScanSweep(canvasRect) {
    const wrap = document.createElement("div");
    wrap.className = "ag-agent-scan";
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.left = `${canvasRect.left}px`;
    wrap.style.top = `${canvasRect.top}px`;
    wrap.style.width = `${canvasRect.width}px`;
    wrap.style.height = `${canvasRect.height}px`;
    const beam = document.createElement("div");
    beam.className = "ag-agent-scan-beam";
    wrap.append(beam);
    const cleanup = () => wrap.remove();
    beam.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 760);
    document.body.append(wrap);
  }

  function showShutterFlash(canvasRect) {
    const flash = document.createElement("div");
    flash.className = "ag-agent-flash";
    flash.setAttribute("aria-hidden", "true");
    flash.style.left = `${canvasRect.left}px`;
    flash.style.top = `${canvasRect.top}px`;
    flash.style.width = `${canvasRect.width}px`;
    flash.style.height = `${canvasRect.height}px`;
    const cleanup = () => flash.remove();
    flash.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 400);
    document.body.append(flash);
  }

  function showEdgeCue(canvasRect, cue) {
    const el = document.createElement("div");
    el.className = "ag-agent-edge-cue";
    el.dataset.cue = cue;
    el.setAttribute("aria-hidden", "true");
    if (cue === "back") {
      el.style.left = `${canvasRect.left + 4}px`;
      el.style.top = `${canvasRect.top + canvasRect.height * 0.5}px`;
    } else if (cue === "home") {
      el.style.left = `${canvasRect.left + canvasRect.width * 0.5}px`;
      el.style.top = `${canvasRect.bottom - 10}px`;
    } else {
      el.style.left = `${canvasRect.left + canvasRect.width * 0.5}px`;
      el.style.top = `${canvasRect.top + canvasRect.height * 0.08}px`;
      el.style.height = `${canvasRect.height * 0.84}px`;
    }
    const cleanup = () => el.remove();
    el.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 700);
    document.body.append(el);
  }

  function show(canvas, payload) {
    if (!canvas || !payload || typeof payload !== "object") return false;
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return false;

    const tool = payload.tool || "";
    const action = payload.action || "";
    const kind = payload.kind || "";
    const phase = payload.phase || "";
    const statusText = typeof payload.statusText === "string" ? payload.statusText : "";
    const isWorking =
      phase === "start" || tool === "device_wait" || tool === "device_open" || tool === "device_open_app";
    const showDots =
      phase === "start" ||
      (tool === "device_wait" && phase !== "done") ||
      tool === "device_open" ||
      tool === "device_open_app";
    const pillTtl = phase === "done" ? 1200 : tool === "device_wait" && phase === "start" ? 15000 : 3200;

    const pt = payload.point;
    const hasPoint =
      pt &&
      typeof pt.nx === "number" &&
      typeof pt.ny === "number" &&
      Number.isFinite(pt.nx) &&
      Number.isFinite(pt.ny) &&
      pt.nx >= 0 &&
      pt.nx <= 1 &&
      pt.ny >= 0 &&
      pt.ny <= 1;

    if (tool === "device_snapshot" || kind === "snapshot") {
      ensureCursorPositioned(canvas, canvasRect, 0.5, 0.5);
      if (phase !== "done") showScanSweep(canvasRect);
      if (statusText)
        updateCursorPill(statusText, { working: phase !== "done", showDots: phase !== "done", ttlMs: pillTtl });
      return true;
    }
    if (tool === "device_screenshot" || kind === "screenshot") {
      ensureCursorPositioned(canvas, canvasRect, 0.5, 0.5);
      showShutterFlash(canvasRect);
      if (statusText) updateCursorPill(statusText, { working: false, showDots: false, ttlMs: pillTtl });
      return true;
    }
    if (action === "scroll" || kind === "scroll") {
      showSwipe(canvas, canvasRect, payload.direction || "down");
      if (statusText) updateCursorPill(statusText, { working: false, showDots: false, ttlMs: pillTtl });
      return true;
    }
    if (action === "back" || kind === "back") {
      moveCursor(canvas, canvasRect, 0.12, 0.5, { press: false });
      showEdgeCue(canvasRect, "back");
      if (statusText) updateCursorPill(statusText, { working: false, showDots: false, ttlMs: pillTtl });
      return true;
    }
    if (action === "home" || kind === "home") {
      moveCursor(canvas, canvasRect, 0.5, 0.9, { press: false });
      showEdgeCue(canvasRect, "home");
      if (statusText) updateCursorPill(statusText, { working: false, showDots: false, ttlMs: pillTtl });
      return true;
    }
    if (action === "fold" || action === "unfold" || kind === "fold" || kind === "unfold") {
      ensureCursorPositioned(canvas, canvasRect, 0.5, 0.5);
      showEdgeCue(canvasRect, "fold");
      if (statusText) updateCursorPill(statusText, { working: false, showDots: false, ttlMs: pillTtl });
      return true;
    }

    let rendered = false;
    if (payload.rect) {
      showRectHighlight(canvasRect, payload.rect);
      rendered = true;
    }
    if (hasPoint) {
      const x = canvasRect.left + pt.nx * canvasRect.width;
      const y = canvasRect.top + pt.ny * canvasRect.height;
      moveCursor(canvas, canvasRect, pt.nx, pt.ny, { press: true });
      showRipple(x, y, kind === "longpress" ? "longpress" : "tap");
      if (statusText) {
        updateCursorPill(statusText, {
          working: action === "fill" || kind === "fill",
          showDots: false,
          ttlMs: pillTtl
        });
      }
      rendered = true;
    } else if (statusText) {
      ensureCursorPositioned(canvas, canvasRect, 0.5, 0.5);
      updateCursorPill(statusText, { working: isWorking, showDots, ttlMs: pillTtl });
      rendered = true;
    }
    return rendered;
  }

  return { show };
}

let defaultOverlayController = null;

export function showAgentAction(canvas, payload) {
  if (typeof document === "undefined") return false;
  if (!defaultOverlayController) defaultOverlayController = createAgentOverlayController();
  return defaultOverlayController.show(canvas, payload);
}

export function showTouchCursor(canvas, nx, ny, kind = "tap") {
  return showAgentAction(canvas, { point: { nx, ny }, kind });
}

export function buildTouchCursorInjection(canvasSelector) {
  const selectorJson = JSON.stringify(canvasSelector);
  const script = `(() => {
  const overlay = (${createAgentOverlayController.toString()})();
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type !== "ag-agent-action" && data.type !== "ag-tap") return;
    const canvas = document.querySelector(${selectorJson}) || document.querySelector("canvas");
    if (!canvas) return;
    if (data.type === "ag-tap") {
      overlay.show(canvas, { point: { nx: data.nx, ny: data.ny }, kind: data.kind });
    } else {
      overlay.show(canvas, data);
    }
  });
})();`;
  return `\n<style id="ag-touch-cursor-style">\n${TOUCH_CURSOR_CSS}\n</style>\n<script id="ag-touch-cursor-script">\n${script}\n</script>\n`;
}
