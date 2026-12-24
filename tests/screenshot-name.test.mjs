import assert from "node:assert/strict";
import test from "node:test";
import { recordingFileName, screenshotFileName } from "../src/shared/screenshot-name.mjs";

test("screenshotFileName uses a hyphenated device name and local second timestamp", () => {
  const date = new Date(2026, 0, 31, 23, 59, 42);
  assert.equal(screenshotFileName("Pixel_9_Pro_Fold", date), "Pixel-9-Pro-Fold-2026-01-31-23-59-42.png");
  assert.equal(screenshotFileName("iPhone Duo", date), "iPhone-Duo-2026-01-31-23-59-42.png");
});

test("screenshotFileName falls back to Device for an empty name", () => {
  const date = new Date(2026, 0, 31, 23, 59, 0);
  assert.equal(screenshotFileName("  ", date), "Device-2026-01-31-23-59-00.png");
});

test("recordingFileName uses a hyphenated device name and mp4 extension", () => {
  const date = new Date(2026, 0, 31, 23, 59, 42);
  assert.equal(recordingFileName("Pixel_9_Pro_Fold", date), "Pixel-9-Pro-Fold-2026-01-31-23-59-42.mp4");
  assert.equal(recordingFileName("iPhone Duo", date), "iPhone-Duo-2026-01-31-23-59-42.mp4");
  assert.equal(recordingFileName("  ", date), "Device-2026-01-31-23-59-42.mp4");
});
