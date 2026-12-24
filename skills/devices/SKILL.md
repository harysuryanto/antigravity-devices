---
name: devices
description: Use when testing, running, inspecting, debugging, or verifying a mobile app on a local iOS simulator or Android emulator with the Devices MCP tools (device_list, device_open, device_screenshot, device_record, device_open_app, device_snapshot, device_act, device_wait).
---

# Mobile Device Verification Loop

Use the `antigravity-devices` MCP tools to inspect and verify mobile apps on local iOS simulators and Android emulators.

## Workflow

1. **Discover & boot a device:**
   - Call `device_list` to find available iOS simulators and Android emulators and their IDs (`ios:<udid>`, `avd:<name>`, `android:<serial>`).
   - Call `device_picker` so the live Devices side panel opens beside the conversation, and call `device_open` with the target `id` to boot it (if stopped) and open its tab.

2. **Launch & inspect:**
   - Call `device_open_app` with `id` and the app bundle ID, package name, or deep-link URL to bring the app to the foreground and capture the initial UI snapshot.
   - Or call `device_snapshot` (`interactive: true` by default) to read the current accessibility tree and `@refs` (e.g. `@e12`).

3. **Act & settle:**
   - Call `device_act` with `action` (`press`, `click`, `fill`, `longpress`, `scroll`, `back`, `home`, or `fold`/`unfold` on foldable Android emulators and iPhone Duo simulators).
   - Prefer exact `@refs` copied byte-for-byte from the latest snapshot, then `label`/`id` selectors.
   - For off-screen targets, use `action: "scroll"` with `direction` and `until` rather than repeated blind scrolls.
   - Leave `settle: true` (default) so the UI finishes transitioning before returning.

4. **Wait & verify:**
   - When an action triggers async loading or navigation, call `device_wait` with `mode: "stable"`, `mode: "text"`, or `mode: "absent"` instead of sleeping.
   - Verify expected UI state with `device_snapshot`, and call `device_screenshot` for visual checks (layout, styling, images) or whenever accessibility refs are sparse.
   - To capture motion, animations, or a multi-step flow as video, call `device_record` with `action: "start"` before acting and `action: "stop"` when done (saved as `.mp4` to `~/Desktop`). Use `action: "status"` to check whether a device is currently recording.

## Handling disabled or missing tools

- If `device_*` tools are unavailable or return an error saying **Agent control** is disabled, let the user know they can enable **Agent control** in the Devices panel.
- If a Tier 2 tool (`device_open_app`, `device_snapshot`, `device_act`, `device_wait`) reports that `agent-device` is not installed, Tier 1 tools (`device_list`, `device_open`, `device_stop`, `device_screenshot`, `device_record`) still work.
- Leave simulators and emulators running when done unless the user explicitly asks to stop them with `device_stop`.
