import { PICKER_ICONS as ICONS } from "../../shared/icons.mjs";
import { call, parse } from "./mcp-bridge.js";
import { els, showError, state } from "./state.js";

export function drawUpdate() {
  if (!state.updateState || state.updateDismissed) {
    els.updateWrap.hidden = true;
    return;
  }
  els.updateWrap.hidden = false;
  els.updateBanner.dataset.state = state.updateState.status;

  if (state.updateState.status === "installed") {
    els.updateIcon.innerHTML = ICONS.check;
    els.updateTitle.textContent = "Updated to v" + state.updateState.latestVersion;
    els.updateVersion.hidden = true;
    els.updateSubtitle.textContent = "Restart Antigravity to apply.";
    els.updateSubtitle.hidden = false;
    els.updateAction.hidden = true;
    els.dismissUpdate.hidden = false;
    return;
  }

  if (state.updateState.status === "updating") {
    els.updateIcon.innerHTML = ICONS.spinner;
    els.updateTitle.textContent = "Updating to v" + state.updateState.latestVersion + "…";
    els.updateVersion.hidden = true;
    els.updateSubtitle.textContent = "Downloading & verifying…";
    els.updateSubtitle.hidden = false;
    els.updateAction.hidden = false;
    els.updateAction.disabled = true;
    els.updateAction.textContent = "Updating…";
    els.dismissUpdate.hidden = true;
    return;
  }

  els.updateIcon.innerHTML = ICONS.update;
  els.updateTitle.textContent = "Update available";
  els.updateVersion.textContent = "v" + state.updateState.latestVersion;
  els.updateVersion.hidden = false;
  els.updateSubtitle.textContent = "Current version v" + state.updateState.currentVersion;
  els.updateSubtitle.hidden = false;
  els.updateAction.hidden = false;
  els.updateAction.disabled = false;
  els.updateAction.textContent = "Update";
  els.dismissUpdate.hidden = false;
}

export async function checkUpdate() {
  try {
    const info = parse(await call("check_update"));
    if (info?.installedPendingRestart && info.latestVersion) {
      state.updateState = {
        status: "installed",
        currentVersion: info.currentVersion || "",
        latestVersion: info.latestVersion,
        releaseUrl: info.releaseUrl || ""
      };
      state.updateDismissed = false;
    } else if (info?.updateAvailable && info.latestVersion) {
      state.updateState = {
        status: "available",
        currentVersion: info.currentVersion || "",
        latestVersion: info.latestVersion,
        releaseUrl: info.releaseUrl || ""
      };
    }
    drawUpdate();
  } catch {
    // Fail silently when offline or GitHub is unreachable.
  }
}

export async function runUpdate() {
  if (!state.updateState || state.updateState.status === "updating") return;
  state.updateState = { ...state.updateState, status: "updating" };
  showError("");
  drawUpdate();
  try {
    const data = parse(await call("update_plugin"));
    if (data?.alreadyUpToDate) {
      state.updateState = null;
    } else {
      state.updateState = {
        ...state.updateState,
        status: "installed",
        latestVersion: data?.installedVersion || state.updateState.latestVersion
      };
    }
  } catch (error) {
    state.updateState = { ...state.updateState, status: "available" };
    showError(error.message || "Update failed.");
  } finally {
    drawUpdate();
  }
}
