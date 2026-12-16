# AGENTS.md

## Scope

Devices (`antigravity-devices`) is a local MCP App for the standalone Antigravity desktop app on macOS. Open it from **+ → Plugins → Devices** in a conversation. The plugin ID is `antigravity-devices` and the primary entry point tool is `device_picker`.

Make changes in this checkout. Treat `dist/plugin`, `.work/`, the installed copy at `~/.gemini/config/plugins/antigravity-devices`, and other apps' managed files as build outputs or reference material. Keep generated bundles, dependencies, and machine-specific configuration out of version control.

Name branches `<type>/<short-kebab-description>` using lowercase letters and hyphens (`feat/`, `fix/`, `refactor/`, `docs/`, `chore/`), matching [CONTRIBUTING.md](CONTRIBUTING.md).

## Source layout

See [CONTRIBUTING.md](CONTRIBUTING.md#architecture--source-map) for the canonical source map. Key entrypoints:

- `src/server/` — Stdio MCP server (`index.mjs`), tool schemas & Agent control gating (`tools.mjs`), settings (`settings.mjs`), and GitHub release self-updater (`updater.mjs`).
- `src/devices/` — Device registry & lifecycle (`registry.mjs`), Tier 2 `agent-device` bridge (`agent-device.mjs`), Flutter hot reload (`flutter.mjs`), iOS wrapper + client overlay (`ios/`), and Android dual-engine streamer, foldable, and skin modules (`android/`).
- `src/ui/` — Modular panel HTML, shared Light/Dark CSS tokens (`styles/tokens.css`), and ES modules (`modules/`), bundled into a single inline `preview.html` by `build/bundle-ui.mjs`.
- `src/shared/` — Shared plugin/SDK path helpers (`paths.mjs`), screenshot filename helper (`screenshot-name.mjs`), and SVG icon registry (`icons.mjs`).
- `patches/` — Upstream patches for `serve-emu`, `serve-sim`, and `expo-device-hub` (edit via `bun run patch:open` / `bun run patch:save`, never hand-edit raw diffs). Whenever you modify a patch or add/change bundled third-party dependencies, update [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) to keep the Apache-2.0 §4(b) modification summaries and notices accurate.
- `build/` & `tests/` — Packaging, UI bundling, syntax/layout checks, release archiving, and `node:test` unit suite.

## Behavior to preserve

- Start on the device picker with iOS and Android in separate groups. Offer **Open** for running devices and **Start** for stopped devices. Refreshing the list should preserve open tabs.
- Keep multiple devices available as tabs with a single active preview. **All devices** returns to the picker without closing tabs. Closing a tab or restarting the MCP server should leave the underlying simulator or emulator running.
- Keep the Android preview compact. Leave hardware controls visible and group additional controls under **Android tools**. Keep both Android streaming paths on the same packaged UI.
- Keep preview HTTP and WebSocket listeners on `127.0.0.1`. Update the MCP iframe allowlist with any preview port changes. Preserve device ID checks, same-device preview reuse, and the streaming backend's HTTP and WebSocket guards. The accelerated Android path reuses an existing authenticated emulator gRPC endpoint.
- Reserve MCP stdout for JSON-RPC and send diagnostics to stderr. Keep authentication tokens and screen contents out of logs.

## Build and verify

See [README.md](README.md) for prerequisites. Run the following from the repository root after changes to the runtime, UI, packaging, or manifest.

```sh
bun install --frozen-lockfile
bun run lint
bun run check
bun run test
bun run build
node build/check.mjs --verify-dist
bun run validate
```

`bun run validate` checks `dist/plugin` using `agy plugin validate --strict`. For a desktop smoke test, `bun run install:local` rebuilds, validates, and installs the package. Restart Antigravity by quitting and reopening it after installation.

- For changes to the picker or device lifecycle, open Devices from the Antigravity conversation menu, refresh the list, open a running device on each affected platform, and try a tap or click inside the preview. For tab changes, switch between devices and confirm that closing a tab leaves its device running. If boot behavior changed, also test **Start** with a stopped test device.
- For Android streaming changes, check the accelerated and fallback paths. For performance comparisons, repeat the same moving workload on the same emulator and distinguish stream FPS from touch-to-display latency.
- Report which platforms and paths were verified. For documentation-only changes, check links and commands against the source.
