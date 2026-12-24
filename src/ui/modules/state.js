export const els = {
  picker: document.querySelector("#picker"),
  viewer: document.querySelector("#viewer"),
  devicesMenuBtn: document.querySelector("#devices-menu-btn"),
  devicesMenu: document.querySelector("#devices-menu"),
  showMetricsToggle: document.querySelector("#show-metrics-toggle"),
  followAgentToggle: document.querySelector("#follow-agent-toggle"),
  refresh: document.querySelector("#refresh"),
  stopAll: document.querySelector("#stop-all"),
  back: document.querySelector("#back"),
  openCount: document.querySelector("#open-count"),
  views: document.querySelector("#views"),
  agentControlWrap: document.querySelector("#agent-control-wrap"),
  agentControlToggle: document.querySelector("#agent-control-toggle"),
  agentControlSubtitle: document.querySelector("#agent-control-subtitle"),
  tabs: document.querySelector("#tabs"),
  groups: document.querySelector("#groups"),
  errorWrap: document.querySelector("#error-wrap"),
  alertMessage: document.querySelector("#error"),
  dismissError: document.querySelector("#dismiss-error"),
  updateWrap: document.querySelector("#update-wrap"),
  updateBanner: document.querySelector("#update-banner"),
  updateIcon: document.querySelector("#update-icon"),
  updateTitle: document.querySelector("#update-title"),
  updateVersion: document.querySelector("#update-version"),
  updateSubtitle: document.querySelector("#update-subtitle"),
  updateAction: document.querySelector("#update-action"),
  dismissUpdate: document.querySelector("#dismiss-update"),
  searchWrap: document.querySelector("#search-wrap"),
  filterInput: document.querySelector("#filter"),
  clearFilter: document.querySelector("#clear-filter"),
  searchKbd: document.querySelector("#search-kbd")
};

export const PLATFORMS = [
  { id: "ios", label: "iOS simulators", noun: "iOS simulators", empty: "No simulators found. Add one in Xcode." },
  {
    id: "android",
    label: "Android emulators",
    noun: "Android emulators",
    empty: "No emulators found. Add one in Android Studio."
  }
];

export const state = {
  openDevices: new Map(),
  frames: new Map(),
  requests: new Map(),
  requestId: 1,
  connected: false,
  listing: undefined,
  listingSignature: "",
  listingVersion: 0,
  backgroundRefreshing: false,
  lastRefreshedAt: 0,
  lastActivityAt: Date.now(),
  autoRefreshTimer: 0,
  deviceMetrics: new Map(),
  metricsTimer: 0,
  metricsRefreshing: false,
  busy: "",
  busyDevices: new Map(),
  activeDevice: "",
  lastSeenOpenSeq: 0,
  lastSeenAgentSeq: 0,
  agentEventsSynced: false,
  agentEventsTimer: 0,
  agentEventsPolling: false,
  liveServerInstanceId: "",
  pendingRestoreDevice: null,
  filterQuery: "",
  hostPinnedTheme: "",
  currentTheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  currentVariables: {},
  settingsState: { agentControl: true, showMetrics: false, followAgent: true, agentDeviceAvailable: false },
  savingSettings: false,
  updateState: null,
  updateDismissed: false
};

export function showError(message) {
  els.alertMessage.textContent = message;
  els.errorWrap.hidden = !message;
}
