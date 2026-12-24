import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { bundleIosClientHtml, bundlePanelHtml } from "../build/bundle-ui.mjs";
import { extractPng, formatAndroidDetail } from "../src/devices/registry.mjs";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const serverPath = fileURLToPath(new URL("../src/server/index.mjs", import.meta.url));

function startMcpServer(configDir) {
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, ANTIGRAVITY_DEVICES_CONFIG_DIR: configDir, ANTIGRAVITY_DEVICES_NO_UPDATE_CHECK: "1" },
    stdio: ["pipe", "pipe", "pipe"]
  });
  const pending = new Map();
  const notifications = [];
  const rl = createInterface({ input: child.stdout });
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    } else if (msg.method) {
      notifications.push(msg);
    }
  });
  let nextId = 1;
  return {
    notifications,
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5_000);
        pending.set(id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    close() {
      rl.close();
      child.kill();
    }
  };
}

test("devices helpers format Android details and extract PNG frames", () => {
  assert.equal(formatAndroidDetail("15", "35"), "Android 15 (API 35)");
  assert.equal(formatAndroidDetail("", "34"), "Android 14 (API 34)");
  assert.equal(formatAndroidDetail("", "99"), "Android API 99");
  assert.equal(formatAndroidDetail("", ""), "Android emulator");

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
  const noisy = Buffer.concat([Buffer.from("warning\n"), sig]);
  assert.deepEqual(extractPng(noisy), sig);
  assert.equal(extractPng(Buffer.from("not a png")), null);
});

test("MCP server handles initialize, tools/list gating, notifications, and error codes", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "ag-mcp-test-"));
  const client = startMcpServer(tempDir);

  try {
    const init = await client.request("initialize", { protocolVersion: "2025-11-25" });
    assert.equal(init.result.serverInfo.name, "antigravity-devices");
    assert.equal(init.result.capabilities.tools.listChanged, true);

    const ping = await client.request("ping");
    assert.deepEqual(ping.result, {});

    // Default: agentControl=true exposes device_* tools
    const listEnabled = await client.request("tools/list");
    const enabledNames = listEnabled.result.tools.map((t) => t.name);
    assert.ok(enabledNames.includes("device_picker"));
    assert.ok(enabledNames.includes("device_list"));
    assert.ok(enabledNames.includes("device_record"));
    assert.ok(enabledNames.includes("device_act"));
    assert.ok(enabledNames.includes("get_agent_events"));
    const eventsTool = listEnabled.result.tools.find((t) => t.name === "get_agent_events");
    assert.deepEqual(eventsTool?._meta?.ui?.visibility, ["app"]);

    const eventsRes = await client.request("tools/call", {
      name: "get_agent_events",
      arguments: { sinceSeq: 0 }
    });
    assert.equal(eventsRes.result.structuredContent.latestSeq, 0);
    assert.deepEqual(eventsRes.result.structuredContent.events, []);

    // Disable agentControl -> notifies tools/list_changed and hides device_* tools
    const updated = await client.request("tools/call", {
      name: "update_settings",
      arguments: { agentControl: false, followAgent: true }
    });
    assert.equal(updated.result.structuredContent.agentControl, false);
    assert.equal(updated.result.structuredContent.followAgent, true);
    assert.ok(client.notifications.some((n) => n.method === "notifications/tools/list_changed"));

    const listDisabled = await client.request("tools/list");
    const disabledNames = listDisabled.result.tools.map((t) => t.name);
    assert.ok(disabledNames.includes("device_picker"));
    assert.ok(!disabledNames.includes("device_list"));
    assert.ok(!disabledNames.includes("device_record"));

    // Calling agent tool while disabled returns isError
    const blocked = await client.request("tools/call", { name: "device_list", arguments: {} });
    assert.equal(blocked.result.isError, true);
    assert.match(blocked.result.content[0].text, /Agent control is disabled/);

    const blockedRecord = await client.request("tools/call", {
      name: "device_record",
      arguments: { id: "ios:test", action: "status" }
    });
    assert.equal(blockedRecord.result.isError, true);
    assert.match(blockedRecord.result.content[0].text, /Agent control is disabled/);

    // Resources list & unknown resource / method error codes
    const resources = await client.request("resources/list");
    assert.equal(resources.result.resources[0].uri, "ui://antigravity-devices/preview.html");

    const badResource = await client.request("resources/read", { uri: "ui://unknown" });
    assert.equal(badResource.error.code, -32002);

    const badMethod = await client.request("nonexistent/method");
    assert.equal(badMethod.error.code, -32601);
  } finally {
    client.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("UI bundler generates self-contained panel HTML and iOS client bundle", async () => {
  const panelHtml = await bundlePanelHtml(rootDir);
  assert.match(panelHtml, /<!doctype html>/i);
  assert.match(panelHtml, /<style>[\s\S]*--ag-bg-fallback:/);
  assert.match(panelHtml, /<script>[\s\S]*ui\/initialize/);
  assert.ok(!panelHtml.includes('href="./styles/picker.css"'));
  assert.ok(!panelHtml.includes('src="./main.js"'));

  const iosHtml = await bundleIosClientHtml(rootDir);
  assert.match(iosHtml, /<style id="ag-ios-compact-style">[\s\S]*--ag-bg-fallback:/);
  assert.match(iosHtml, /<script id="ag-ios-compact-script">[\s\S]*ag-ios-topbar/);
});
