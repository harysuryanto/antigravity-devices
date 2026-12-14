import { syncStreamTheme } from "./frames.js";
import { state } from "./state.js";

export function broadcast(message) {
  parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
}

export function parse(result) {
  const text = result?.content?.[0]?.text;
  if (result?.isError) throw new Error(text || "The device could not be opened.");
  return result?.structuredContent || JSON.parse(text ?? "{}");
}

export function call(name, args = {}) {
  const id = ++state.requestId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      state.requests.delete(id);
      reject(new Error("The device is taking longer than expected. Refresh the list and try again."));
    }, 110_000);
    state.requests.set(id, { resolve, reject, timeout });
    broadcast({ id, method: "tools/call", params: { name, arguments: args } });
  });
}

export function applyHostContext(ctx) {
  if (!ctx || typeof ctx !== "object") return;
  if (ctx.theme === "light" || ctx.theme === "dark") {
    state.hostPinnedTheme = ctx.theme;
    state.currentTheme = ctx.theme;
    document.documentElement.dataset.theme = state.currentTheme;
    document.documentElement.style.colorScheme = state.currentTheme;
  }
  const vars = ctx.styles?.variables;
  if (vars && typeof vars === "object") {
    for (const [key, value] of Object.entries(vars)) {
      if (typeof key === "string" && key.startsWith("--") && typeof value === "string") {
        state.currentVariables[key] = value;
        document.documentElement.style.setProperty(key, value);
      }
    }
  }
  const fontCss = ctx.styles?.css?.fonts;
  if (typeof fontCss === "string") {
    let styleEl = document.querySelector("#ag-host-fonts");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "ag-host-fonts";
      document.head.append(styleEl);
    }
    styleEl.textContent = fontCss;
  }
  syncStreamTheme();
}

export function openExternalLink(url) {
  if (!state.connected) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const id = ++state.requestId;
  const timeout = setTimeout(() => {
    state.requests.delete(id);
    window.open(url, "_blank", "noopener,noreferrer");
  }, 3_000);
  state.requests.set(id, {
    resolve: () => {},
    reject: () => window.open(url, "_blank", "noopener,noreferrer"),
    timeout
  });
  broadcast({ id, method: "ui/open-link", params: { url } });
}
