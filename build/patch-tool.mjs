import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const workRoot = join(root, ".work");

const TARGETS = {
  "serve-emu": {
    sourceDir: join(root, "node_modules/serve-emu"),
    patchDir: join(root, "patches/serve-emu"),
    workDir: join(workRoot, "serve-emu"),
    saveFiles: [{ patch: "compact-ui.patch", paths: [] }]
  },
  "expo-device-hub": {
    sourceDir: join(root, "node_modules/expo-device-hub/vendor/serve-emu"),
    patchDir: join(root, "patches/expo-device-hub"),
    workDir: join(workRoot, "expo-device-hub"),
    saveFiles: [
      { patch: "01-grpc-pacing-and-fold-touch.patch", paths: ["dist/grpc-session.js"] },
      { patch: "02-h264-zerolatency-flush.patch", paths: ["dist/h264-encoder.js"] },
      { patch: "03-scrcpy-nodelay.patch", paths: ["dist/scrcpy.js"] },
      { patch: "04-high-refresh-fps.patch", paths: ["dist/stream-settings.js"] },
      { patch: "05-mmap-frame-buffer-pool.patch", paths: ["dist/grpc-mmap.js"] }
    ]
  },
  "serve-sim": {
    sourceDir: join(root, "node_modules/serve-sim"),
    patchDir: join(root, "patches/serve-sim"),
    workDir: join(workRoot, "serve-sim"),
    saveFiles: [{ patch: "screenshot-filename.patch", paths: ["dist/serve-sim.js"] }]
  }
};

function usage() {
  console.error("Usage: node build/patch-tool.mjs <open|save> <serve-emu|expo-device-hub|serve-sim>");
  process.exit(1);
}

const [action, targetName] = process.argv.slice(2);
const target = TARGETS[targetName];
if (!target || (action !== "open" && action !== "save")) {
  usage();
}

function run(command, args, cwd, capture = false) {
  return execFileSync(command, args, {
    cwd,
    encoding: capture ? "utf8" : undefined,
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit"
  });
}

if (action === "open") {
  if (!existsSync(target.sourceDir)) {
    throw new Error(`Missing upstream dependency at ${target.sourceDir}. Run bun install --frozen-lockfile first.`);
  }
  rmSync(target.workDir, { recursive: true, force: true });
  mkdirSync(workRoot, { recursive: true });
  cpSync(target.sourceDir, target.workDir, { recursive: true });

  run("git", ["init", "-q"], target.workDir);
  run("git", ["config", "user.email", "patch-tool@local"], target.workDir);
  run("git", ["config", "user.name", "Patch Tool"], target.workDir);
  run("git", ["add", "-A"], target.workDir);
  run("git", ["commit", "-q", "-m", `baseline: ${targetName}`], target.workDir);

  const patches = readdirSync(target.patchDir)
    .filter((file) => file.endsWith(".patch"))
    .sort();
  for (const patchFile of patches) {
    run("patch", ["-p1", "-i", join(target.patchDir, patchFile)], target.workDir);
  }

  console.log(
    `Opened editable ${targetName} workspace in .work/${targetName}\n` +
      `Edit files there, then run: bun run patch:save ${targetName}`
  );
}

if (action === "save") {
  if (!existsSync(join(target.workDir, ".git"))) {
    throw new Error(`Workspace .work/${targetName} is not initialized. Run: bun run patch:open ${targetName}`);
  }
  const changed = run("git", ["diff", "--name-only"], target.workDir, true)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (target.saveFiles.length === 1 && target.saveFiles[0].paths.length === 0) {
    const diff = run("git", ["diff"], target.workDir, true);
    if (!diff.trim()) {
      throw new Error(`No changes found in .work/${targetName}.`);
    }
    const outPath = join(target.patchDir, target.saveFiles[0].patch);
    writeFileSync(outPath, diff);
    console.log(`Updated ${outPath} (${changed.length} files).`);
  } else {
    const mapped = new Set(target.saveFiles.flatMap((entry) => entry.paths));
    const unmapped = changed.filter((file) => !mapped.has(file));
    if (unmapped.length > 0) {
      throw new Error(
        `Unmapped modified files in .work/${targetName}: ${unmapped.join(", ")}. Add them to build/patch-tool.mjs.`
      );
    }
    for (const entry of target.saveFiles) {
      const diff = run("git", ["diff", "--", ...entry.paths], target.workDir, true);
      if (!diff.trim()) {
        throw new Error(`Expected non-empty diff for ${entry.patch} (${entry.paths.join(", ")}).`);
      }
      const outPath = join(target.patchDir, entry.patch);
      writeFileSync(outPath, diff);
      console.log(`Updated ${outPath}.`);
    }
  }
}
