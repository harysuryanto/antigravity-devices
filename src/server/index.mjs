import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { frameDomains, stopPreviews } from "../devices/registry.mjs";
import { pluginPath } from "../shared/paths.mjs";
import { createToolCaller, PANEL_MIME_TYPE, PANEL_RESOURCE, PANEL_URI, visibleTools } from "./tools.mjs";
import { CURRENT_VERSION } from "./updater.mjs";

function notify(method, params) {
  const payload = params === undefined ? { jsonrpc: "2.0", method } : { jsonrpc: "2.0", method, params };
  process.stdout.write(JSON.stringify(payload) + "\n");
}

const callTool = createToolCaller({ notify });

function readPanelHtml() {
  return readFileSync(pluginPath("src/ui/preview.html"), "utf8").replaceAll("__APP_VERSION__", CURRENT_VERSION);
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
      return { resources: [PANEL_RESOURCE] };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "prompts/list":
      return { prompts: [] };
    case "resources/read":
      if (params?.uri === PANEL_URI) {
        return {
          contents: [
            {
              uri: PANEL_URI,
              mimeType: PANEL_MIME_TYPE,
              text: readPanelHtml(),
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
