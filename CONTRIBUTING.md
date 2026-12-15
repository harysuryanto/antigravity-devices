# Contributing to Devices for Antigravity

Thank you for your interest in contributing to **Devices** (`antigravity-devices`)! This guide covers local setup, architecture, patch workflows, and verification expectations.

Please review our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Prerequisites

- **macOS** (Apple Silicon or Intel)
- **Antigravity desktop app** with the `agy` CLI enabled
- **Node.js 22+** and **[Bun](https://bun.sh/)**
- **Xcode** with at least one iOS Simulator runtime *(for iOS testing)*
- **Android SDK** (`adb`, `emulator`, and at least one AVD) *(for Android testing)*
- **FFmpeg** (`brew install ffmpeg`) *(optional, to test the accelerated Android `mmap` + `libx264` streaming path)*

## Local Development Setup

```sh
git clone https://github.com/harysuryanto/antigravity-devices.git
cd antigravity-devices
bun install --frozen-lockfile
```

### Build, Lint, Test, and Validate Locally

```sh
bun run lint           # Biome format + lint check across src/, build/, tests/
bun run format         # Auto-format with Biome
bun run check          # Syntax check all .mjs files + bin/launch-server.sh
bun run test           # Run node:test unit suite (no Xcode/Android SDK required)
bun run build          # Stages runtime deps, applies patches, bundles UI, builds dist/plugin
bun run validate       # Runs agy plugin validate --strict dist/plugin
bun run install:local  # Builds, validates, and installs locally into Antigravity
```

After running `bun run install:local`:
- Reopen **+ → Plugins → Devices** in an Antigravity conversation.
- If you changed the MCP server (`src/server/` or `bin/launch-server.sh`), restart Antigravity by quitting and reopening it.

> [!NOTE]
> Make edits in the source files at the repository root. Treat `dist/plugin`, `dist/release`, `.work/`, and `~/.gemini/config/plugins/antigravity-devices` as generated outputs.

## Architecture & Source Map

| Path | Responsibility |
| --- | --- |
| `plugin.json`, `mcp_config.json` | Plugin manifest and portable MCP server configuration |
| `bin/launch-server.sh` | Portable Node.js 22+ launcher for macOS GUI sessions (`src/server/index.mjs`) |
| `skills/devices/SKILL.md` | Bundled skill teaching agents the device verification loop |
| `src/shared/paths.mjs` | Plugin root resolution, runtime-tool paths, Android SDK/AVD discovery, and INI parsing |
| `src/shared/icons.mjs` | Shared inline SVG icons for the picker and iOS preview dock |
| `src/server/index.mjs` | Stdio MCP JSON-RPC transport, lifecycle cleanup, and panel resource handler |
| `src/server/tools.mjs` | Tool schemas (`device_picker`, panel tools, and `device_*` agent tools) and Agent control gating |
| `src/server/settings.mjs` | Agent control settings persistence and `agent-device` CLI discovery |
| `src/server/updater.mjs` | GitHub Releases version check, SHA-256 verification, and in-panel `agy plugin install` |
| `src/devices/registry.mjs` | Simulator/AVD discovery, booting, loopback port allocation, worker reuse, and screenshots |
| `src/devices/agent-device.mjs` | Tier 2 `device_*` tools (`open_app`, `snapshot`, `act`, `wait`) bridged to `agent-device` |
| `src/devices/flutter.mjs` | Single-instance `flutter run` PID detection and `SIGUSR1` hot reload |
| `src/devices/ios/preview.mjs` | Thin Node HTTP wrapper & `serve-sim` launcher injecting the bundled iOS client overlay |
| `src/devices/ios/client/` | Compact iOS chrome CSS (`compact.css`, importing shared tokens) and client shell JS (`shell.js`) |
| `src/devices/android/preview.mjs` | Dual-engine Android streaming (`mmap` + `libx264` or `serve-emu` fallback) & plugin HTTP API |
| `src/devices/android/fold.mjs` | Foldable hinge detection, `fold`/`unfold`/`hinge-angle0` control, and folded gRPC touch scaling |
| `src/devices/android/skin.mjs` | Android AVD skin `layout` parser and bezel image endpoint resolver |
| `src/ui/` | Modular panel UI (`index.html`, `main.js`, `styles/tokens.css`, `styles/picker.css`, `modules/*.js`), bundled into a single inline `preview.html` at build time |
| `patches/serve-emu/` | Compact Android UI patch applied to pinned `serve-emu@0.1.0` |
| `patches/serve-sim/` | Screenshot filename patch applied to pinned `serve-sim` |
| `patches/expo-device-hub/` | Focused zero-latency gRPC/H.264/scrcpy patches applied to vendored `expo-device-hub` |
| `build/` | Packaging (`package.mjs`), UI bundling (`bundle-ui.mjs`), syntax/dist checks (`check.mjs`), patch helper (`patch-tool.mjs`), and release archiving (`release.mjs`) |
| `tests/` | Zero-dependency `node:test` unit suite covering runtime logic, paths, fold/skin parsing, updater, and MCP server |
| `site/` | Isolated GitHub Pages marketing landing page |

See [AGENTS.md](AGENTS.md) for detailed behavior invariants to preserve.

## Editing Upstream Patches (`serve-emu` / `serve-sim` / `expo-device-hub`)

Never hand-edit unified `.patch` files. Use the built-in patch workspace helper instead:

```sh
# 1. Unpack clean upstream files + apply current patches into .work/serve-emu
bun run patch:open serve-emu          # or: bun run patch:open serve-sim / expo-device-hub

# 2. Edit the real .ts/.tsx/.css/.js files inside .work/<target>/

# 3. Regenerate the unified patch(es) in patches/<target>/
bun run patch:save serve-emu          # or: bun run patch:save serve-sim / expo-device-hub

# 4. Verify the full build applies cleanly
bun run build && bun run validate
```

## Guidelines

- **Branch naming:** Use `<type>/<short-kebab-description>` with lowercase letters and hyphens (for example `feat/android-os-version`, `fix/emulator-boot-timeout`, `refactor/device-discovery`, `docs/branch-naming-convention`, or `chore/bump-deps`).
- **Keep previews local:** HTTP and WebSocket listeners must bind strictly to `127.0.0.1`. Keep tokens and screen contents out of logs, and reserve MCP `stdout` for JSON-RPC (send diagnostics to `stderr`).
- **Preserve multi-device tabs:** Refreshing the picker must preserve open tabs, and closing a tab or restarting the MCP server must leave underlying simulators/emulators running.
- **Keep dependencies and build artifacts out of Git:** Never commit `node_modules/`, `dist/`, or `.work/`.

## Verification Before Opening a PR

1. Run `bun run lint`, `bun run check`, `bun run test`, `bun run build`, `node build/check.mjs --verify-dist`, and `bun run validate` (must pass `agy plugin validate --strict` with 0 errors and 0 warnings).
2. For picker, tab, or lifecycle changes, smoke-test in Antigravity: refresh the list, open a running device on each affected platform, test tap/click input, switch tabs, and verify closing a tab leaves the device running.
3. For Android streaming changes, test both the accelerated (`ffmpeg` present) and fallback (`serve-emu` / `scrcpy`) paths.
4. In your PR description, clearly state which platforms and streaming paths you verified, and include before/after screenshots for UI changes.
