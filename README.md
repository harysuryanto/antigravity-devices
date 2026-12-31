<div align="center">
  <img src="assets/logo.svg" alt="Devices for Antigravity logo" width="88" height="88" />

  # Devices for Antigravity

  **Native-feel, up to 120+ fps iOS simulators and Android emulators inside Antigravity—automatically matching your display's refresh rate for ultra-low touch-to-display latency.**

  [![CI](https://github.com/harysuryanto/antigravity-devices/actions/workflows/ci.yml/badge.svg)](https://github.com/harysuryanto/antigravity-devices/actions/workflows/ci.yml)
  [![Latest Release](https://img.shields.io/github/v/release/harysuryanto/antigravity-devices?include_prereleases&label=release)](https://github.com/harysuryanto/antigravity-devices/releases)
  [![Platform](https://img.shields.io/badge/platform-macOS%20(Apple%20Silicon%20%26%20Intel)-111827)](#prerequisites)
  [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

  **[Landing page →](https://harysuryanto.github.io/antigravity-devices/)**
</div>

<br />

<div align="center">
  <img src="docs/images/hero-demo.gif" alt="Full Antigravity window showing a demo conversation beside the Devices pane as it opens General on iPhone, switches to Pixel 6, and opens Display size and text on Android" width="100%" />
  <p><em>Navigate iPhone Settings, switch to Pixel 6 instantly, and open Android display settings beside the same conversation.</em></p>
</div>

| Up to 120+ fps Hardware Decode | Zero Guest-CPU Tax | 1 ms Flush & `TCP_NODELAY` | Instant Tab Switching |
| :---: | :---: | :---: | :---: |
| `WebCodecs` + `desynchronized` `OffscreenCanvas` | Android `mmap` shared memory + host `libx264` | Zero-probe encoding & unbuffered touch dispatch | Persistent workers & iframes with zero flicker |

---

## Stop Alt-Tabbing Between Windows

When building or testing React Native, Expo, Flutter, Swift, or Kotlin apps with Antigravity, constantly switching between chat, Xcode Simulator, and Android Emulator breaks your flow—and typical embedded previews feel like laggy remote desktops.

**Devices** (`antigravity-devices`) embeds your local simulators and emulators directly into Antigravity’s **Auxiliary Pane** without sacrificing responsiveness:
- **Watch your agent work in real time** as it taps, scrolls, types, and dogfoods your mobile app smoothly at up to 120+ fps (matching your display's refresh rate).
- **Jump in instantly** with responsive mouse/touch input, keyboard typing, rotation, screenshots, and hardware keys—without leaving the conversation window.
- **100% local loopback streaming** over `127.0.0.1` with zero cloud hops and no external hub app required.

---

## Built for Speed: Why It Feels Native

Most embedded device previews rely on slow `adb` screenshot loops, guest-CPU screen recording, or buffered video queues that add noticeable lag. **Devices** eliminates each bottleneck end-to-end:

| Bottleneck | Typical Embedded Previews | Devices for Antigravity |
| --- | --- | --- |
| **Frame capture** | Slow `adb` screenshots or guest-CPU capture | **iOS:** native framebuffer (`serve-sim`) · **Android:** emulator `mmap` shared memory |
| **Encoding lag** | Hardware encoder queues & lookahead buffering | Host `libx264` (`ultrafast`, `zerolatency`, `nobuffer`, **1 ms** trailing access-unit flush) |
| **Rendering** | Main-thread `<img>` / MJPEG repaints | Hardware **WebCodecs** decode straight to a `desynchronized` `OffscreenCanvas` |
| **Input latency** | Buffered shell commands or Nagle-delayed sockets | Direct HID (iOS) / `TCP_NODELAY` gRPC touch dispatch (Android) |
| **Emulator overhead** | Duplicate host window + software rendering | Headless `-no-window -gpu host` (macOS Metal) |
| **Switching devices** | Tear down & reconnect stream every switch | Persistent tab iframes & worker reuse (zero reconnect flicker) |

### Low-Latency Streaming Pipeline

```mermaid
flowchart LR
    subgraph iOS["iOS Simulator (macOS)"]
        IOS_FB["Native Framebuffer"] --> SERVE_SIM["serve-sim (arm64 / x86_64)"]
    end

    subgraph Android["Android Emulator (-no-window -gpu host · Metal)"]
        AND_MMAP["gRPC mmap Shared Memory"] --> X264["Host libx264 (zerolatency · 1 ms flush)"]
        AND_SCRCPY["Fallback: scrcpy (Display FPS)"]
    end

    SERVE_SIM -->|"127.0.0.1"| DECODE["WebCodecs + desynchronized OffscreenCanvas"]
    X264 -->|"127.0.0.1 (auto with ffmpeg)"| DECODE
    AND_SCRCPY -->|"127.0.0.1 (zero extra tools)"| DECODE
    DECODE --> PANEL["Antigravity Devices Pane (Display FPS)"]
```

- **iOS — Native Framebuffer Capture:** Uses universal macOS native binaries (`serve-sim`, `arm64` & `x86_64`) to capture directly from the iOS Simulator framebuffer and inject HID touch/keyboard events with minimal CPU overhead.
- **Android — Dual-Engine 120+ fps Streaming (Built In):**
  1. **Zero-Latency Shared Memory (`mmap`) + Host `libx264` *(automatic when `ffmpeg` is installed)*:** Reads raw frames straight from the Android Emulator’s `mmap` shared memory via its local authenticated gRPC endpoint, encodes H.264 on the host with zero input probing (`-probesize 32 -analyzeduration 0 -fflags nobuffer -flags low_delay`), `-preset ultrafast -tune zerolatency`, and a **1 ms** trailing Annex-B access-unit flush, dispatches touch input immediately over `TCP_NODELAY`, and renders directly to a `desynchronized` `OffscreenCanvas`—keeping video encoding completely off the emulator’s guest CPU.
  2. **120+ fps `scrcpy` + WebCodecs Fallback *(zero extra tools required)*:** When `ffmpeg` isn’t installed, seamlessly falls back to bundled `serve-emu` (`scrcpy` H.264 + `WebCodecs` decoding at up to your **display's refresh rate**), while booting stopped AVDs headless with `-no-window -gpu host` so Android renders on macOS Metal without a duplicate window.

---

## Features

- **iOS + Android in One Panel** — Discover all local Xcode iOS simulators and Android SDK AVDs in a single searchable picker. Boot stopped devices (`Start`), attach to running ones (`Open`), or shut them down (`Stop` / `Stop all`) in one click—with live auto-refresh on panel open, on focus, and while the picker is visible.
- **Auto-Opens During Mobile Tasks** — Ships with a bundled `devices` skill (`skills/devices/SKILL.md`) and a `device_picker` tool, so Antigravity opens the Devices panel and reaches for your simulators and emulators whenever you ask it to run, test, debug, or inspect a mobile app (pairs seamlessly with `agent-device`, `xcrun simctl`, and `adb`).
- **Agent Control for Automation** — An **Agent control** switch in the picker lets agents call `device_list`, `device_open`, `device_stop`, `device_screenshot`, and `device_record` to boot devices, inspect them visually, and record MP4 clips. Enable **Follow agent** to automatically follow the device your agent is acting on, with a persistent violet agent cursor, live action caption, target focus highlight, and active-agent tab indicator. Install `agent-device` to unlock launching apps, UI snapshots, taps, typing, scrolling, and waits (`device_open_app`, `device_snapshot`, `device_act`, `device_wait`). `device_act` also supports `fold` / `unfold` (with optional hinge `angle`) on foldable Android emulators and iPhone Duo simulators. Switch it off to keep previews manual-only.
- **Instant Multi-Device Tabs & Split View** — Keep an iPhone and a Pixel live in persistent tabs and switch with zero reconnect flicker, or pair two devices side-by-side in a Chrome-style **Split View** with a resizable divider, swap, and drag-to-split. Drag tabs to reorder them or middle-click to close one, Chrome-style. Returning to **All devices** or closing a tab never kills your underlying simulator or emulator.
- **Foldable Device Support** — Fold, unfold, and preview **iPhone Duo** (`Closed 0°`, `Book 130°`, `Open 180°`, plus a live `0°–180°` hinge slider) and **Android foldables** (`Closed 0°`, `Book 130°`, `Open 180°` with a GPU WebGL 3D book-fold view and accurate folded touch mapping).
- **Compact Hardware & Dev Controls**
  - **iOS:** Icon-only bottom dock with delayed hover hints (`Home`, `Rotate`, `Fold / Hinge` on iPhone Duo, `Screenshot`, `Record` MP4 to Desktop, `Bezel`, `Inspect`, plus `Reload React Native` and single-instance `Hot reload Flutter`) + top-bar **WebKit Inspector** and **iOS tools** drawer, powered by universal `serve-sim`.
  - **Android:** Icon-only bottom dock with delayed hover hints (`Back`, `Home`, `Recents`, `Virtual Keyboard`, `Rotate`, `Fold / Hinge` on foldables, `Screenshot` with Desktop save & Finder reveal toast, `Record` MP4 to Desktop, `Bezel`, `Power`, plus single-instance `Hot reload Flutter`) + **Android tools** drawer, powered by a dual-engine high-refresh streamer.
- **In-Panel Self-Updater** — Automatically checks GitHub Releases for newer versions and lets you update in one click directly from the Devices picker.
- **Feels Built Into Antigravity** — Synchronizes live with Antigravity Light & Dark Appearance themes, typography, full-stage `contain` scaling, and a clean resolution + live FPS telemetry bar.
- **100% Local & Private** — Preview HTTP and WebSocket streams bind strictly to `127.0.0.1`. Screen contents and tokens are never logged or sent externally.

---

## Screenshots

![Full Antigravity window with the demo conversation and Devices picker showing iOS simulators and Android emulators](docs/images/device-picker.png)

*The picker groups devices by platform and shows which are running or ready to start.*

![Full Antigravity window in Light appearance with iPhone Settings live, iPhone and Pixel tabs, and iOS controls](docs/images/live-preview-tabs.png)

*iPhone Settings is active in Light appearance, with Pixel 6 ready in the next tab.*

![Full Antigravity window in Dark appearance with Android display settings live, iPhone and Pixel tabs, and Android hardware controls](docs/images/live-preview-tabs-dark.png)

*Pixel 6 is active in Dark appearance, with Android hardware controls below the preview.*

| iOS — iPhone Duo (`Closed 0°` + Hinge slider) | iOS — iPhone Duo (`Book 130°` 3D) |
| --- | --- |
| ![iPhone Duo folded at 0° with Hinge angle popover and 0-180° slider](docs/images/fold-ios-duo-closed.png) | ![iPhone Duo unfolded in 3D Book 130° mode with Hinge angle popover](docs/images/fold-ios-duo-book.png) |

| Android — Pixel 9 Pro Fold (`Closed 0°` + Hinge presets) | Android — Pixel 9 Pro Fold (`Book 130°` WebGL 3D) |
| --- | --- |
| ![Pixel 9 Pro Fold folded at 0° with Hinge angle presets popover](docs/images/fold-android-closed.png) | ![Pixel 9 Pro Fold in WebGL 3D Book 130° mode](docs/images/fold-android-book.png) |

*Foldable previews on iPhone Duo and Pixel 9 Pro Fold with native Antigravity Hinge angle controls.*

---

## Install

### Quick Install (macOS)

Download and install the latest release into Antigravity using `agy`:

```sh
curl -fsSL https://github.com/harysuryanto/antigravity-devices/releases/latest/download/antigravity-devices-v0.11.0.tar.gz | tar -xz \
  && agy plugin install ./antigravity-devices \
  && rm -rf ./antigravity-devices
```

*(Or grab the `.tar.gz` / `.zip` archive manually from [GitHub Releases](https://github.com/harysuryanto/antigravity-devices/releases), extract it, and run `agy plugin install ./antigravity-devices`.)*

> [!TIP]
> **Unlock Maximum Android Speed:** Devices works out of the box at up to 120+ fps (matching your display's refresh rate) via bundled `scrcpy` + `WebCodecs`. Install FFmpeg (`brew install ffmpeg`) to automatically enable the zero-latency `mmap` shared-memory + host `libx264` engine—zero configuration required.

### Prerequisites

| Requirement | Notes |
| --- | --- |
| **macOS** | Apple Silicon (`arm64`) or Intel (`x86_64`) |
| **Antigravity App** | Standalone macOS desktop app with the `agy` CLI enabled |
| **Node.js 22+** | Auto-detected across `PATH`, Homebrew, `nvm`, `fnm`, `volta`, `asdf`, and `mise` |
| **Xcode** *(for iOS)* | Xcode + at least one iOS Simulator runtime installed |
| **Android SDK + Bun** *(for Android)* | `adb` (Platform-Tools), `emulator`, at least one AVD, and [Bun](https://bun.sh/) (`~/.bun` or Homebrew) |
| **FFmpeg** *(optional, Android)* | `brew install ffmpeg` enables zero-latency `mmap` gRPC capture + host `libx264` encoding and Android emulator MP4 recording conversion |

---

## Quick Start

1. **Open manually anytime:** In any Antigravity conversation, click **+ → Plugins → Devices** to open the side panel, then click **Open** (running) or **Start** (stopped) next to any simulator or emulator.
2. **Or just ask Antigravity:** Try one of these prompts in chat—the Devices panel will open automatically:
   - *"Open the Devices panel to preview my running iOS simulator"*
   - *"Start an Android emulator and test the login flow of my app"*
   - *"List available iOS simulators and Android emulators"*

---

## Troubleshooting

- **"Node.js 22+ is required" when opening Devices**
  macOS GUI apps launch with a minimal `PATH`. The launcher checks Homebrew, `nvm`, `fnm`, `volta`, `asdf`, and `mise` automatically, or you can point to a custom binary via `ANTIGRAVITY_DEVICES_NODE=/path/to/node`.
- **Android emulators don’t appear in the list**
  Ensure the Android SDK is installed (`~/Library/Android/sdk` or `ANDROID_HOME` / `ANDROID_SDK_ROOT`) and at least one AVD has been created in Android Studio’s Device Manager (`emulator -list-avds`).
- **Agents can’t tap, type, or read the UI**
  Enable **Agent control** in the Devices picker. The `device_open_app`, `device_snapshot`, `device_act`, and `device_wait` tools also require the `agent-device` CLI on `PATH`; `device_list`, `device_open`, `device_stop`, `device_screenshot`, and `device_record` work without it.
- **Updated the plugin, but old UI or server behavior still shows**
  Restart Antigravity by quitting and reopening it.

---

## Develop from Source

Building from source requires [Bun](https://bun.sh/) and Node.js 22+.

```sh
git clone https://github.com/harysuryanto/antigravity-devices.git
cd antigravity-devices

bun install --frozen-lockfile
bun run lint           # Biome format & lint checks
bun run test           # Zero-dependency node:test unit suite
bun run build          # Stages runtime deps, applies patches, bundles UI into dist/plugin
bun run validate       # Runs agy plugin validate --strict dist/plugin
bun run install:local  # Builds, validates, and installs locally into Antigravity
```

To package distributable release archives (`dist/release/*.tar.gz`, `*.zip`, and `SHA256SUMS.txt`):

```sh
bun run package:release
```

### Architecture Overview

The repository is organized by domain under `src/` (`server/`, `devices/ios/`, `devices/android/`, `ui/`, `shared/`), with upstream patches under `patches/`, build & patch tooling under `build/`, and unit tests under `tests/`.

See [CONTRIBUTING.md](CONTRIBUTING.md#architecture--source-map) for the full source map, local verification checklist, and upstream patch workflow (`bun run patch:open` / `bun run patch:save`).

---

## Privacy

Devices runs entirely on your machine: previews stream over `127.0.0.1`, and the plugin collects no telemetry or analytics. Its only network request is the update check, which queries the GitHub Releases API (`api.github.com`) for this repository and, when you choose to update, downloads the release archive from GitHub and verifies its SHA-256 checksum.

---

## License

[MIT](LICENSE) © Hary Suryanto. Bundles [`serve-sim`](https://www.npmjs.com/package/serve-sim), [`serve-emu`](https://www.npmjs.com/package/serve-emu), and the vendored Android gRPC streamer from [`expo-device-hub`](https://www.npmjs.com/package/expo-device-hub) under their respective Apache-2.0 and MIT licenses — see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

*Disclaimer: **Devices for Antigravity** is an independent, community-built open-source plugin and is not affiliated with, endorsed by, or sponsored by Google LLC or Apple Inc. Antigravity, Android, Pixel, Flutter, Apple, iOS, iPhone, and Xcode are trademarks of their respective owners.*
