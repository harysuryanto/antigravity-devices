import { IOS_STAGE_ICONS } from "../../../shared/icons.mjs";
import { showAgentAction, showTouchCursor, TOUCH_CURSOR_CSS } from "../../../shared/touch-cursor.mjs";
import { hasOpenOverlay, rearmServeSimKeyboard, requestParentFrameFocus } from "./keyboard-focus.mjs";
import { createTouchGuard } from "./touch-guard.mjs";

const isDuoHint = new URLSearchParams(window.location.search).get("duo") === "1";
if (isDuoHint) {
  document.documentElement.dataset.agDuoLoading = "true";
  document.documentElement.style.setProperty("--ag-device-ar", "0.703470");
}

const OrigWebSocket = window.WebSocket;
const origWsSend = OrigWebSocket.prototype.send;
const rawWsSend = (ws, data) => origWsSend.call(ws, data);
const touchGuard = createTouchGuard();
let activeHidWs = null;
let duoHingeDegrees = null;
let duo3dActive = false;
let duoFoldBusy = false;
let duoFoldAckTimer = null;
let onDuoStateChange = null;
let onParentFocus = null;
const utf8Decoder = new TextDecoder();

const handleHidBinary = (bytes) => {
  if (!bytes || bytes.length < 2) return;
  const opcode = bytes[0];
  if (opcode === 131) {
    duo3dActive = true;
    return;
  }
  if (opcode === 130) {
    try {
      const cfg = JSON.parse(utf8Decoder.decode(bytes.subarray(1)));
      if (typeof cfg?.orientation === "string") setCurrentOrientation(cfg.orientation);
      if (typeof cfg?.hingeDegrees === "number" && Number.isFinite(cfg.hingeDegrees)) {
        duoConfirmed = true;
        duoHingeDegrees = cfg.hingeDegrees;
        onDuoStateChange?.();
      }
    } catch {
      // Ignore malformed config frames.
    }
    return;
  }
  if (opcode === 14 && duoFoldBusy) {
    duoFoldBusy = false;
    if (duoFoldAckTimer) {
      clearTimeout(duoFoldAckTimer);
      duoFoldAckTimer = null;
    }
    onDuoStateChange?.();
  }
};

let duoConfirmed = false;
const isDuoSession = (session) => {
  const duo = session?.duo;
  if (!duo || typeof duo !== "object") return false;
  return (
    (typeof duo.hinge_degrees === "number" && Number.isFinite(duo.hinge_degrees)) ||
    typeof duo.primary_panel === "string" ||
    typeof duo.followed_cover === "boolean" ||
    duo.has_capture_frame === true ||
    duo.renderer === "ready" ||
    duo.renderer === "starting"
  );
};
const seedDuoIfNeeded = (ws, attempt = 0) => {
  if (duoConfirmed || ws.readyState !== WebSocket.OPEN) return;
  fetch("/api/diagnostics", { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (duoConfirmed || ws.readyState !== WebSocket.OPEN) return;
      const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
      const session = sessions.find(isDuoSession) || (isDuoHint ? sessions[0] || null : null);
      if (!session) {
        if (isDuoHint && attempt < 25) {
          setTimeout(() => seedDuoIfNeeded(ws, attempt + 1), 500);
        }
        return;
      }
      if (typeof session.duo?.hinge_degrees === "number" && Number.isFinite(session.duo.hinge_degrees)) {
        duoConfirmed = true;
        duoHingeDegrees = session.duo.hinge_degrees;
        onDuoStateChange?.();
        return;
      }
      const panel = session.duo?.primary_panel || session.duo?.active_panel || session.duo?.panel;
      if (panel === "cover" || panel === "inner") {
        duoHingeDegrees = panel === "cover" ? 0 : 180;
        onDuoStateChange?.();
      }
      if (isDuoHint && attempt < 25) {
        setTimeout(() => seedDuoIfNeeded(ws, attempt + 1), 1000);
      }
    })
    .catch(() => {
      if (isDuoHint && attempt < 25 && ws.readyState === WebSocket.OPEN) {
        setTimeout(() => seedDuoIfNeeded(ws, attempt + 1), 1000);
      }
    });
};

window.WebSocket = function PatchedWebSocket(url, protocols) {
  const ws = protocols !== undefined ? new OrigWebSocket(url, protocols) : new OrigWebSocket(url);
  if (typeof url === "string" && (url.includes("/hid") || url.includes("/ws"))) {
    activeHidWs = ws;
    ws.send = function guardedSend(data) {
      touchGuard.onOutgoing(ws, data, rawWsSend);
      return origWsSend.call(ws, data);
    };
    ws.addEventListener("close", () => touchGuard.onSocketClosed(ws));
    ws.addEventListener("error", () => touchGuard.onSocketClosed(ws));
    ws.addEventListener("open", () => seedDuoIfNeeded(ws));
    ws.addEventListener("message", (event) => {
      const raw = event.data;
      if (raw instanceof ArrayBuffer) {
        handleHidBinary(new Uint8Array(raw));
      } else if (typeof Blob !== "undefined" && raw instanceof Blob) {
        raw
          .arrayBuffer()
          .then((buf) => handleHidBinary(new Uint8Array(buf)))
          .catch(() => {});
      }
    });
  }
  return ws;
};
window.WebSocket.prototype = OrigWebSocket.prototype;
Object.assign(window.WebSocket, OrigWebSocket);

const ORIENTATIONS = new Set(["portrait", "portrait_upside_down", "landscape_left", "landscape_right"]);
const isLandscapeOrientation = (orientation) => orientation === "landscape_left" || orientation === "landscape_right";
let currentOrientation = "portrait";

function updateRotateButton() {
  const btn = document.getElementById("ag-ios-rotate");
  if (!btn) return;
  const landscape = isLandscapeOrientation(currentOrientation);
  const label = landscape ? "Rotate to portrait" : "Rotate to landscape";
  btn.dataset.orientation = landscape ? "landscape" : "portrait";
  btn.setAttribute("aria-label", label);
  btn.setAttribute("data-tip", label);
}

let rotateAnimTimer = null;
let rotateLockUntil = 0;

function triggerDeviceRotateAnimation(toLandscape) {
  rotateLockUntil = Math.max(rotateLockUntil, Date.now() + 450);
  const chrome = document.querySelector("#root [data-device-chrome]");
  if (!chrome) return;
  if (rotateAnimTimer) clearTimeout(rotateAnimTimer);
  chrome.removeAttribute("data-ag-rotate-anim");
  void chrome.offsetWidth;
  chrome.setAttribute("data-ag-rotate-anim", toLandscape ? "to-landscape" : "to-portrait");
  rotateAnimTimer = setTimeout(() => {
    rotateAnimTimer = null;
    chrome.removeAttribute("data-ag-rotate-anim");
  }, 280);
}

function setCurrentOrientation(orientation) {
  if (!ORIENTATIONS.has(orientation) || orientation === currentOrientation) return;
  currentOrientation = orientation;
  updateRotateButton();
}

const params = new URLSearchParams(window.location.search);
const initialTheme = params.get("theme");
if (initialTheme === "light" || initialTheme === "dark") {
  document.documentElement.dataset.theme = initialTheme;
  document.documentElement.style.colorScheme = initialTheme;
}

let currentMetricsText = "";

window.addEventListener(
  "pointerdown",
  () => {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: "ag-focus-frame", rearm: false }, "*");
      } catch {
        // Ignore cross-frame messaging errors.
      }
    }
  },
  true
);

window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "ag-metrics") {
    currentMetricsText = typeof data.text === "string" ? data.text.trim() : "";
    if (typeof syncState === "function") syncState();
    return;
  }
  if (data.type === "ag-agent-action" || data.type === "ag-tap") {
    if (!document.getElementById("ag-touch-cursor-style")) {
      const style = document.createElement("style");
      style.id = "ag-touch-cursor-style";
      style.textContent = TOUCH_CURSOR_CSS;
      document.head.append(style);
    }
    const target =
      document.querySelector("#root [data-device-chrome] canvas") ||
      document.querySelector("#root [data-device-chrome]") ||
      document.querySelector("canvas");
    if (target) {
      if (data.type === "ag-tap") showTouchCursor(target, data.nx, data.ny, data.kind);
      else showAgentAction(target, data);
    }
    return;
  }
  if (data.type === "ag-focus") {
    onParentFocus?.();
    return;
  }
  if (data.type !== "ag-theme") return;
  if (data.theme === "light" || data.theme === "dark") {
    document.documentElement.dataset.theme = data.theme;
    document.documentElement.style.colorScheme = data.theme;
  }
  const vars = data.variables;
  if (vars && typeof vars === "object") {
    for (const [key, value] of Object.entries(vars)) {
      if (typeof key === "string" && key.startsWith("--") && typeof value === "string") {
        document.documentElement.style.setProperty(key, value);
      }
    }
  }
});

let frameCount = 0;
let lastFpsAt = performance.now();
let currentFps = null;
let hasVideoFrames = false;
let streamWidth = 0;
let streamHeight = 0;

const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function patchedDrawImage(...args) {
  if (typeof VideoFrame === "function" && args[0] instanceof VideoFrame) {
    frameCount++;
    hasVideoFrames = true;
    streamWidth = args[0].displayWidth || 0;
    streamHeight = args[0].displayHeight || 0;
  }
  return origDrawImage.apply(this, args);
};

function mountShell() {
  if (document.getElementById("ag-ios-topbar")) return;

  const topbar = document.createElement("header");
  topbar.id = "ag-ios-topbar";
  topbar.innerHTML = `
      <div class="ag-ios-meta">
        <span id="ag-ios-meta-text" class="ag-ios-meta-text">connecting…</span>
      </div>
      <div class="ag-ios-top-actions">
        <button id="ag-ios-devtools-btn" type="button" class="ag-ios-btn" aria-expanded="false" title="WebKit Inspector">
          ${IOS_STAGE_ICONS.devtools}
          <span class="ag-ios-inspector-label">Inspector</span>
        </button>
        <button id="ag-ios-tools-btn" type="button" class="ag-ios-btn" aria-expanded="false">
          ${IOS_STAGE_ICONS.tools}
          <span>iOS tools</span>
          ${IOS_STAGE_ICONS.chevron}
        </button>
      </div>
    `;

  const dock = document.createElement("footer");
  dock.id = "ag-ios-dock";
  dock.innerHTML = `
      <button id="ag-ios-reload" type="button" class="ag-ios-btn" aria-label="Reload React Native" data-tip="Reload React Native" hidden>
        ${IOS_STAGE_ICONS.reload}
        <span class="ag-ios-dock-label">Reload</span>
      </button>
      <button id="ag-ios-flutter-reload" type="button" class="ag-ios-btn" aria-label="Hot reload Flutter" data-tip="Hot reload Flutter" hidden>
        ${IOS_STAGE_ICONS.flutterReload}
        <span class="ag-ios-dock-label">Hot Reload</span>
      </button>
      <button id="ag-ios-home" type="button" class="ag-ios-btn" aria-label="Home (Cmd+Shift+H)" data-tip="Home (Cmd+Shift+H)">
        ${IOS_STAGE_ICONS.home}
        <span class="ag-ios-dock-label">Home</span>
      </button>
      <button id="ag-ios-rotate" type="button" class="ag-ios-btn" data-orientation="portrait" aria-label="Rotate to landscape" data-tip="Rotate to landscape">
        ${IOS_STAGE_ICONS.rotate}
        <span class="ag-ios-dock-label">Rotate</span>
      </button>
      <span id="ag-ios-fold-control" class="ag-ios-fold-control" hidden>
        <button id="ag-ios-fold" type="button" class="ag-ios-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="Hinge angle" data-tip="Hinge angle">
          <span class="ag-ios-fold-icon">${IOS_STAGE_ICONS.fold}</span>
          <span class="ag-ios-dock-label">Fold</span>
        </button>
        <div id="ag-ios-fold-popover" class="ag-ios-fold-popover" role="dialog" aria-label="Hinge angle" hidden>
          <div class="ag-ios-fold-head">
            <span class="ag-ios-fold-title">Hinge angle</span>
            <span id="ag-ios-fold-value" class="ag-ios-fold-value">180°</span>
          </div>
          <div class="ag-ios-fold-presets" role="group" aria-label="Fold presets">
            <button type="button" class="ag-ios-fold-preset" data-pose="closed" data-angle="0" aria-pressed="false">
              <span>Closed</span>
              <span class="ag-ios-fold-preset-deg">0°</span>
            </button>
            <button type="button" class="ag-ios-fold-preset" data-pose="book" data-angle="130" aria-pressed="false">
              <span>Book</span>
              <span class="ag-ios-fold-preset-deg">130°</span>
            </button>
            <button type="button" class="ag-ios-fold-preset" data-pose="open" data-angle="180" aria-pressed="true">
              <span>Open</span>
              <span class="ag-ios-fold-preset-deg">180°</span>
            </button>
          </div>
          <input id="ag-ios-fold-slider" class="ag-ios-fold-slider" type="range" min="0" max="180" step="1" value="180" aria-label="Hinge angle in degrees" />
        </div>
      </span>
      <button id="ag-ios-screenshot" type="button" class="ag-ios-btn" aria-label="Save screenshot" data-tip="Save screenshot">
        ${IOS_STAGE_ICONS.screenshot}
        <span class="ag-ios-dock-label">Screenshot</span>
      </button>
      <button id="ag-ios-record" type="button" class="ag-ios-btn ag-ios-record-btn" aria-pressed="false" aria-label="Start recording" data-tip="Record screen">
        <span class="ag-ios-record-icon">${IOS_STAGE_ICONS.record}</span>
        <span class="ag-ios-dock-label">Record</span>
      </button>
      <button id="ag-ios-frame" type="button" class="ag-ios-btn" aria-label="Toggle device bezel" data-tip="Toggle device bezel" hidden>
        ${IOS_STAGE_ICONS.frame}
        <span class="ag-ios-dock-label">Bezel</span>
      </button>
      <button id="ag-ios-ax" type="button" class="ag-ios-btn" aria-label="Toggle accessibility overlay" data-tip="Toggle accessibility overlay">
        ${IOS_STAGE_ICONS.ax}
        <span class="ag-ios-dock-label">Inspect</span>
      </button>
    `;

  const hidBanner = document.createElement("div");
  hidBanner.id = "ag-ios-hid-banner";
  hidBanner.className = "ag-ios-hid-banner";
  hidBanner.setAttribute("role", "status");
  hidBanner.setAttribute("aria-live", "polite");
  hidBanner.hidden = true;
  hidBanner.innerHTML = `
      <span class="ag-ios-hid-dot" aria-hidden="true"></span>
      <span class="ag-ios-hid-text">Touch paused by Xcode Simulator</span>
      <button id="ag-ios-hid-repair" type="button" class="ag-ios-hid-action" title="Reclaim touch from Xcode Simulator (restarts simulator apps)">
        Restore touch
      </button>
      <button id="ag-ios-hid-dismiss" type="button" class="ag-ios-hid-dismiss" aria-label="Dismiss notice" title="Dismiss">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m4.5 4.5 7 7m0-7-7 7" />
        </svg>
      </button>
    `;

  document.body.append(topbar, hidBanner, dock);

  const updateBarHeights = () => {
    const topH = topbar.offsetHeight;
    const dockH = dock.offsetHeight + (parseFloat(getComputedStyle(dock).bottom) || 0);
    if (topH > 0) document.documentElement.style.setProperty("--ag-topbar-h", topH + "px");
    if (dockH > 0) document.documentElement.style.setProperty("--ag-dock-h", dockH + "px");
  };
  updateBarHeights();
  if (typeof ResizeObserver === "function") {
    const barRo = new ResizeObserver(updateBarHeights);
    barRo.observe(topbar);
    barRo.observe(dock);
  }

  const parseAspectRatio = (raw) => {
    if (!raw || raw === "auto") return null;
    const parts = String(raw).split("/");
    if (parts.length === 2) {
      const w = Number(parts[0].trim());
      const h = Number(parts[1].trim());
      return w > 0 && h > 0 ? w / h : null;
    }
    const n = Number(String(raw).trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  let lastDeviceAr = "";

  const q = (sel) => document.querySelector(sel);
  const delegate = (sel) => q(sel)?.click();
  let foldMenuOpen = false;

  const rearmKeyboard = ({ focusWindow = true, notifyParent = false } = {}) => {
    const rearmed = rearmServeSimKeyboard(document, window, { foldMenuOpen, focusWindow });
    if (rearmed && notifyParent) requestParentFrameFocus(window);
    return rearmed;
  };
  const scheduleRearmKeyboard = (options) => {
    setTimeout(() => rearmKeyboard(options), 0);
  };
  onParentFocus = () => rearmKeyboard({ focusWindow: true });

  document.getElementById("ag-ios-tools-btn").addEventListener("click", () => {
    const openAside = [...document.querySelectorAll("aside.right-3")].find(
      (el) => el.getAttribute("aria-hidden") === "false" && el.querySelector("header")?.textContent?.includes("Tools")
    );
    if (openAside) {
      openAside.querySelector('button[aria-label="Close panel"]')?.click();
      scheduleRearmKeyboard({ notifyParent: true });
    } else {
      delegate('button[aria-label="Open tools panel"]');
    }
  });

  document.getElementById("ag-ios-devtools-btn").addEventListener("click", () => {
    const openDev = [...document.querySelectorAll("aside.right-3")].find(
      (el) => el.getAttribute("aria-hidden") === "false" && !el.querySelector("header")?.textContent?.includes("Tools")
    );
    if (openDev) {
      openDev.querySelector('button[aria-label="Close panel"]')?.click();
      scheduleRearmKeyboard({ notifyParent: true });
    } else {
      delegate('button[aria-label="Open WebKit DevTools"]');
    }
  });

  document.getElementById("ag-ios-reload").addEventListener("click", () => {
    delegate('button[aria-label="Reload React Native bundle"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });
  const flutterReloadBtn = document.getElementById("ag-ios-flutter-reload");
  let flutterReloadBusy = false;
  const syncFlutterReload = () => {
    if (document.hidden) return;
    fetch("/api/flutter-reload", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        flutterReloadBtn.hidden = !data?.available;
      })
      .catch(() => {
        flutterReloadBtn.hidden = true;
      });
  };
  flutterReloadBtn.addEventListener("click", async () => {
    if (flutterReloadBusy) return;
    flutterReloadBusy = true;
    flutterReloadBtn.disabled = true;
    try {
      const res = await fetch("/api/flutter-reload", { method: "POST" });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data && data.available === false) flutterReloadBtn.hidden = true;
    } catch {
      // Ignore transient reload errors.
    } finally {
      flutterReloadBusy = false;
      flutterReloadBtn.disabled = false;
      scheduleRearmKeyboard({ notifyParent: true });
    }
  });
  syncFlutterReload();
  setInterval(syncFlutterReload, 4000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncFlutterReload();
  });

  document.getElementById("ag-ios-home").addEventListener("click", () => {
    delegate('button[aria-label="Home"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });
  document.getElementById("ag-ios-rotate").addEventListener("click", () => {
    rotateLockUntil = Date.now() + 600;
    if (activeHidWs && activeHidWs.readyState === WebSocket.OPEN) {
      const nextOrientation = isLandscapeOrientation(currentOrientation) ? "portrait" : "landscape_right";
      setCurrentOrientation(nextOrientation);
      const json = new TextEncoder().encode(JSON.stringify({ orientation: nextOrientation }));
      const frame = new Uint8Array(1 + json.length);
      frame[0] = 7;
      frame.set(json, 1);
      activeHidWs.send(frame);
      scheduleRearmKeyboard({ notifyParent: true });
      return;
    }
    delegate('button[aria-label="Rotate device"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });
  updateRotateButton();

  const foldControl = document.getElementById("ag-ios-fold-control");
  const foldBtn = document.getElementById("ag-ios-fold");
  const foldPopover = document.getElementById("ag-ios-fold-popover");
  const foldValueEl = document.getElementById("ag-ios-fold-value");
  const foldSlider = document.getElementById("ag-ios-fold-slider");
  const foldPresetBtns = foldPopover ? [...foldPopover.querySelectorAll(".ag-ios-fold-preset")] : [];
  const foldIconSlot = foldBtn?.querySelector(".ag-ios-fold-icon");
  const foldLabelSlot = foldBtn?.querySelector(".ag-ios-dock-label");
  let foldAnimTimer = null;
  let foldDraftAngle = null;
  let foldSliderThrottleTimer = null;

  const triggerFoldAnimation = (dir) => {
    // When serve-sim's native 3D Duo renderer is active, serve-sim animates the 3D hinge directly.
    if (duo3dActive) return;
    const chrome = q("[data-device-chrome]");
    if (!chrome) return;
    if (foldAnimTimer) clearTimeout(foldAnimTimer);
    chrome.removeAttribute("data-ag-fold-anim");
    void chrome.offsetWidth;
    chrome.setAttribute("data-ag-fold-anim", dir);
    foldAnimTimer = setTimeout(() => {
      foldAnimTimer = null;
      chrome.removeAttribute("data-ag-fold-anim");
    }, 520);
  };

  const sendDuoCommand = (payload) => {
    if (!activeHidWs || activeHidWs.readyState !== WebSocket.OPEN) return false;
    const json = new TextEncoder().encode(JSON.stringify(payload));
    const frame = new Uint8Array(1 + json.length);
    frame[0] = 14;
    frame.set(json, 1);
    activeHidWs.send(frame);
    return true;
  };

  const syncFoldButton = () => {
    if (!foldControl || !foldBtn) return;
    const supported = typeof duoHingeDegrees === "number";
    foldControl.hidden = !supported;
    if (!supported) {
      foldMenuOpen = false;
      if (foldPopover) foldPopover.hidden = true;
      return;
    }
    if (!duoFoldBusy && document.activeElement !== foldSlider) {
      foldDraftAngle = null;
    }
    const angle = Math.max(0, Math.min(180, Math.round(foldDraftAngle ?? duoHingeDegrees)));
    const isFolded = angle <= 30;
    const tip = "Hinge (" + angle + "°)";
    if (duoFoldBusy) foldBtn.setAttribute("data-busy", "true");
    else foldBtn.removeAttribute("data-busy");
    foldBtn.setAttribute("aria-expanded", String(foldMenuOpen));
    foldBtn.setAttribute("aria-pressed", String(foldMenuOpen || angle < 175));
    foldBtn.setAttribute("aria-label", "Hinge angle: " + angle + "°");
    foldBtn.setAttribute("data-tip", tip);
    if (foldIconSlot) foldIconSlot.innerHTML = isFolded ? IOS_STAGE_ICONS.unfold : IOS_STAGE_ICONS.fold;
    if (foldLabelSlot) foldLabelSlot.textContent = isFolded ? "Unfold" : "Fold";
    if (foldPopover) foldPopover.hidden = !foldMenuOpen;
    if (foldValueEl) foldValueEl.textContent = angle + "°";
    if (foldSlider) {
      foldSlider.value = String(angle);
      foldSlider.style.setProperty("--slider-fill", (angle / 180) * 100 + "%");
    }
    for (const btn of foldPresetBtns) {
      const pose = btn.getAttribute("data-pose");
      const active =
        (pose === "closed" && angle <= 30) ||
        (pose === "book" && angle > 30 && angle < 150) ||
        (pose === "open" && angle >= 150);
      btn.setAttribute("aria-pressed", String(active));
      btn.disabled = duoFoldBusy;
    }
  };
  onDuoStateChange = syncFoldButton;
  syncFoldButton();

  foldBtn?.addEventListener("click", () => {
    if (typeof duoHingeDegrees !== "number") return;
    foldMenuOpen = !foldMenuOpen;
    syncFoldButton();
    if (!foldMenuOpen) scheduleRearmKeyboard({ notifyParent: true });
  });

  for (const btn of foldPresetBtns) {
    btn.addEventListener("click", () => {
      if (duoFoldBusy || typeof duoHingeDegrees !== "number") return;
      const pose = btn.getAttribute("data-pose");
      const targetAngle = Number(btn.getAttribute("data-angle"));
      if (!pose || !Number.isFinite(targetAngle)) return;
      const prevAngle = duoHingeDegrees;
      duoFoldBusy = true;
      foldDraftAngle = targetAngle;
      syncFoldButton();
      if (targetAngle !== prevAngle) {
        triggerFoldAnimation(targetAngle < prevAngle ? "folding" : "unfolding");
      }
      if (sendDuoCommand({ pose })) {
        if (duoFoldAckTimer) clearTimeout(duoFoldAckTimer);
        duoFoldAckTimer = setTimeout(() => {
          duoFoldAckTimer = null;
          duoFoldBusy = false;
          foldDraftAngle = null;
          syncFoldButton();
        }, 5000);
      } else {
        duoFoldBusy = false;
        foldDraftAngle = null;
        syncFoldButton();
      }
    });
  }

  foldSlider?.addEventListener("input", () => {
    const nextAngle = Math.max(0, Math.min(180, Math.round(Number(foldSlider.value))));
    foldDraftAngle = nextAngle;
    syncFoldButton();
    if (!foldSliderThrottleTimer) {
      foldSliderThrottleTimer = setTimeout(() => {
        foldSliderThrottleTimer = null;
        if (typeof foldDraftAngle === "number") {
          sendDuoCommand({ hinge: foldDraftAngle });
        }
      }, 70);
    }
  });

  foldSlider?.addEventListener("change", () => {
    if (foldSliderThrottleTimer) {
      clearTimeout(foldSliderThrottleTimer);
      foldSliderThrottleTimer = null;
    }
    const nextAngle = Math.max(0, Math.min(180, Math.round(Number(foldSlider.value))));
    const prevAngle = typeof duoHingeDegrees === "number" ? duoHingeDegrees : 180;
    foldDraftAngle = null;
    duoHingeDegrees = nextAngle;
    syncFoldButton();
    if (nextAngle !== prevAngle) {
      triggerFoldAnimation(nextAngle < prevAngle ? "folding" : "unfolding");
    }
    sendDuoCommand({ hinge: nextAngle });
  });

  document.getElementById("ag-ios-screenshot").addEventListener("click", () => {
    delegate('button[aria-label="Screenshot"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });

  const recordBtn = document.getElementById("ag-ios-record");
  const recordIcon = recordBtn?.querySelector(".ag-ios-record-icon");
  const recordLabel = recordBtn?.querySelector(".ag-ios-dock-label");
  let isRecording = false;
  let recordBusy = false;
  let recordToastTimer = 0;

  const recordToast = document.createElement("button");
  recordToast.id = "ag-ios-record-toast";
  recordToast.type = "button";
  recordToast.className = "ag-ios-record-toast";
  recordToast.hidden = true;
  document.body.append(recordToast);

  let lastRecordingPath = "";
  recordToast.addEventListener("click", () => {
    const path = lastRecordingPath;
    recordToast.hidden = true;
    if (!path) return;
    fetch("/api/reveal-file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path })
    }).catch(() => {});
  });

  const showRecordToast = (title, subtitle, path = "") => {
    lastRecordingPath = path;
    recordToast.textContent = subtitle ? `${title} · ${subtitle}` : title;
    recordToast.dataset.clickable = path ? "true" : "false";
    recordToast.hidden = false;
    clearTimeout(recordToastTimer);
    recordToastTimer = setTimeout(() => {
      recordToast.hidden = true;
    }, 4000);
  };

  const renderRecordButton = () => {
    if (!recordBtn) return;
    recordBtn.disabled = recordBusy;
    recordBtn.setAttribute("aria-pressed", isRecording ? "true" : "false");
    recordBtn.setAttribute("aria-label", isRecording ? "Stop recording" : "Start recording");
    recordBtn.setAttribute("data-tip", isRecording ? "Stop recording" : "Record screen");
    if (recordIcon) {
      recordIcon.innerHTML = isRecording ? IOS_STAGE_ICONS.recording : IOS_STAGE_ICONS.record;
    }
    if (recordLabel) {
      recordLabel.textContent = isRecording ? "Stop" : "Record";
    }
  };

  let recordSyncInFlight = false;
  const syncRecordStatus = () => {
    if (recordBusy || recordSyncInFlight) return;
    recordSyncInFlight = true;
    fetch("/api/record", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.recording === "boolean" && data.recording !== isRecording) {
          isRecording = data.recording;
          renderRecordButton();
        }
      })
      .catch(() => {})
      .finally(() => {
        recordSyncInFlight = false;
      });
  };
  syncRecordStatus();
  setInterval(syncRecordStatus, 1000);
  document.addEventListener("visibilitychange", syncRecordStatus);

  recordBtn?.addEventListener("click", async () => {
    if (recordBusy) return;
    recordBusy = true;
    renderRecordButton();
    try {
      const res = await fetch("/api/record", { method: isRecording ? "DELETE" : "POST" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        const wasRecording = isRecording;
        isRecording = Boolean(data.recording);
        if (wasRecording && !isRecording) {
          showRecordToast("Recording Saved", "Open in Finder", data.path || "");
        }
      } else {
        showRecordToast("Recording Failed", "Try again");
      }
    } catch {
      showRecordToast("Recording Failed", "Try again");
    } finally {
      recordBusy = false;
      renderRecordButton();
      scheduleRearmKeyboard({ notifyParent: true });
    }
  });
  document.getElementById("ag-ios-frame").addEventListener("click", () => {
    delegate('button[aria-label="Hide device frame"], button[aria-label="Show device frame"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });
  document.getElementById("ag-ios-ax").addEventListener("click", () => {
    delegate('button[aria-label="Hide accessibility overlay"], button[aria-label="Show accessibility overlay"]');
    scheduleRearmKeyboard({ notifyParent: true });
  });

  const closeOpenRightDrawer = () => {
    const openDrawer = [...document.querySelectorAll("aside.right-3")].find(
      (el) => el.getAttribute("aria-hidden") === "false"
    );
    if (openDrawer) {
      openDrawer.querySelector('button[aria-label="Close panel"]')?.click();
      return true;
    }
    return false;
  };

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (foldMenuOpen) {
        foldMenuOpen = false;
        syncFoldButton();
        event.preventDefault();
        scheduleRearmKeyboard({ notifyParent: true });
        return;
      }
      if (closeOpenRightDrawer()) {
        event.preventDefault();
        scheduleRearmKeyboard({ notifyParent: true });
      }
    }
  });

  const hidRepairBtn = document.getElementById("ag-ios-hid-repair");
  const hidDismissBtn = document.getElementById("ag-ios-hid-dismiss");
  let hidShadowed = false;
  let hidBannerDismissed = false;
  let hidRepairBusy = false;
  let hidCheckInFlight = false;
  let lastHidCheckAt = 0;

  const renderHidBanner = () => {
    hidBanner.hidden = !hidShadowed || hidBannerDismissed;
    if (hidRepairBtn) {
      hidRepairBtn.disabled = hidRepairBusy;
      hidRepairBtn.textContent = hidRepairBusy ? "Restoring…" : "Restore touch";
    }
  };

  const checkHidShadowed = (force = false) => {
    if (document.hidden || hidRepairBusy || hidCheckInFlight) return;
    const now = Date.now();
    if (!force && now - lastHidCheckAt < 2000) return;
    lastHidCheckAt = now;
    hidCheckInFlight = true;
    fetch("/api/hid-status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data.shadowed !== "boolean") return;
        const next = data.shadowed;
        if (!next) hidBannerDismissed = false;
        if (next !== hidShadowed) {
          hidShadowed = next;
          renderHidBanner();
        }
      })
      .catch(() => {
        // Ignore transient status check failures.
      })
      .finally(() => {
        hidCheckInFlight = false;
      });
  };

  hidDismissBtn?.addEventListener("click", () => {
    hidBannerDismissed = true;
    renderHidBanner();
  });

  hidRepairBtn?.addEventListener("click", async () => {
    if (hidRepairBusy) return;
    hidRepairBusy = true;
    renderHidBanner();
    try {
      const res = await fetch("/api/repair-input", { method: "POST" });
      if (res.ok) {
        hidShadowed = false;
        hidBannerDismissed = false;
        window.location.reload();
        return;
      }
    } catch {
      // Fall through to re-enable retry.
    }
    hidRepairBusy = false;
    renderHidBanner();
  });

  const releaseStuckTouch = () => {
    if (!touchGuard.hasPending()) return;
    const indicator = q('[data-testid="touch-indicator"]');
    const overlay = indicator?.previousElementSibling;
    if (overlay instanceof HTMLElement) {
      overlay.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false, buttons: 0 }));
    }
    touchGuard.release(rawWsSend);
  };

  // Prevent right/middle clicks on the screen overlay from sending orphan "begin" frames.
  document.addEventListener(
    "mousedown",
    (event) => {
      if (event.button === 0) return;
      const targetEl = event.target;
      if (!(targetEl instanceof Element)) return;
      if (!targetEl.closest("[data-device-chrome]")) return;
      if (targetEl.closest("button, input, select, textarea, a, [role='button']")) return;
      event.stopImmediatePropagation();
    },
    true
  );

  window.addEventListener("blur", releaseStuckTouch);
  window.addEventListener("contextmenu", releaseStuckTouch);
  window.addEventListener("pointercancel", () => queueMicrotask(releaseStuckTouch));
  window.addEventListener("mouseup", () => queueMicrotask(releaseStuckTouch));
  window.addEventListener("focus", () => {
    checkHidShadowed(false);
    rearmKeyboard({ focusWindow: false });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseStuckTouch();
    else checkHidShadowed(false);
  });
  setInterval(() => {
    if (hidShadowed && !document.hidden) checkHidShadowed(false);
  }, 4000);
  checkHidShadowed(true);

  document.addEventListener("pointerdown", (event) => {
    const targetEl = event.target;
    if (!(targetEl instanceof Node)) return;
    if (foldMenuOpen && foldControl && !foldControl.contains(targetEl)) {
      foldMenuOpen = false;
      syncFoldButton();
    }
    if (topbar.contains(targetEl) || hidBanner.contains(targetEl)) return;
    // Ignore clicks inside portal dropdowns (role="listbox" / role="option")
    if (targetEl instanceof Element && targetEl.closest('[role="listbox"], [role="option"], aside.right-3')) return;
    if (targetEl instanceof Element && targetEl.closest("[data-device-chrome]")) {
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
      window.focus();
      requestParentFrameFocus(window);
      // serve-sim's onMouseDown calls preventDefault(), which can suppress
      // Chromium's default focus transfer into an unfocused iframe.
      setTimeout(() => {
        if (!hasOpenOverlay(document, { foldMenuOpen })) window.focus();
      }, 0);
      checkHidShadowed(false);
    } else if (!dock.contains(targetEl)) {
      scheduleRearmKeyboard({ notifyParent: true });
    }
    closeOpenRightDrawer();
  });

  const setAttrIfChanged = (el, name, val) => {
    if (el && el.getAttribute(name) !== val) el.setAttribute(name, val);
  };

  let wasDrawerOpen = false;
  const syncUi = () => {
    const isDrawerOpen = hasOpenOverlay(document);
    if (wasDrawerOpen && !isDrawerOpen) {
      scheduleRearmKeyboard({ notifyParent: true });
    }
    wasDrawerOpen = isDrawerOpen;
    const pill = q('[data-testid="stream-status-pill"]');
    const pillText = pill?.textContent?.trim() || "";
    const isLive = pillText === "live";
    if (isDuoHint) {
      if (isLive) delete document.documentElement.dataset.agDuoLoading;
      else document.documentElement.dataset.agDuoLoading = "true";
    }

    const deviceEl = q("[data-device-chrome]");
    if (deviceEl) {
      const ar = parseAspectRatio(deviceEl.style.aspectRatio || getComputedStyle(deviceEl).aspectRatio);
      if (ar && (!isDuoHint || isLive || ar >= 0.6)) {
        const nextAr = ar.toFixed(6);
        if (nextAr !== lastDeviceAr) {
          const prevAr = lastDeviceAr ? Number.parseFloat(lastDeviceAr) : null;
          lastDeviceAr = nextAr;
          document.documentElement.style.setProperty("--ag-device-ar", nextAr);
          if (prevAr !== null && prevAr > 1 !== ar > 1) {
            triggerDeviceRotateAnimation(ar > 1);
          }
        }
      }
    }

    if (!isLive) {
      currentFps = null;
      streamWidth = 0;
      streamHeight = 0;
    }
    const titleEl = q("[data-simulator-toolbar-title]");
    const simName = titleEl?.textContent?.trim() || "";
    const metaText = document.getElementById("ag-ios-meta-text");
    if (metaText) {
      let nextText = "connecting…";
      if (isLive) {
        if (!streamWidth || !streamHeight) {
          const img = q('#root img[src*="stream.mjpeg"]');
          if (img?.naturalWidth && img?.naturalHeight) {
            streamWidth = img.naturalWidth;
            streamHeight = img.naturalHeight;
          }
        }
        if (streamWidth && streamHeight && currentFps !== null) {
          nextText = streamWidth + "×" + streamHeight + " · " + currentFps + " fps";
        } else if (streamWidth && streamHeight) {
          nextText = streamWidth + "×" + streamHeight;
        } else if (currentFps !== null) {
          nextText = currentFps + " fps";
        } else {
          nextText = "streaming";
        }
        if (currentMetricsText) nextText += " · " + currentMetricsText;
      }
      if (metaText.textContent !== nextText) metaText.textContent = nextText;
      metaText.title = simName && simName !== "No simulator" ? simName : "";
    }

    const toolsBtn = q('button[aria-label="Open tools panel"]');
    const devBtn = q('button[aria-label="Open WebKit DevTools"]');
    setAttrIfChanged(
      document.getElementById("ag-ios-tools-btn"),
      "aria-expanded",
      String(toolsBtn?.getAttribute("aria-pressed") === "true")
    );
    setAttrIfChanged(
      document.getElementById("ag-ios-devtools-btn"),
      "aria-expanded",
      String(devBtn?.getAttribute("aria-pressed") === "true")
    );

    const homeSrc = q('button[aria-label="Home"]');
    const rotateSrc = q('button[aria-label="Rotate device"]');
    const shotSrc = q('button[aria-label="Screenshot"]');
    const reloadSrc = q('button[aria-label="Reload React Native bundle"]');
    const frameSrc = q('button[aria-label="Hide device frame"], button[aria-label="Show device frame"]');
    const axSrc = q('button[aria-label="Hide accessibility overlay"], button[aria-label="Show accessibility overlay"]');

    const homeBtn = document.getElementById("ag-ios-home");
    const rotateBtn = document.getElementById("ag-ios-rotate");
    const shotBtn = document.getElementById("ag-ios-screenshot");
    const reloadBtn = document.getElementById("ag-ios-reload");
    const frameBtn = document.getElementById("ag-ios-frame");
    const axBtn = document.getElementById("ag-ios-ax");

    if (Date.now() >= rotateLockUntil) {
      if (homeBtn) homeBtn.disabled = !homeSrc || homeSrc.disabled;
      if (rotateBtn) rotateBtn.disabled = !rotateSrc || rotateSrc.disabled;
      if (shotBtn) shotBtn.disabled = !shotSrc || shotSrc.disabled;
      if (reloadBtn) reloadBtn.hidden = !reloadSrc;
      if (frameBtn) {
        frameBtn.hidden = !frameSrc;
        setAttrIfChanged(
          frameBtn,
          "aria-pressed",
          String(frameSrc?.getAttribute("aria-label") === "Hide device frame")
        );
      }
      if (axBtn) {
        axBtn.disabled = !axSrc || axSrc.disabled;
        setAttrIfChanged(axBtn, "aria-pressed", String(axSrc?.getAttribute("aria-pressed") === "true"));
      }
    }
  };

  let syncRaf = 0;
  const scheduleSync = () => {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(() => {
      syncRaf = 0;
      syncUi();
    });
  };

  syncUi();
  setInterval(() => {
    if (!hasVideoFrames) return;
    const now = performance.now();
    currentFps = Math.round((frameCount * 1000) / Math.max(1, now - lastFpsAt));
    frameCount = 0;
    lastFpsAt = now;
    syncUi();
  }, 1000);
  const rootTarget = document.getElementById("root") || document.body;
  const observer = new MutationObserver(scheduleSync);
  observer.observe(rootTarget, { childList: true, subtree: true, attributes: true, characterData: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountShell, { once: true });
} else {
  mountShell();
}
