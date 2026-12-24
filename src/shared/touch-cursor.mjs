export const TOUCH_CURSOR_CSS = `
.ag-touch-cursor {
  position: fixed;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(32, 32, 36, 0.42);
  border: 2.5px solid rgba(255, 255, 255, 0.96);
  box-shadow:
    0 0 0 2px rgba(0, 0, 0, 0.38),
    0 4px 14px rgba(0, 0, 0, 0.32);
  pointer-events: none;
  z-index: 99999;
  transform: translate(-50%, -50%) scale(1);
  opacity: 0;
  animation: ag-touch-tap 600ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-touch-cursor::after {
  content: "";
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2.5px solid rgba(255, 255, 255, 0.92);
  box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.38);
  opacity: 0;
  animation: ag-touch-ripple 600ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.ag-touch-cursor[data-kind="longpress"] {
  animation: ag-touch-longpress 900ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-touch-cursor[data-kind="longpress"]::after {
  animation: ag-touch-ripple 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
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
    opacity: 0.98;
    transform: translate(-50%, -50%) scale(0.8);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.15);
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
    transform: translate(-50%, -50%) scale(1.18);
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
    transform: scale(1.9);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ag-touch-cursor,
  .ag-touch-cursor[data-kind="longpress"] {
    animation: ag-touch-fade 360ms ease-out forwards;
  }
  .ag-touch-cursor::after {
    animation: none;
    display: none;
  }
  @keyframes ag-touch-fade {
    0% {
      opacity: 0.95;
      transform: translate(-50%, -50%) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(1);
    }
  }
}
`.trim();

export function showTouchCursor(canvas, nx, ny, kind = "tap") {
  if (!canvas || typeof nx !== "number" || typeof ny !== "number") return false;
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || nx < 0 || nx > 1 || ny < 0 || ny > 1) return false;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  const dot = document.createElement("div");
  dot.className = "ag-touch-cursor";
  if (kind === "longpress") dot.dataset.kind = "longpress";
  dot.setAttribute("aria-hidden", "true");
  dot.style.left = `${rect.left + nx * rect.width}px`;
  dot.style.top = `${rect.top + ny * rect.height}px`;
  const cleanup = () => dot.remove();
  dot.addEventListener("animationend", cleanup, { once: true });
  setTimeout(cleanup, kind === "longpress" ? 1000 : 650);
  document.body.append(dot);
  return true;
}

export function buildTouchCursorInjection(canvasSelector) {
  const selectorJson = JSON.stringify(canvasSelector);
  const script = `(() => {
  const show = ${showTouchCursor.toString()};
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "ag-tap") return;
    const canvas = document.querySelector(${selectorJson}) || document.querySelector("canvas");
    if (canvas) show(canvas, data.nx, data.ny, data.kind);
  });
})();`;
  return `\n<style id="ag-touch-cursor-style">\n${TOUCH_CURSOR_CSS}\n</style>\n<script id="ag-touch-cursor-script">\n${script}\n</script>\n`;
}
