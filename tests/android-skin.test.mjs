import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractLayoutGeometry, parseSkinLayout } from "../src/devices/android/skin.mjs";

const SAMPLE_LAYOUT = `
# Pixel sample layout
parts {
  device {
    display {
      width 1080
      height 2400
      x 0
      y 0
    }
  }
  portrait {
    background {
      image "back.webp"
    }
    foreground {
      mask "mask.webp"
    }
  }
}

layouts {
  portrait {
    width 1200
    height 2580
    part1 {
      name portrait
      x 0
      y 0
    }
    part2 {
      name device
      x 60
      y 90
    }
  }
}
`;

test("parseSkinLayout parses nested blocks, comments, and quoted values", () => {
  const parsed = parseSkinLayout(SAMPLE_LAYOUT);
  assert.equal(parsed.parts.device.display.width, "1080");
  assert.equal(parsed.parts.device.display.height, "2400");
  assert.equal(parsed.parts.portrait.background.image, "back.webp");
  assert.equal(parsed.layouts.portrait.part2.x, "60");
});

test("extractLayoutGeometry extracts frame, display offset, and image files", () => {
  const dir = mkdtempSync(join(tmpdir(), "ag-skin-test-"));
  try {
    writeFileSync(join(dir, "back.webp"), "fake-bg");
    writeFileSync(join(dir, "mask.webp"), "fake-mask");

    const parsed = parseSkinLayout(SAMPLE_LAYOUT);
    const geometry = extractLayoutGeometry(parsed, dir);
    assert.deepEqual(geometry, {
      skinDir: dir,
      name: dir.split("/").at(-1),
      frameWidth: 1200,
      frameHeight: 2580,
      display: { x: 60, y: 90, width: 1080, height: 2400 },
      backgroundImage: "back.webp",
      maskImage: "mask.webp"
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extractLayoutGeometry returns null when background image is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "ag-skin-missing-"));
  try {
    const parsed = parseSkinLayout(SAMPLE_LAYOUT);
    assert.equal(extractLayoutGeometry(parsed, dir), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
