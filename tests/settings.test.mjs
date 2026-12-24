import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getSettings, updateSettings } from "../src/server/settings.mjs";

test("settings default to agentControl=true and persist updates atomically", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "ag-settings-test-"));
  const previous = process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR;
  process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR = tempDir;

  try {
    assert.equal(getSettings().agentControl, true);
    assert.equal(getSettings().showMetrics, false);
    assert.equal(getSettings().followAgent, true);

    const disabled = updateSettings({ agentControl: false });
    assert.equal(disabled.agentControl, false);
    assert.equal(getSettings().agentControl, false);

    const persisted = JSON.parse(readFileSync(join(tempDir, "settings.json"), "utf8"));
    assert.deepEqual(persisted, { agentControl: false, showMetrics: false, followAgent: true });

    const enabled = updateSettings({ agentControl: true, showMetrics: true, followAgent: false });
    assert.equal(enabled.agentControl, true);
    assert.equal(enabled.showMetrics, true);
    assert.equal(enabled.followAgent, false);
    assert.equal(getSettings().showMetrics, true);
    assert.equal(getSettings().followAgent, false);
  } finally {
    if (previous === undefined) delete process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR;
    else process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR = previous;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("settings reject invalid updates and recover from corrupt JSON", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "ag-settings-corrupt-"));
  const previous = process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR;
  process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR = tempDir;

  try {
    writeFileSync(join(tempDir, "settings.json"), "{invalid json");
    assert.equal(getSettings().agentControl, true);

    assert.throws(() => updateSettings(null), /Invalid settings update/);
    assert.throws(() => updateSettings({ agentControl: "yes" }), /must be a boolean/);
    assert.throws(() => updateSettings({ showMetrics: 1 }), /must be a boolean/);
    assert.throws(() => updateSettings({ followAgent: "true" }), /must be a boolean/);
  } finally {
    if (previous === undefined) delete process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR;
    else process.env.ANTIGRAVITY_DEVICES_CONFIG_DIR = previous;
    rmSync(tempDir, { recursive: true, force: true });
  }
});
