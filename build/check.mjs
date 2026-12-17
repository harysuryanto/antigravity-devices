import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const verifyDist = process.argv.includes("--verify-dist");

function collectFiles(dir, extension) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(full, extension));
    } else if (entry.endsWith(extension)) {
      results.push(full);
    }
  }
  return results.sort();
}

function checkSyntax() {
  execFileSync("/bin/sh", ["-n", join(root, "bin/launch-server.sh")], { stdio: "inherit" });
  const dirs = ["src", "scripts", "build", "tests"];
  const mjsFiles = dirs.flatMap((dir) => collectFiles(join(root, dir), ".mjs"));
  if (mjsFiles.length === 0) {
    throw new Error("No .mjs files found to syntax-check.");
  }
  for (const file of mjsFiles) {
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
  }
  console.log(`Syntax check passed (${mjsFiles.length} .mjs files + bin/launch-server.sh).`);
}

function checkDistPackage() {
  const distPlugin = join(root, "dist/plugin");
  const usesSrc = existsSync(join(root, "src/server/index.mjs"));
  const required = [
    "plugin.json",
    "mcp_config.json",
    "README.md",
    "LICENSE",
    "THIRD_PARTY_LICENSES.md",
    "bin/launch-server.sh",
    "assets/logo.svg",
    "skills/devices/SKILL.md",
    "runtime-tools/accelerated-serve-emu/dist/server.js",
    ...(usesSrc
      ? [
          "src/server/index.mjs",
          "src/server/tools.mjs",
          "src/server/settings.mjs",
          "src/server/updater.mjs",
          "src/shared/paths.mjs",
          "src/shared/display-fps.mjs",
          "src/shared/icons.mjs",
          "src/devices/registry.mjs",
          "src/devices/agent-device.mjs",
          "src/devices/flutter.mjs",
          "src/devices/ios/preview.mjs",
          "src/devices/ios/client.bundle.html",
          "src/devices/android/preview.mjs",
          "src/devices/android/fold.mjs",
          "src/devices/android/skin.mjs",
          "src/ui/preview.html"
        ]
      : [
          "scripts/server.mjs",
          "scripts/devices.mjs",
          "scripts/settings.mjs",
          "scripts/agent-device.mjs",
          "scripts/ios-preview.mjs",
          "scripts/android-preview.mjs",
          "scripts/android-fold.mjs",
          "scripts/android-skin.mjs",
          "scripts/flutter.mjs",
          "scripts/icons.mjs",
          "scripts/updater.mjs",
          "scripts/preview.html"
        ])
  ];

  for (const rel of required) {
    const full = join(distPlugin, rel);
    if (!existsSync(full)) {
      throw new Error(`Missing build artifact: dist/plugin/${rel}`);
    }
  }

  accessSync(join(distPlugin, "bin/launch-server.sh"), constants.X_OK);

  const plugin = JSON.parse(readFileSync(join(distPlugin, "plugin.json"), "utf8"));
  if (plugin.name !== "antigravity-devices") {
    throw new Error(`Unexpected plugin name: ${plugin.name}`);
  }
  const mcp = JSON.parse(readFileSync(join(distPlugin, "mcp_config.json"), "utf8"));
  if (mcp.mcpServers?.preview?.command !== "/bin/sh") {
    throw new Error("mcp_config.json must stay portable (expected /bin/sh)");
  }

  console.log(`Package layout verified for ${plugin.name} v${plugin.version}.`);
}

if (verifyDist) {
  checkDistPackage();
} else {
  checkSyntax();
}
