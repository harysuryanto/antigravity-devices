import { call, parse } from "./mcp-bridge.js";
import { els, showError, state } from "./state.js";

export function drawSettings() {
  els.agentControlWrap.hidden = false;
  els.agentControlToggle.setAttribute("aria-checked", String(Boolean(state.settingsState.agentControl)));
  els.agentControlToggle.disabled = state.savingSettings;
  if (!state.settingsState.agentControl) {
    els.agentControlSubtitle.textContent = "Disabled · Only manual preview is active";
  } else if (state.settingsState.agentDeviceAvailable) {
    els.agentControlSubtitle.textContent = "Agents can boot, inspect, and interact with devices";
  } else {
    els.agentControlSubtitle.textContent = "Tier 1 active · Install agent-device for tap/snapshot tools";
  }
}

export async function loadSettings() {
  try {
    const next = parse(await call("get_settings", {}));
    if (next && typeof next.agentControl === "boolean") {
      state.settingsState = next;
      drawSettings();
    }
  } catch {
    // Non-fatal: keep default UI state if settings read fails.
  }
}

export async function toggleAgentControl() {
  if (state.savingSettings) return;
  const previous = { ...state.settingsState };
  const nextValue = !state.settingsState.agentControl;
  state.savingSettings = true;
  state.settingsState = { ...state.settingsState, agentControl: nextValue };
  drawSettings();
  try {
    const updated = parse(await call("update_settings", { agentControl: nextValue }));
    if (updated && typeof updated.agentControl === "boolean") {
      state.settingsState = updated;
    }
  } catch (error) {
    state.settingsState = previous;
    showError(error.message || "Couldn’t save Agent control setting.");
  } finally {
    state.savingSettings = false;
    drawSettings();
  }
}
