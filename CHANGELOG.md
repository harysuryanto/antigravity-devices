# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.11.0] - 2027-01-01

### Added
- Persistent violet agent cursor, live action caption pill, target focus highlight, and active-agent tab indicator when **Follow agent** is enabled.
- Landing page (`site/`) updates showcasing Split View, Follow agent cursor and action captions with a looping agent-control demo video, MP4 recording, USB Android, and refreshed Open Graph preview (`og-v2.png`).

## [0.10.0] - 2026-12-25

### Added
- Chrome-style **Split View** for device tabs: view two devices side-by-side in a single tab with drag-to-split, an inline picker slot, swap, resizable divider, and separate/close controls.
- MP4 screen recording (`Record` / `Stop` button) on iOS simulators and Android emulators, plus the `device_record` MCP tool (`start`, `stop`, `status`). Android emulator recordings convert to MP4 using `ffmpeg` when installed.
- **Follow agent** toggle in the picker to automatically follow devices as an agent interacts with them, with touch press animation feedback.
- Custom Android touch cursor on the preview canvas.

### Fixed
- Prevent iOS `dtuhidd` startup race conditions and stuck touches, and add automatic HID client recovery after `backboardd` restarts.
- Preserve iOS simulator keyboard focus across plugin chrome, tab switches, and the preview iframe.

## [0.9.0] - 2026-12-18

### Added
- Portrait/landscape rotation toggle with dynamic icon and linear rotation transition.
- Full picker chrome with 1:1 loading skeletons while devices load, plus `Escape` to unfocus the search field.

### Changed
- Cut preview time-to-first-frame, tab-switch, and MCP tool latency; pool Android mmap frame buffers, throttle iOS static MJPEG resends, and refresh `maxFps` in the background.

### Fixed
- Fix Android landscape orientation handling during rotation.
- Prevent white flash on initial dark mode panel load.
- Add PNG and ICO favicons to `site/` for Google Search.

## [0.8.0] - 2026-12-17

### Added
- Physical Android device support over ADB with stay-awake and screen-off during scrcpy preview, plus automatic stop on idle.
- Foldable device support for Android emulators (fold/unfold, hinge angle presets, WebGL 3D book-fold renderer) and iOS iPhone Duo (fold/unfold popover, hinge slider), including `device_act` support.
- Optional hardware usage metrics (CPU and memory) in the device picker and active tabs.
- Device-based screenshot filenames with local timestamps.
- Modular `src/` layout, build-time UI bundling, `node:test` unit suite, Biome linting, and OSS contributor governance/patch tooling.

### Changed
- Match Android max streaming frame rate to the monitor refresh rate (up to 120+ fps).

### Fixed
- Scope UI busy state per device instead of locking all controls.

## [0.7.2] - 2026-12-14

### Added
- Display the current plugin version in the device picker footer.
- Marketing landing page in `site/`, published to GitHub Pages by `.github/workflows/pages.yml`: light and dark appearances that follow the system setting, real product captures, an interactive Devices pane demo, and the one-line install command with copy-to-clipboard.

### Fixed
- Pass a safe working directory (`cwd`) when spawning `agent-device` so agent control commands don't fail when the host process inherits a restricted or missing directory.

## [0.7.1] - 2026-12-13

### Fixed
- Remove `runtime-tools/node_modules/.bin` symlinks during packaging. `bun install` creates `.bin` symlinks with absolute staging paths from the CI runner (`/Users/runner/work/...`), which caused `agy plugin install` and the in-panel updater to fail with `lstat /Users/runner: no such file or directory` on user machines.

## [0.7.0] - 2026-12-13

### Added
- **Agent control** switch in the picker (on by default) plus model-only `device_list`, `device_open`, `device_stop`, and `device_screenshot` MCP tools, with `device_open_app`, `device_snapshot`, `device_act`, and `device_wait` when the `agent-device` CLI is installed.
- Android AVD device frame and bezel toggle in the preview toolbar.
- Middle-click a device tab to close it, like browser tabs.
- Drag device tabs left or right to reorder them, like tabs in Chrome or VS Code.
- Light and dark theme-adaptive plugin logo via `prefers-color-scheme`.
- GitHub and feedback links in the picker footer.

### Changed
- Closing the active device tab (via `×` or middle-click) now activates the neighboring tab — right first, then left — instead of returning to the picker, matching Chrome. Closing the last tab still returns to the picker.
- Renamed the entry point tool from `open_devices` to `device_picker`, and replaced the bundled `rules/AGENTS.md` with the `skills/devices/SKILL.md` skill.
- Opening or stopping a device from an agent now syncs its tab in the panel.
- The picker refreshes while visible and coalesces concurrent device queries.
- Simplified running status display and removed preview status dots and picker header status text.

### Fixed
- Reattach the preview stream when restoring device tabs after an MCP server restart.
- Strip multi-display `screencap` warning lines from Android screenshots.

## [0.6.0] - 2026-12-02

### Added
- Per-device **Stop** button and **Stop all** toolbar action for running iOS simulators and Android emulators, waiting cleanly for emulator exit.
- In-panel GitHub release update check with one-click update.
- Android **Rotate** button (`adb emu rotate`, counter-clockwise) and **Screenshot** button that saves directly to Desktop with an iOS-style thumbnail toast and click-to-reveal in Finder.
- Android **Virtual keyboard** toggle (`show_ime_with_hard_keyboard`) with automatic fallback from headless test IMEs back to Gboard/LatinIME.
- Single-instance **Hot reload Flutter** (`SIGUSR1`) button on both iOS and Android, shown only when exactly one `flutter run` process is active.
- Content-width bordered bottom stage button bar with bottom inset, icon-only controls, and delayed native-themed hover hints.
- Contributor guidelines, issue/PR templates, and security policy.

### Changed
- Reversed rotation direction to counter-clockwise on both iOS (single-step over HID WebSocket without flicker) and Android.
- Moved Android's **Power** button to the rightmost position in the stage button bar.
- Replaced the iOS section phone icon with an outline Apple logo and extracted shared SVG icons into `scripts/icons.mjs`.
- Auto-refresh the device list on panel open and visibility change instead of displaying stale cached state.

### Removed
- Redundant "Tabbed" badge on device rows and blinking green status dot on tab titles.

### Fixed
- iOS simulator keyboard input on Xcode 27 by clearing `com.apple.coredevice.dtuhidd.active` shadowing on startup and focusing the preview iframe on canvas click.
- MCP stdio server reliability by handling optional `resources/templates/list` and `prompts/list` discovery requests, returning standard JSON-RPC error codes, and guarding against uncaught exceptions.

## [0.5.0] - 2026-11-28

### Added
- Initial public release of **Devices for Antigravity** (`antigravity-devices`) for macOS.
- Unified iOS Simulator (`serve-sim`) and Android Emulator (`serve-emu` + bundled `expo-device-hub` gRPC `mmap` + host `libx264` 60 fps streamer) preview in Antigravity's Auxiliary Pane.
- Persistent multi-device tabs with zero-flicker switching, full-stage `contain` scaling, live resolution/FPS telemetry, and live Light/Dark theme sync.
- Portable Node.js 22+ launcher, bundled `rules/AGENTS.md` auto-open rule, and automated release archive packaging (`tar.gz`, `zip`, `SHA256SUMS.txt`).

[Unreleased]: https://github.com/harysuryanto/antigravity-devices/compare/v0.11.0...HEAD
[0.11.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.7.2...v0.8.0
[0.7.2]: https://github.com/harysuryanto/antigravity-devices/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/harysuryanto/antigravity-devices/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/harysuryanto/antigravity-devices/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/harysuryanto/antigravity-devices/releases/tag/v0.5.0
