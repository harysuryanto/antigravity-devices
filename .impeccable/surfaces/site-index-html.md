---
version: 1
slug: "site-index-html"
primary_target: "site/index.html"
related_targets: []
---

# Landing page — site/index.html

Mode: Persuade. New surface (the project has no website); the product is the existing macOS Antigravity plugin.

## Audience and job

macOS developers running React Native, Expo, Flutter, Swift or Kotlin apps inside the standalone Antigravity desktop app. They already switch windows dozens of times a session to watch an agent test a mobile app. The page must make the plugin legible in one viewport, prove the pane with real captures, and hand them a working install command before they scroll to the bottom.

Primary action: copy/run the release install one-liner. Secondary: download the release archive, open the repository.

## Proof and content

Real product captures (`docs/images/device-picker.png`, `live-preview-tabs.png`, `live-preview-tabs-dark.png`, `hero-demo.gif`), README facts only (60 fps, 1 ms flush, `TCP_NODELAY`, `127.0.0.1`, Node 22+, macOS arm64/x86_64, ffmpeg optional, MIT), `plugin.json` version 0.7.1, real GitHub release URL. No invented benchmarks, testimonials, customer logos or productivity numbers. Anything illustrative is labelled.

## Constraints

Static files only, no build step, must serve from a GitHub Pages project subpath (`/antigravity-devices/`), so every asset path is relative. Light and dark appearances, both verified. Keyboard, reduced motion, semantic landmarks, 4.5:1 body contrast. Self-hosted fonts.

## Direction

## Direction contract

THESIS: The product is an outboard rack: one wide monitor feed over a brushed control panel, and every section is another rack unit in the same bay. It refuses the centred headline + row-of-cards landing template.

OWN-WORLD: Brushed aluminium panels, black anodised night mode, engraved condensed caps, 1/4-inch jack sockets with chrome rings, tally lamps, one signal-amber accent, mono measurement type, screws, seams and rack rails numbered per unit.

STORY: This pane belongs in your workflow's rack: both platforms on one monitor, local and fast. The visitor sees the real pane, believes the local-loopback claim, and patches it in with one command.

FIRST VIEWPORT: A full-width rack bay. Top rail: wordmark, in-page links, GitHub, amber PATCH IN. The page follows the system appearance; there is no switch. Under it a wide monitor showing the real Pane demo, framed by an engraved status strip (LIVE FEED · 60 FPS · 127.0.0.1) and an amber tally. Below the monitor, one control panel holds the two-line condensed headline, a two-sentence offer, the install command with copy and the amber PATCH IN button, requirement chips, and two jack sockets labelled iPhone 17 Pro / Pixel 6 that repatch the monitor feed.

FORM: Grounded candidate 7 of 7, the studio patch bay / outboard rack. seed:204ce0409655a5dc

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

BUILD PATH: code-led. The run is unattended; the comp and plate approval gates have no reviewer, so ambition is carried by the FIRST VIEWPORT contract, the named jack-repatch interaction, and the signal-path animation. Recorded here, not served.

## Memorable moment

Choosing a jack repatches the monitor: the socket latches, its tally lights, the engraved source label changes, and the feed crossfades to that platform's real capture. The signal-path unit animates one packet of light along both capture chains into WebCodecs.

## Unresolved

Screenshot captures were produced by the author on a 1597×959 window; a future pass can replace the Android dark still with a matching light/dark pair. The site has no domain, so canonical/OG URLs use the GitHub Pages project URL.
