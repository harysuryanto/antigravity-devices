---
name: Devices for Antigravity — landing page
description: Marketing site for the Devices plugin. A studio outboard rack seen head-on, rendered in warm aluminium, engraved labels, patch jacks, and one signal-amber lamp.
colors:
  room-light: "#e8e3d9"
  panel-light: "#d8d4ca"
  panel-highlight-light: "#e4e0d7"
  panel-low-light: "#c9c5ba"
  ink-light: "#17181a"
  ink-secondary-light: "#3f4144"
  ink-muted-light: "#56585b"
  seam-light: "#b6b1a5"
  seam-strong-light: "#928c80"
  screen: "#08090b"
  screen-panel: "#1c1e22"
  screen-ink: "#eeeae1"
  screen-ink-secondary: "#b6b2a9"
  screen-ink-muted: "#9c9991"
  signal-amber: "#ec9a1e"
  signal-amber-text-light: "#7d3f00"
  signal-amber-dark: "#ffb340"
  signal-amber-text-dark: "#ffc06a"
  live-light: "#3f7a33"
  live-dark: "#8fc77a"
  room-dark: "#0e0f11"
  panel-dark: "#1e2126"
  panel-highlight-dark: "#282b31"
  panel-low-dark: "#17191d"
  ink-dark: "#f2efe8"
  ink-secondary-dark: "#c3c0b8"
  ink-muted-dark: "#9b9890"
  seam-dark: "#33363c"
  seam-strong-dark: "#4a4d54"
typography:
  display:
    fontFamily: "\"Barlow Condensed\", \"Arial Narrow\", system-ui, sans-serif"
    fontWeight: 700
    sizes: "clamp(2.7rem, 13vw, 3.4rem) / clamp(3.2rem, 6.1vw, 6.6rem)"
    lineHeight: 0.84
    letterSpacing: "-0.004em"
  body:
    fontFamily: "\"Archivo\", system-ui, -apple-system, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.62
  label:
    fontFamily: "\"JetBrains Mono\", ui-monospace, monospace"
    fontSize: "10px"
    fontWeight: 500
    letterSpacing: "0.13em"
  code:
    fontFamily: "\"JetBrains Mono\", ui-monospace, monospace"
    fontSize: "11px"
    lineHeight: 1.6
rounded:
  rack: "14px"
  unit: "3px"
  capture: "6px"
  button: "3px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "18px"
  lg: "26px"
  xl: "48px"
---

# Design System: Devices landing page

This document covers `site/` only. The plugin pane has its own system in the
repository root [DESIGN.md](../DESIGN.md).

## World

The page is one 19-inch outboard rack, viewed head-on. Each section is a rack
unit with a silkscreened strip (`U01 / MAIN OUT`), corner screws, and a status
lamp. The hero is the feed monitor: two patch inputs (`A` iPhone, `B` Pixel)
route one screen into the pane. The rest of the page is the signal chain,
presented as hardware documentation rather than SaaS cards.

Light appearance is a warm anodised aluminium panel in a studio. Dark
appearance is the same rack after hours, with the screens still lit. There is
no appearance switch: the page follows the operating system, so the hardware
stays the same and only the room changes with it.

## Palette

All colour lives in `styles.css` as custom properties on `:root`, overridden
inside `@media (prefers-color-scheme: dark)`. Component overrides follow the
same rule. Key rules:

- Panel text uses `--ink`, `--ink-2`, `--ink-3`; all body sizes clear 4.5:1.
- Amber is an indicator, not a wash: jack rings, the active feed, the period in
  the headline, and the primary action.
- The signal section and footer are always dark screen surfaces; their text
  uses `--screen-*` so contrast survives both themes.
- Selection, caret, scrollbars, and focus rings are themed from the same
  palette.
- `color-scheme: light dark` is declared on `html`, so form controls and
  scrollbars follow the system without script. There is no stored preference
  and no toggle; JS never sets the appearance.

## Typography

- **Display** — Barlow Condensed 700, uppercase, 0.84 line height. Used for the
  H1, section headings, step numbers, and the footer line.
- **Body** — Archivo variable 100–900, 17px / 1.62. Measures stay under 66ch.
- **Data and labels** — JetBrains Mono 400/500. The 9–11px silkscreen scale is
  intentional instrumentation: rack tags, jack labels, telemetry, code, and
  table headers. Interactive controls sit at 10.5–11px minimum; body copy never
  uses the silkscreen scale.

All three faces are self-hosted as subset `woff2` files under
`assets/fonts/`, with `font-display: swap` and preloads for the two faces in the
first viewport.

## Components

- **Rack unit** — border-top seam, deep gutters, corner screws (CSS radial
  gradients), and a 40px label strip.
- **Feed monitor** — dark bezel, two patch jacks with tally LEDs, a live screen
  (`video` for A, still for B), and a bottom readout with feed source and FPS.
  Patching B pauses and hides the video; patching A resumes it. An
  IntersectionObserver pauses playback offscreen.
- **Install field** — terminal header, scrollable command block, copy button
  with clipboard fallback and a toast, plus a direct archive link.
- **Capture frame** — a dark bezel around real product screenshots. The U03 lead
  keeps one capture in both themes so the subject never changes with the room;
  U04's conversation inset is a true light/dark pair of the same moment. The
  hidden variant is warmed after load so a theme change never flashes.
- **Device bay** — two device cards on plate backgrounds, followed by native
  control chips read from the product UI.
- **Signal chain** — six numbered nodes linked by animated packets; the last
  node is amber to mark the pane as the output.

## Motion

One authored moment: a packet travelling the signal path (and the equivalent
dash in the before/after flow). LEDs pulse slowly. Everything else is a short
crossfade or button press. `prefers-reduced-motion` stops the packets, pauses
the demo video on its poster, and removes transitions.

## Layout and responsiveness

- Rack max width 1320px; 48px gutters down to 26px and 18px.
- Hero splits copy and install; below 1120px it becomes one column.
- Device bay is three columns, then two, then one.
- The specification table stacks into labelled blocks below 620px.
- At 360px and below the two monitor jacks stack full-width so neither label
  clips. No horizontal scrolling at 320px, 360px, 390px, 768px, 1024px,
  1280px, or 1440px.

## Accessibility

- Skip link is the first focus stop; sections and `#main` use `scroll-margin-top`
  to clear the sticky top rail.
- All interactive elements are native buttons, links, or `<details>`; jacks
  expose `aria-pressed`; the feed readout is `aria-live="polite"`.
- Focus rings are 2px with a 3px offset, themed for light, dark, and screen
  surfaces.
- The demo video is muted, looping, labelled, and pauses offscreen; its poster
  carries the same information when motion is reduced.
