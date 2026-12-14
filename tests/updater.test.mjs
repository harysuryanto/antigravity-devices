import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedDownloadUrl, isNewerVersion, parseChecksumForFile, parseRepoSlug } from "../src/server/updater.mjs";

test("isNewerVersion compares semver and prerelease versions", () => {
  assert.equal(isNewerVersion("0.7.3", "0.7.2"), true);
  assert.equal(isNewerVersion("v0.8.0", "0.7.9"), true);
  assert.equal(isNewerVersion("1.0.0", "0.9.9"), true);
  assert.equal(isNewerVersion("0.7.2", "0.7.2"), false);
  assert.equal(isNewerVersion("0.7.1", "0.7.2"), false);
  assert.equal(isNewerVersion("0.7.2", "0.7.2-beta.1"), true);
  assert.equal(isNewerVersion("0.7.2-beta.1", "0.7.2"), false);
  assert.equal(isNewerVersion("invalid", "0.7.2"), false);
});

test("isAllowedDownloadUrl enforces HTTPS and GitHub host allowlist", () => {
  assert.equal(isAllowedDownloadUrl("https://github.com/harysuryanto/antigravity-devices/releases"), true);
  assert.equal(isAllowedDownloadUrl("https://objects.githubusercontent.com/some/archive.tar.gz"), true);
  assert.equal(isAllowedDownloadUrl("https://release-assets.githubusercontent.com/file.tar.gz"), true);
  assert.equal(isAllowedDownloadUrl("http://github.com/harysuryanto/antigravity-devices"), false);
  assert.equal(isAllowedDownloadUrl("https://evil-github.com/archive.tar.gz"), false);
  assert.equal(isAllowedDownloadUrl("https://github.com.evil.example/archive.tar.gz"), false);
  assert.equal(isAllowedDownloadUrl("not a url"), false);
});

test("parseChecksumForFile extracts matching lowercase SHA-256 digest", () => {
  const hashA = "A".repeat(64);
  const hashB = "b".repeat(64);
  const manifest = `${hashA}  antigravity-devices-v0.7.2.tar.gz\n${hashB} *antigravity-devices-v0.7.2.zip\n`;

  assert.equal(parseChecksumForFile(manifest, "antigravity-devices-v0.7.2.tar.gz"), "a".repeat(64));
  assert.equal(parseChecksumForFile(manifest, "antigravity-devices-v0.7.2.zip"), hashB);
  assert.equal(parseChecksumForFile(manifest, "missing.tar.gz"), "");
});

test("parseRepoSlug parses GitHub HTTPS, SSH, and object formats", () => {
  assert.equal(parseRepoSlug("https://github.com/owner/repo"), "owner/repo");
  assert.equal(parseRepoSlug({ url: "git@github.com:owner/repo.git" }), "owner/repo");
  assert.equal(parseRepoSlug(""), "harysuryanto/antigravity-devices");
});
