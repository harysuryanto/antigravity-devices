import { deviceAct, deviceOpenApp, deviceSnapshot, deviceWait } from "../devices/agent-device.mjs";
import { collectDeviceMetrics } from "../devices/metrics.mjs";
import { listDevices, openDevice, recordDevice, screenshotDevice, stopDevice } from "../devices/registry.mjs";
import { getAgentEvents, recordAgentEvent } from "./agent-events.mjs";
import { getSettings, updateSettings } from "./settings.mjs";
import { checkForUpdate, installUpdate } from "./updater.mjs";

export const PANEL_URI = "ui://antigravity-devices/preview.html";
export const PANEL_MIME_TYPE = "text/html;profile=mcp-app";
export const PANEL_RESOURCE = { uri: PANEL_URI, mimeType: PANEL_MIME_TYPE, name: "Devices" };

const noArgs = { type: "object", properties: {}, additionalProperties: false };
const deviceIdSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", maxLength: 200 } }
};
const appOnly = { ui: { visibility: ["app"] } };
const modelOnly = { ui: { visibility: ["model"] } };

export const baseTools = [
  {
    name: "device_picker",
    description: "Show the local iOS simulators and Android emulators in the Devices side panel.",
    inputSchema: noArgs,
    _meta: {
      ui: { resourceUri: PANEL_URI, visibility: ["model", "app"] },
      "com.google.antigravity/ui": {
        entrypoints: [{ type: "aux_pane", title: "Devices" }]
      }
    }
  },
  {
    name: "list_devices",
    description: "Refresh the local device list.",
    inputSchema: noArgs,
    _meta: appOnly
  },
  {
    name: "device_metrics",
    description: "Collect host CPU and memory usage for active local simulators and emulators.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["devices"],
      properties: {
        devices: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "platform", "target"],
            properties: {
              id: { type: "string", maxLength: 200 },
              platform: { type: "string", enum: ["ios", "android"] },
              target: { type: "string", maxLength: 200 },
              name: { type: "string", maxLength: 200 }
            }
          }
        }
      }
    },
    _meta: appOnly
  },
  {
    name: "open_device",
    description: "Open the selected device in the picker.",
    inputSchema: deviceIdSchema,
    _meta: appOnly
  },
  {
    name: "stop_device",
    description: "Stop the selected running simulator or emulator.",
    inputSchema: deviceIdSchema,
    _meta: appOnly
  },
  {
    name: "get_settings",
    description: "Read Devices plugin settings and agent-device availability.",
    inputSchema: noArgs,
    _meta: appOnly
  },
  {
    name: "update_settings",
    description: "Update Devices plugin settings.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        agentControl: { type: "boolean" },
        showMetrics: { type: "boolean" },
        followAgent: { type: "boolean" }
      }
    },
    _meta: appOnly
  },
  {
    name: "get_agent_events",
    description: "Read recent interactive agent actions for Follow agent and touch feedback.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        sinceSeq: { type: "number", minimum: 0 }
      }
    },
    _meta: appOnly
  },
  {
    name: "check_update",
    description: "Check GitHub Releases for a newer version of Devices.",
    inputSchema: noArgs,
    _meta: appOnly
  },
  {
    name: "update_plugin",
    description: "Download, verify, and install the latest GitHub release of Devices.",
    inputSchema: noArgs,
    _meta: appOnly
  }
];

export const agentTools = [
  {
    name: "device_list",
    description:
      "List available local iOS simulators and Android emulators with their IDs, platform, OS detail, and running/stopped state.",
    inputSchema: noArgs,
    _meta: modelOnly
  },
  {
    name: "device_open",
    description:
      "Boot (if stopped) and attach a preview stream for a simulator or emulator by ID from device_list. Also call device_picker so the Devices side panel opens beside the conversation.",
    inputSchema: deviceIdSchema,
    _meta: modelOnly
  },
  {
    name: "device_stop",
    description: "Stop a running iOS simulator or Android emulator by ID from device_list.",
    inputSchema: deviceIdSchema,
    _meta: modelOnly
  },
  {
    name: "device_screenshot",
    description:
      "Capture a PNG screenshot of a running iOS simulator or Android emulator and return it as an image for visual inspection.",
    inputSchema: deviceIdSchema,
    _meta: modelOnly
  },
  {
    name: "device_record",
    description:
      "Start, stop, or check native screen recording (MP4 saved to ~/Desktop) on a running iOS simulator or Android emulator.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "action"],
      properties: {
        id: { type: "string", maxLength: 200 },
        action: { type: "string", enum: ["start", "stop", "status"] }
      }
    },
    _meta: modelOnly
  },
  {
    name: "device_open_app",
    description:
      "Launch an app (bundle ID, package name, or deep-link URL) in the foreground on a running device via agent-device and return the initial UI snapshot.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "app"],
      properties: {
        id: { type: "string", maxLength: 200 },
        app: { type: "string", maxLength: 500 }
      }
    },
    _meta: modelOnly
  },
  {
    name: "device_snapshot",
    description: "Capture the current UI accessibility tree (with @refs) of a running device via agent-device.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "string", maxLength: 200 },
        interactive: { type: "boolean", description: "Return interactive elements only (default true)." }
      }
    },
    _meta: modelOnly
  },
  {
    name: "device_act",
    description:
      "Perform a UI or hardware action on a running device: press, click, fill, longpress, scroll, back, home (via agent-device), or fold/unfold (on foldable Android emulators and iPhone Duo simulators).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "action"],
      properties: {
        id: { type: "string", maxLength: 200 },
        action: {
          type: "string",
          enum: ["press", "click", "fill", "longpress", "scroll", "back", "home", "fold", "unfold"]
        },
        target: {
          type: "string",
          maxLength: 500,
          description: "Element @ref, label, or selector for press/click/fill/longpress."
        },
        text: { type: "string", maxLength: 2000, description: "Text to enter when action is fill." },
        direction: {
          type: "string",
          enum: ["up", "down", "left", "right", "top", "bottom"],
          description: "Scroll direction when action is scroll."
        },
        until: { type: "string", maxLength: 500, description: "Optional selector to scroll until visible." },
        angle: {
          type: "number",
          minimum: 0,
          maximum: 180,
          description: "Optional hinge angle in degrees (0 closed, 130 book, 180 open) when action is fold/unfold."
        },
        settle: { type: "boolean", description: "Wait for UI to settle after acting (default true)." }
      }
    },
    _meta: modelOnly
  },
  {
    name: "device_wait",
    description: "Wait for UI state on a running device via agent-device: stable, text, or absent.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "string", maxLength: 200 },
        mode: { type: "string", enum: ["stable", "text", "absent"], description: "Wait condition (default stable)." },
        value: { type: "string", maxLength: 500, description: "Text or selector for text/absent modes." },
        timeoutMs: { type: "number", minimum: 100, maximum: 115000 }
      }
    },
    _meta: modelOnly
  }
];

export function visibleTools() {
  return getSettings().agentControl ? [...baseTools, ...agentTools] : baseTools;
}

function result(data, text) {
  return {
    content: [{ type: "text", text: text ?? JSON.stringify(data) }],
    structuredContent: data
  };
}

function requireAgentControl() {
  if (!getSettings().agentControl) {
    throw new Error(
      "Agent control is disabled. Enable 'Agent control' in the Devices panel to allow agents to control devices."
    );
  }
}

const unsupportedPlatformMessage = "Devices is currently only supported for Antigravity on macOS.";

export function createToolCaller({ notify = () => {} } = {}) {
  return async function callTool(name, args) {
    try {
      if (process.platform !== "darwin") throw new Error(unsupportedPlatformMessage);
      switch (name) {
        case "device_picker":
        case "list_devices":
          return result(await listDevices());
        case "device_metrics":
          return result(await collectDeviceMetrics(args?.devices));
        case "open_device":
          if (typeof args?.id !== "string" || args.id.length > 200) throw new Error("Select a device from the list.");
          return result(await openDevice(args.id));
        case "stop_device":
          if (typeof args?.id !== "string" || args.id.length > 200) throw new Error("Select a device from the list.");
          return result(await stopDevice(args.id));
        case "get_settings":
          return result(getSettings());
        case "get_agent_events":
          return result(getAgentEvents({ sinceSeq: args?.sinceSeq }));
        case "update_settings": {
          const before = getSettings().agentControl;
          const updated = updateSettings(args);
          if (updated.agentControl !== before) {
            notify("notifications/tools/list_changed");
          }
          return result(updated);
        }
        case "check_update":
          return result(await checkForUpdate());
        case "update_plugin":
          return result(await installUpdate());
        case "device_list":
          requireAgentControl();
          return result(await listDevices());
        case "device_open": {
          requireAgentControl();
          if (typeof args?.id !== "string" || args.id.length > 200)
            throw new Error("Select a device ID from device_list.");
          const opened = await openDevice(args.id, { source: "agent" });
          recordAgentEvent({
            tool: "device_open",
            action: "open",
            deviceId: opened.device.id,
            deviceName: opened.device.name,
            platform: opened.device.platform
          });
          return result(opened);
        }
        case "device_stop":
          requireAgentControl();
          if (typeof args?.id !== "string" || args.id.length > 200)
            throw new Error("Select a device ID from device_list.");
          return result(await stopDevice(args.id));
        case "device_screenshot": {
          requireAgentControl();
          const { device, mimeType: shotMime, data } = await screenshotDevice(args?.id);
          recordAgentEvent({
            tool: "device_screenshot",
            action: "screenshot",
            deviceId: device.id,
            deviceName: device.name,
            platform: device.platform,
            kind: "screenshot"
          });
          return {
            content: [
              { type: "image", data, mimeType: shotMime },
              { type: "text", text: `Captured screenshot of ${device.name} (${device.id}).` }
            ]
          };
        }
        case "device_record": {
          requireAgentControl();
          const out = await recordDevice(args?.id, args?.action);
          if (args?.action === "start" || args?.action === "stop") {
            recordAgentEvent({
              tool: "device_record",
              action: args.action,
              deviceId: out.device.id,
              deviceName: out.device.name,
              platform: out.device.platform
            });
          }
          const summary =
            args?.action === "start"
              ? `Started recording ${out.device.name} (${out.device.id}) to ${out.path}.`
              : args?.action === "stop"
                ? out.path
                  ? `Stopped recording ${out.device.name} (${out.device.id}). Saved to ${out.path}.`
                  : `${out.device.name} (${out.device.id}) was not recording.`
                : out.recording
                  ? `${out.device.name} (${out.device.id}) is recording to ${out.path}.`
                  : `${out.device.name} (${out.device.id}) is not recording.`;
          return result(out, summary);
        }
        case "device_open_app": {
          requireAgentControl();
          const out = await deviceOpenApp(args || {}, {
            onActionStart: ({ device, app }) =>
              recordAgentEvent({
                tool: "device_open_app",
                action: "open_app",
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                label: app
              })
          });
          return result(out, out.output || `Opened ${out.app} on ${out.device.name}.`);
        }
        case "device_snapshot": {
          requireAgentControl();
          const out = await deviceSnapshot(args || {}, {
            onActionStart: ({ device }) =>
              recordAgentEvent({
                tool: "device_snapshot",
                action: "snapshot",
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                kind: "snapshot",
                phase: "start"
              })
          });
          return result(out, out.snapshot || "(empty snapshot)");
        }
        case "device_act": {
          requireAgentControl();
          const out = await deviceAct(args || {}, {
            onActionStart: ({ device, action, point, rect, direction, label, kind }) =>
              recordAgentEvent({
                tool: "device_act",
                action,
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                point,
                rect,
                direction,
                label,
                kind
              }),
            onActionPoint: ({ device, action, point, rect, direction, label, kind }) =>
              recordAgentEvent({
                tool: "device_act",
                action,
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                point,
                rect,
                direction,
                label,
                kind
              })
          });
          return result(out, out.output || `Performed ${out.action} on ${out.device.name}.`);
        }
        case "device_wait": {
          requireAgentControl();
          const out = await deviceWait(args || {}, {
            onActionStart: ({ device, mode, value }) =>
              recordAgentEvent({
                tool: "device_wait",
                action: mode,
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                label: value,
                phase: "start"
              }),
            onActionDone: ({ device, mode, value }) =>
              recordAgentEvent({
                tool: "device_wait",
                action: mode,
                deviceId: device.id,
                deviceName: device.name,
                platform: device.platform,
                label: value,
                phase: "done"
              })
          });
          return result(out, out.output || `Wait (${out.mode}) completed on ${out.device.name}.`);
        }
        default:
          throw new Error("Unknown device tool.");
      }
    } catch (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
  };
}
