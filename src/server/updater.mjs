import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants as fsConstants, readFileSync } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { pluginPath } from "../shared/paths.mjs";

const execFileAsync = promisify(execFile);

const CHECK_TTL_MS = 24 * 60 * 60 * 1000;
const CHECK_TIMEOUT_MS = 4_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const MAX_ARCHIVE_BYTES = 250 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]);

const manifest = JSON.parse(readFileSync(pluginPath("plugin.json"), "utf8"));
export const CURRENT_VERSION = String(manifest.version || "0.0.0");
const PLUGIN_NAME = String(manifest.name || "antigravity-devices");
const REPO_SLUG = parseRepoSlug(manifest.repository);

let memoryCache = null;
let installedPendingVersion = null;
let activeInstall = null;

export function parseRepoSlug(repository) {
  const raw = typeof repository === "string" ? repository : repository?.url || "";
  const match = raw.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?\/?$/i);
  return match ? match[1] : "harysuryanto/antigravity-devices";
}

function parseVersion(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^v/i, "");
  const [core, prerelease = ""] = cleaned.split("-", 2);
  const parts = core.split(".").map((segment) => Number.parseInt(segment, 10));
  if (parts.length < 3 || parts.some((num) => !Number.isFinite(num) || num < 0)) return null;
  return { major: parts[0], minor: parts[1], patch: parts[2], prerelease };
}

export function isNewerVersion(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  if (a.patch !== b.patch) return a.patch > b.patch;
  // Stable release is newer than a prerelease of the same version.
  if (!a.prerelease && b.prerelease) return true;
  if (a.prerelease && !b.prerelease) return false;
  return a.prerelease > b.prerelease;
}

export function isAllowedDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

function cacheFilePath() {
  return join(homedir(), ".cache", PLUGIN_NAME, "update-check.json");
}

async function readDiskCache() {
  try {
    const raw = await readFile(cacheFilePath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.checkedAt === "number" && parsed.repo === REPO_SLUG) {
      return parsed;
    }
  } catch {
    // Ignore missing or unreadable cache.
  }
  return null;
}

async function writeDiskCache(record) {
  try {
    const file = cacheFilePath();
    await mkdir(join(homedir(), ".cache", PLUGIN_NAME), { recursive: true });
    await writeFile(file, JSON.stringify(record, null, 2));
  } catch {
    // Ignore cache write errors on restricted filesystems.
  }
}

function buildPublicResult(record) {
  if (installedPendingVersion) {
    return {
      currentVersion: CURRENT_VERSION,
      latestVersion: installedPendingVersion,
      updateAvailable: false,
      installedPendingRestart: true,
      releaseUrl: record?.releaseUrl || `https://github.com/${REPO_SLUG}/releases`
    };
  }
  if (!record?.latestVersion) {
    return {
      currentVersion: CURRENT_VERSION,
      latestVersion: CURRENT_VERSION,
      updateAvailable: false,
      installedPendingRestart: false
    };
  }
  const updateAvailable = Boolean(record.assetUrl) && isNewerVersion(record.latestVersion, CURRENT_VERSION);
  return {
    currentVersion: CURRENT_VERSION,
    latestVersion: record.latestVersion,
    updateAvailable,
    installedPendingRestart: false,
    releaseUrl: record.releaseUrl || `https://github.com/${REPO_SLUG}/releases`,
    assetName: record.assetName || ""
  };
}

async function fetchLatestRelease() {
  const url = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `${PLUGIN_NAME}/${CURRENT_VERSION}`
    },
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
  });
  if (!response.ok) {
    throw new Error(`GitHub release check failed (${response.status}).`);
  }
  const release = await response.json();
  if (release?.draft || release?.prerelease) {
    return {
      repo: REPO_SLUG,
      checkedAt: Date.now(),
      latestVersion: CURRENT_VERSION,
      releaseUrl: `https://github.com/${REPO_SLUG}/releases`,
      assetName: "",
      assetUrl: "",
      checksumUrl: ""
    };
  }

  const tagName = String(release?.tag_name || "").trim();
  const latestVersion = tagName.replace(/^v/i, "");
  const assets = Array.isArray(release?.assets) ? release.assets : [];

  const tarAsset =
    assets.find((asset) => asset?.name === `${PLUGIN_NAME}-v${latestVersion}.tar.gz`) ||
    assets.find((asset) => asset?.name === `${PLUGIN_NAME}-latest.tar.gz`) ||
    assets.find(
      (asset) =>
        typeof asset?.name === "string" && asset.name.startsWith(`${PLUGIN_NAME}-`) && asset.name.endsWith(".tar.gz")
    );

  const checksumAsset = assets.find((asset) => asset?.name === "SHA256SUMS.txt");

  const assetUrl =
    tarAsset?.browser_download_url && isAllowedDownloadUrl(tarAsset.browser_download_url)
      ? tarAsset.browser_download_url
      : "";
  const checksumUrl =
    checksumAsset?.browser_download_url && isAllowedDownloadUrl(checksumAsset.browser_download_url)
      ? checksumAsset.browser_download_url
      : "";
  const releaseUrl =
    typeof release?.html_url === "string" && isAllowedDownloadUrl(release.html_url)
      ? release.html_url
      : `https://github.com/${REPO_SLUG}/releases`;

  return {
    repo: REPO_SLUG,
    checkedAt: Date.now(),
    latestVersion,
    releaseUrl,
    assetName: tarAsset?.name || "",
    assetUrl,
    checksumUrl
  };
}

async function getLatestReleaseRecord({ force = false } = {}) {
  const now = Date.now();
  if (!force && memoryCache && now - memoryCache.checkedAt < CHECK_TTL_MS) {
    return memoryCache;
  }
  if (!force) {
    const disk = await readDiskCache();
    if (disk && now - disk.checkedAt < CHECK_TTL_MS) {
      memoryCache = disk;
      return disk;
    }
  }
  const fresh = await fetchLatestRelease();
  memoryCache = fresh;
  await writeDiskCache(fresh);
  return fresh;
}

export async function checkForUpdate({ force = false } = {}) {
  if (process.env.ANTIGRAVITY_DEVICES_NO_UPDATE_CHECK === "1") {
    return buildPublicResult(null);
  }
  if (installedPendingVersion) {
    return buildPublicResult(memoryCache);
  }
  try {
    const record = await getLatestReleaseRecord({ force });
    return buildPublicResult(record);
  } catch {
    return buildPublicResult(memoryCache);
  }
}

async function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    await access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findAgyBinary() {
  const home = homedir();
  const candidates = [
    process.env.ANTIGRAVITY_CLI,
    join(home, ".local", "bin", "agy"),
    join(home, ".antigravity", "antigravity", "bin", "agy"),
    "/Applications/Antigravity.app/Contents/Resources/app/bin/agy",
    "/opt/homebrew/bin/agy",
    "/usr/local/bin/agy"
  ];
  for (const candidate of candidates) {
    if (await isExecutable(candidate)) return candidate;
  }
  try {
    const { stdout } = await execFileAsync("/usr/bin/which", ["agy"], { timeout: 3_000 });
    const found = stdout.trim();
    if (await isExecutable(found)) return found;
  } catch {
    // Fall through.
  }
  return "";
}

async function downloadBuffer(url, maxBytes) {
  if (!isAllowedDownloadUrl(url)) {
    throw new Error("Refused to download update from an untrusted URL.");
  }
  const response = await fetch(url, {
    headers: { "User-Agent": `${PLUGIN_NAME}/${CURRENT_VERSION}` },
    redirect: "follow",
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  });
  if (!response.ok) {
    throw new Error(`Failed to download update (${response.status}).`);
  }
  if (response.url && !isAllowedDownloadUrl(response.url)) {
    throw new Error("Update redirect pointed to an untrusted host.");
  }
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    throw new Error("Update archive exceeded the maximum allowed size.");
  }
  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > maxBytes) {
    throw new Error("Update archive exceeded the maximum allowed size.");
  }
  return Buffer.from(arrayBuffer);
}

export function parseChecksumForFile(checksumText, fileName) {
  for (const line of checksumText.split(/\r?\n/)) {
    const match = line.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (match && match[2].trim() === fileName) {
      return match[1].toLowerCase();
    }
  }
  return "";
}

async function performInstall() {
  const record = await getLatestReleaseRecord({ force: true });
  if (!record.latestVersion || !isNewerVersion(record.latestVersion, CURRENT_VERSION)) {
    return {
      ok: true,
      alreadyUpToDate: true,
      previousVersion: CURRENT_VERSION,
      installedVersion: CURRENT_VERSION,
      restartRequired: false
    };
  }
  if (!record.assetUrl || !record.assetName) {
    throw new Error(`Release v${record.latestVersion} is missing a macOS plugin archive.`);
  }

  const agyBin = await findAgyBinary();
  if (!agyBin) {
    throw new Error(
      "Could not find the `agy` CLI to install the update. Run `agy install` or update from GitHub Releases."
    );
  }

  const stage = await mkdtemp(join(tmpdir(), `${PLUGIN_NAME}-update-`));
  try {
    const archiveBuffer = await downloadBuffer(record.assetUrl, MAX_ARCHIVE_BYTES);

    if (record.checksumUrl) {
      const checksumBuffer = await downloadBuffer(record.checksumUrl, 1024 * 1024);
      const expected = parseChecksumForFile(checksumBuffer.toString("utf8"), record.assetName);
      if (!expected) {
        throw new Error(`Checksum for ${record.assetName} was not found in SHA256SUMS.txt.`);
      }
      const actual = createHash("sha256").update(archiveBuffer).digest("hex");
      if (actual !== expected) {
        throw new Error("Update archive failed SHA-256 verification.");
      }
    }

    const archivePath = join(stage, record.assetName);
    const extractDir = join(stage, "extracted");
    await writeFile(archivePath, archiveBuffer);
    await mkdir(extractDir, { recursive: true });
    await execFileAsync("/usr/bin/tar", ["-xzf", archivePath, "-C", extractDir], { timeout: 30_000 });

    const extractedPluginDir = join(extractDir, PLUGIN_NAME);
    const extractedManifest = JSON.parse(await readFile(join(extractedPluginDir, "plugin.json"), "utf8"));
    if (extractedManifest?.name !== PLUGIN_NAME) {
      throw new Error("Downloaded archive does not contain a valid antigravity-devices plugin.");
    }

    await execFileAsync(agyBin, ["plugin", "install", extractedPluginDir], { timeout: 30_000 });

    installedPendingVersion = String(extractedManifest.version || record.latestVersion);
    return {
      ok: true,
      previousVersion: CURRENT_VERSION,
      installedVersion: installedPendingVersion,
      restartRequired: true,
      releaseUrl: record.releaseUrl
    };
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => {});
  }
}

export async function installUpdate() {
  if (activeInstall) return activeInstall;
  activeInstall = performInstall().finally(() => {
    activeInstall = null;
  });
  return activeInstall;
}
