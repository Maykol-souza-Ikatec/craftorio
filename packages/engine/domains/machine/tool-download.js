// @ts-check
// #196: the one-click install of OSV-Scanner and gitleaks where no package manager command fits (Linux, whose
// distribution packages need sudo and lag; macOS without Homebrew). The latest release of the tool's GitHub
// repository is read, the asset of the platform and architecture picked (pickAsset), downloaded and checked
// against the SHA-256 the release publishes (osv-scanner_SHA256SUMS, gitleaks_<version>_checksums.txt), then the
// executable (gitleaks: the one entry of its .tar.gz) is written, chmod 755, into Craftorio's own tools folder
// (toolsBinDir: <user app data>/craftorio/tools/bin, never /usr, no sudo). Uninstalling is deleting that file.
// providers.js knownPosixDirs searches that folder, so the Security tab (security-run.js findCli) finds the tool
// and every run, terminal and agent gets it on its PATH (withCliPath). A mismatch, a missing checksum, an unknown
// architecture or a failed download (offline, rate limit) writes nothing and says why: installTool never rejects.
// #155: Trivy (trivy_<version>_Linux-64bit.tar.gz, trivy_<version>_checksums.txt) and actionlint
// (actionlint_<version>_linux_amd64.tar.gz, actionlint_<version>_checksums.txt) the same way.
// A utility: it never requires the engine (providers.js requires it). `fetch` is injected (tests, the service).
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { appDataBase } = require('./platform-paths');

// the biggest asset accepted (both tools publish binaries of a few tens of MB)
const MAX_BYTES = 300 * 1024 * 1024;
const OS_NAMES = { darwin: 'darwin', linux: 'linux' };

/** What each tool's release publishes: its repository, the asset of an os/arch and its checksums file. */
const TOOLS = {
  'osv-scanner': {
    repo: 'google/osv-scanner',
    arch: { arm64: 'arm64', x64: 'amd64' },
    asset: (_version, osName, arch) => `osv-scanner_${osName}_${arch}`,
    checksums: () => 'osv-scanner_SHA256SUMS',
    archive: false,
  },
  gitleaks: {
    repo: 'gitleaks/gitleaks',
    arch: { arm64: 'arm64', x64: 'x64' },
    asset: (version, osName, arch) => `gitleaks_${version}_${osName}_${arch}.tar.gz`,
    checksums: (version) => `gitleaks_${version}_checksums.txt`,
    archive: true,
  },
  // #155: the Security tab's phase-2 tools
  trivy: {
    repo: 'aquasecurity/trivy',
    arch: { arm64: 'ARM64', x64: '64bit' },
    asset: (version, osName, arch) => `trivy_${version}_${osName === 'darwin' ? 'macOS' : 'Linux'}-${arch}.tar.gz`,
    checksums: (version) => `trivy_${version}_checksums.txt`,
    archive: true,
  },
  actionlint: {
    repo: 'rhysd/actionlint',
    arch: { arm64: 'arm64', x64: 'amd64' },
    asset: (version, osName, arch) => `actionlint_${version}_${osName}_${arch}.tar.gz`,
    checksums: (version) => `actionlint_${version}_checksums.txt`,
    archive: true,
  },
};

/** Craftorio's tools folder: <dataDir>/tools/bin, by default under the OS's per-user app data folder (read now). */
function toolsBinDir(dataDir) {
  const base = dataDir || path.join(appDataBase({ platform: process.platform, env: process.env, home: os.homedir() }), 'craftorio');
  return path.join(base, 'tools', 'bin');
}

/**
 * The release asset of `tool` for a platform and an architecture, with the release's checksums file (null when
 * it publishes none) → { asset, checksums }, or null when the release has no asset for them.
 * @param {string} tool @param {any} release @param {{ platform: string, arch: string }} target
 */
function pickAsset(tool, release, { platform, arch }) {
  const spec = TOOLS[tool];
  const osName = OS_NAMES[platform];
  const archName = spec?.arch[arch];
  if (!spec || !osName || !archName) return null;
  const version = String(release?.tag_name || '').replace(/^v/, '');
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const asset = assets.find((a) => a?.name === spec.asset(version, osName, archName));
  if (!asset) return null;
  return { asset, checksums: assets.find((a) => a?.name === spec.checksums(version)) || null };
}

const fail = (reason, error) => ({ ok: false, reason, error });
// a download error with its cause (the network error's code, e.g. ENOTFOUND)
const failedFetch = (what, e) => {
  const cause = e?.cause ? ` (${e.cause.code || e.cause.message || e.cause})` : '';
  return fail('download_failed', `The download of ${what} failed: ${e?.message || e}${cause}.`);
};
class HttpError extends Error {}

/** GETs `url` → its body as a Buffer; an HTTP error throws with its status and GitHub's message. */
async function get(fetch, url, accept) {
  const res = await fetch(url, { headers: { accept, 'user-agent': 'craftorio' }, redirect: 'follow' });
  if (!res.ok) {
    let message = '';
    try { message = JSON.parse(await res.text())?.message || ''; } catch { /* not JSON */ }
    throw new HttpError(`HTTP ${res.status}${message ? ` (${message})` : ''}`);
  }
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) throw new HttpError(`the file is bigger than ${MAX_BYTES / 1024 / 1024} MB`);
  return body;
}

/** The SHA-256 of `name` in a checksums file (`<hex>  <name>` lines, goreleaser's and sha256sum's), or null. */
function checksumOf(text, name) {
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(line.trim());
    if (m && m[2] === name) return m[1].toLowerCase();
  }
  return null;
}

/** The regular file `name` (at any depth) of a ustar archive, or null. */
function tarEntry(tar, name) {
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512);
    if (header.every((b) => b === 0)) return null;
    const field = (from, to) => header.subarray(from, to).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(field(124, 136).trim() || '0', 8) || 0;
    const prefix = field(345, 500);
    const entry = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const type = String.fromCharCode(header[156]);
    const start = at + 512;
    if ((type === '0' || type === '\0') && path.posix.basename(entry) === name) return tar.subarray(start, start + size);
    at = start + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** Writes the executable into the bin folder through a .part file (nothing left behind on failure) → its path. */
function writeExecutable(bin, tool, data) {
  fs.mkdirSync(bin, { recursive: true });
  const file = path.join(bin, tool);
  const part = path.join(bin, `.${tool}.part`);
  try {
    fs.writeFileSync(part, data, { mode: 0o755 });
    fs.chmodSync(part, 0o755);
    fs.renameSync(part, file);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
  return file;
}

/**
 * Downloads, checks and installs `tool` → { ok: true, path } or { ok: false, reason, error } (reason:
 * unsupported_arch, checksum_missing, checksum_mismatch, download_failed). Never rejects.
 * @param {string} tool
 * @param {{ platform?: string, arch?: string, dataDir?: string, fetch?: typeof globalThis.fetch }} [opts]
 */
async function installTool(tool, { platform = process.platform, arch = process.arch, dataDir, fetch = globalThis.fetch } = {}) {
  const spec = TOOLS[tool];
  if (!spec) return fail('unsupported_arch', `${tool} is not a tool Craftorio downloads.`);
  if (!OS_NAMES[platform] || !spec.arch[arch]) return fail('unsupported_arch', `${tool} publishes no build for ${platform} ${arch}.`);
  let release;
  try {
    release = JSON.parse((await get(fetch, `https://api.github.com/repos/${spec.repo}/releases/latest`, 'application/vnd.github+json')).toString('utf8'));
  } catch (e) {
    return failedFetch(`${tool}'s latest release from GitHub`, e);
  }
  const picked = pickAsset(tool, release, { platform, arch });
  if (!picked) return fail('unsupported_arch', `${tool} ${release?.tag_name || ''} has no build for ${platform} ${arch}.`);
  const { asset, checksums } = picked;
  if (!checksums) return fail('checksum_missing', `${tool} ${release.tag_name || ''} publishes no SHA-256 checksums: nothing was installed.`);
  let sums;
  let bytes;
  try {
    sums = (await get(fetch, checksums.browser_download_url, 'application/octet-stream')).toString('utf8');
    bytes = await get(fetch, asset.browser_download_url, 'application/octet-stream');
  } catch (e) {
    return failedFetch(asset.name, e);
  }
  const expected = checksumOf(sums, asset.name);
  if (!expected) return fail('checksum_missing', `${checksums.name} has no SHA-256 for ${asset.name}: nothing was installed.`);
  const actual = crypto.createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) return fail('checksum_mismatch', `The checksum of ${asset.name} does not match the one the release publishes: nothing was installed.`);
  /** @type {Buffer | null} */
  let data = bytes;
  if (spec.archive) {
    try { data = tarEntry(zlib.gunzipSync(bytes), tool); } catch { data = null; }
    if (!data) return fail('download_failed', `${asset.name} holds no ${tool} executable: nothing was installed.`);
  }
  try {
    return { ok: true, path: writeExecutable(toolsBinDir(dataDir), tool, data) };
  } catch (e) {
    return fail('download_failed', `${tool} could not be written to ${toolsBinDir(dataDir)}: ${e.message}.`);
  }
}

module.exports = {
  installTool,
  pickAsset,
  toolsBinDir,
};
