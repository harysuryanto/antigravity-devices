import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { writeUiBundles } from "./bundle-ui.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit" });

function applyPatches(patchDir, targetDir) {
  const patches = readdirSync(patchDir)
    .filter((file) => file.endsWith(".patch"))
    .sort();
  if (patches.length === 0) {
    throw new Error(`No .patch files found in ${patchDir}`);
  }
  for (const patchFile of patches) {
    run("patch", ["-p1", "-i", join(patchDir, patchFile)], targetDir);
  }
}

mkdirSync(dist, { recursive: true });
const stage = mkdtempSync(join(dist, "package-"));

try {
  const runtime = join(stage, "runtime-tools");
  mkdirSync(runtime);
  for (const file of ["package.json", "bun.lock"]) cpSync(join(root, file), join(runtime, file));
  run("bun", ["install", "--production", "--frozen-lockfile", "--ignore-scripts"], runtime);
  // Remove .bin symlinks created with absolute staging paths so packaged archives stay portable.
  rmSync(join(runtime, "node_modules/.bin"), { recursive: true, force: true });

  const serveEmu = join(runtime, "node_modules/serve-emu");
  applyPatches(join(root, "patches/serve-emu"), serveEmu);
  const serveSim = join(runtime, "node_modules/serve-sim");
  applyPatches(join(root, "patches/serve-sim"), serveSim);
  run(
    process.execPath,
    [
      join(root, "node_modules/vite/bin/vite.js"),
      "build",
      join(serveEmu, "src/ui"),
      "--config",
      join(root, "build/vite.config.mjs")
    ],
    root
  );

  const accelerated = join(runtime, "accelerated-serve-emu");
  cpSync(join(root, "node_modules/expo-device-hub/vendor/serve-emu"), accelerated, { recursive: true });
  if (existsSync(join(serveEmu, "vendor"))) {
    cpSync(join(serveEmu, "vendor"), join(accelerated, "vendor"), { recursive: true });
  }
  applyPatches(join(root, "patches/expo-device-hub"), accelerated);

  cpSync(join(root, "bin"), join(stage, "bin"), { recursive: true });
  chmodSync(join(stage, "bin/launch-server.sh"), 0o755);

  const srcRoot = join(root, "src");
  cpSync(srcRoot, join(stage, "src"), {
    recursive: true,
    filter: (sourcePath) => {
      const rel = relative(srcRoot, sourcePath).replaceAll("\\", "/");
      if (!rel) return true;
      if (rel === "ui" || rel.startsWith("ui/")) return false;
      if (rel === "devices/ios/client" || rel.startsWith("devices/ios/client/")) return false;
      return true;
    }
  });
  await writeUiBundles({ root, stageDir: stage });

  cpSync(join(root, "skills"), join(stage, "skills"), { recursive: true });
  cpSync(join(root, "assets"), join(stage, "assets"), { recursive: true });
  cpSync(join(root, "docs", "images"), join(stage, "docs", "images"), { recursive: true });
  for (const file of ["plugin.json", "mcp_config.json", "README.md", "LICENSE", "THIRD_PARTY_LICENSES.md"]) {
    cpSync(join(root, file), join(stage, file));
  }

  const output = join(dist, "plugin");
  rmSync(output, { recursive: true, force: true });
  renameSync(stage, output);
  console.log("Built dist/plugin");
} finally {
  rmSync(stage, { recursive: true, force: true });
}
