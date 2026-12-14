import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { deviceAct, deviceOpenApp, deviceSnapshot, deviceWait } from "./agent-device.mjs";
import { frameDomains, listDevices, openDevice, screenshotDevice, stopDevice, stopPreviews } from "./devices.mjs";
import { PICKER_ICONS } from "./icons.mjs";
import { getSettings, updateSettings } from "./settings.mjs";
import { CURRENT_VERSION, checkForUpdate, installUpdate } from "./updater.mjs";

const uri = "ui://antigravity-devices/preview.html";
const mimeType = "text/html;profile=mcp-app";
const noArgs = { type: "object", properties: {}, additionalProperties: false };
const deviceIdSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", maxLength: 200 } }
};
const resource = { uri, mimeType, name: "Devices" };
const appOnly = { ui: { visibility: ["app"] } };
const modelOnly = { ui: { visibility: ["model"] } };

const baseTools = [
  {
    name: "device_picker",
    description: "Show the local iOS simulators and Android emulators in the Devices side panel.",
    inputSchema: noArgs,
    _meta: {
      ui: { resourceUri: uri, visibility: ["model", "app"] },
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
        agentControl: { type: "boolean" }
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

const agentTools = [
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

function visibleTools() {
  return getSettings().agentControl ? [...baseTools, ...agentTools] : baseTools;
}

function notify(method, params) {
  const payload = params === undefined ? { jsonrpc: "2.0", method } : { jsonrpc: "2.0", method, params };
  process.stdout.write(JSON.stringify(payload) + "\n");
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

async function callTool(name, args) {
  try {
    if (process.platform !== "darwin") throw new Error(unsupportedPlatformMessage);
    switch (name) {
      case "device_picker":
      case "list_devices":
        return result(await listDevices());
      case "open_device":
        if (typeof args?.id !== "string" || args.id.length > 200) throw new Error("Select a device from the list.");
        return result(await openDevice(args.id));
      case "stop_device":
        if (typeof args?.id !== "string" || args.id.length > 200) throw new Error("Select a device from the list.");
        return result(await stopDevice(args.id));
      case "get_settings":
        return result(getSettings());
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
      case "device_open":
        requireAgentControl();
        if (typeof args?.id !== "string" || args.id.length > 200)
          throw new Error("Select a device ID from device_list.");
        return result(await openDevice(args.id, { source: "agent" }));
      case "device_stop":
        requireAgentControl();
        if (typeof args?.id !== "string" || args.id.length > 200)
          throw new Error("Select a device ID from device_list.");
        return result(await stopDevice(args.id));
      case "device_screenshot": {
        requireAgentControl();
        const { device, mimeType: shotMime, data } = await screenshotDevice(args?.id);
        return {
          content: [
            { type: "image", data, mimeType: shotMime },
            { type: "text", text: `Captured screenshot of ${device.name} (${device.id}).` }
          ]
        };
      }
      case "device_open_app": {
        requireAgentControl();
        const out = await deviceOpenApp(args || {});
        return result(out, out.output || `Opened ${out.app} on ${out.device.name}.`);
      }
      case "device_snapshot": {
        requireAgentControl();
        const out = await deviceSnapshot(args || {});
        return result(out, out.snapshot || "(empty snapshot)");
      }
      case "device_act": {
        requireAgentControl();
        const out = await deviceAct(args || {});
        return result(out, out.output || `Performed ${out.action} on ${out.device.name}.`);
      }
      case "device_wait": {
        requireAgentControl();
        const out = await deviceWait(args || {});
        return result(out, out.output || `Wait (${out.mode}) completed on ${out.device.name}.`);
      }
      default:
        throw new Error("Unknown device tool.");
    }
  } catch (error) {
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}

async function respond({ method, params, id }) {
  if (id === undefined) return;
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params?.protocolVersion ?? "2025-11-25",
        capabilities: { resources: {}, tools: { listChanged: true } },
        serverInfo: { name: "antigravity-devices", version: CURRENT_VERSION }
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: visibleTools() };
    case "resources/list":
      return { resources: [resource] };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "prompts/list":
      return { prompts: [] };
    case "resources/read":
      if (params?.uri === uri) {
        return {
          contents: [
            {
              uri,
              mimeType,
              text: readFileSync(new URL("./preview.html", import.meta.url), "utf8")
                .replace("/*__PICKER_ICONS__*/", JSON.stringify(PICKER_ICONS))
                .replaceAll("__APP_VERSION__", CURRENT_VERSION),
              _meta: { ui: { csp: { frameDomains }, prefersBorder: false } }
            }
          ]
        };
      }
      throw Object.assign(new Error("Unknown MCP resource."), { code: -32002 });
    case "tools/call":
      return callTool(params?.name, params?.arguments);
  }
  throw Object.assign(new Error("Unknown MCP method: " + method), { code: -32601 });
}

const input = createInterface({ input: process.stdin });
input.on("line", async (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
    const response = await respond(message);
    if (message.id !== undefined) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: response }) + "\n");
    }
  } catch (error) {
    if (message && message.id === undefined) return;
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: message?.id ?? null,
        error: { code: typeof error?.code === "number" ? error.code : -32603, message: error.message }
      }) + "\n"
    );
  }
});
input.on("close", () => process.exit(0));
process.on("uncaughtException", (error) => {
  console.error("antigravity-devices uncaughtException:", error);
});
process.on("unhandledRejection", (error) => {
  console.error("antigravity-devices unhandledRejection:", error);
});
process.on("exit", stopPreviews);
process.on("SIGTERM", () => process.exit(0));
