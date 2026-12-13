---
name: Devices for Antigravity — Marketing Landing Page
description: Conversion-focused developer marketing site for Devices for Antigravity, with automatic Light and Dark Appearance synchronization.
colors:
  bg-light: "#fafaf9"
  bg-alt-light: "#f3f4f6"
  surface-light: "#ffffff"
  ink-light: "#111214"
  ink-secondary-light: "#4b5059"
  ink-muted-light: "#686e78"
  border-light: "#e4e6ea"
  accent-light: "#1d4ed8"
  live-light: "#15803d"
  bg-dark: "#0b0c0e"
  bg-alt-dark: "#111317"
  surface-dark: "#15181e"
  ink-dark: "#f3f4f6"
  ink-secondary-dark: "#b4bac4"
  ink-muted-dark: "#8c93a0"
  border-dark: "#242832"
  accent-dark: "#3b82f6"
  live-dark: "#4ade80"
typography:
  display:
    fontFamily: "\"Archivo\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontWeight: 800
    sizes: "clamp(2.25rem, 5.2vw, 3.75rem)"
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  body:
    fontFamily: "\"Archivo\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  code:
    fontFamily: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "13px"
    lineHeight: 1.6
---

# Design System: Devices Marketing Landing Page

This document covers `site/` only. The plugin Auxiliary Pane UI has its own system in the repository root [DESIGN.md](../DESIGN.md).

## Visual Direction

A crisp, conversion-focused macOS developer tool landing page. It pairs high-contrast editorial typography (`Archivo`) and self-hosted `JetBrains Mono` with real product captures, a 1-click install flow above the fold, and automatic OS Light/Dark Appearance support.

## Auto Theme (Light & Dark)

- `color-scheme: light dark` is declared on `:root` so browser surfaces, scrollbars, and native controls match the OS automatically.
- All semantic tokens (`--bg`, `--bg-alt`, `--surface`, `--ink`, `--ink-2`, `--ink-3`, `--border`, `--accent`, `--live`) switch automatically via `@media (prefers-color-scheme: dark)` with zero JavaScript theme flashing.
- Multi-device tab screenshots use `<picture>` with `media="(prefers-color-scheme: dark)"` to swap between `live-ios-light.png` and `live-android-dark.webp`.

## Conversion Architecture

1. **Hero**: Immediate pain-and-promise headline, 1-click copyable `curl` + `agy plugin install` command, trust strip, and interactive media stage (`Live 60 fps Demo`, `Light Mode · iOS`, `Dark Mode · Android`).
2. **Before vs. After**: Direct workflow comparison against window juggling and slow `adb` / remote previews.
3. **Feature Deep-Dive**: Alternating media rows for Unified Picker, Multi-Device Tabs, Compact iOS & Android Controls, and Agent Control (with a clearly labeled screenshot placeholder ready for capture).
4. **Performance Proof**: 3-engine breakdown (`serve-sim`, Android `mmap` + host `libx264`, 60 fps `scrcpy` fallback) and bottleneck comparison table.
5. **Quick Start & Prompts**: 3-step setup, clickable copyable Antigravity prompts, and prerequisites table.
6. **FAQ & Final CTA**: Objection-handling `<details>` accordion and repeated 1-click install command.
