// #196: packages/engine/domains/machine/tool-download.js, the one-click install of OSV-Scanner and gitleaks where
// there is no package manager command (Linux, macOS without Homebrew): the release asset of the platform and
// architecture is downloaded from the tool's GitHub releases, checked against the release's published SHA-256
// checksums and put, executable, in Craftorio's own tools folder (<data>/tools/bin: no sudo, never /usr).
// No real network: the release metadata is recorded (../fixtures/tool-releases-196.json), the asset bytes are
// made here, and `fetch` (the system boundary) is a fake GitHub that serves them.
//
// The contract this file pins (the module does not exist yet: it is required inside each test):
// - pickAsset(tool, release, { platform, arch }) → { asset, checksums } or null.
//   `tool`: 'osv-scanner' | 'gitleaks'; `release`: GitHub's release JSON ({ tag_name, assets: [{ name,
//   browser_download_url }] }); `platform`: process.platform's values; `arch`: process.arch's values ('x64',
//   'arm64'). `asset` and `checksums` are entries of release.assets (the checksums one may be null when the
//   release publishes none); null for an architecture or platform the release has no asset for (ia32, s390x...).
//   OSV-Scanner: osv-scanner_<os>_<amd64|arm64>, checksums osv-scanner_SHA256SUMS; gitleaks:
//   gitleaks_<version>_<os>_<x64|arm64>.tar.gz, checksums gitleaks_<version>_checksums.txt.
// - toolsBinDir(dataDir) → path.join(dataDir, 'tools', 'bin').
// - installTool(tool, { platform, arch, dataDir, fetch }) → Promise of
//   { ok: true, path } (path: <toolsBinDir(dataDir)>/<tool>, the executable, chmod +x) or
//   { ok: false, reason, error } with reason 'unsupported_arch' | 'checksum_mismatch' | 'checksum_missing' |
//   'download_failed' and `error` a readable sentence (a download error keeps its cause: the HTTP status, the
//   network error). It never rejects. On failure nothing is left in the bin folder.
//   `fetch` is called like the global fetch (a URL string, optional init) and answers a Response: the release
//   from https://api.github.com/repos/<owner>/<repo>/releases/... (google/osv-scanner, gitleaks/gitleaks), the
//   assets and the checksums file from their browser_download_url.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const load = () => require('../../domains/machine/tool-download');
const RELEASES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'tool-releases-196.json'), 'utf8'));
const release = (tool) => JSON.parse(JSON.stringify(RELEASES[tool]));
const SLUG = { 'osv-scanner': 'google/osv-scanner', gitleaks: 'gitleaks/gitleaks' };
const MTIME = 1732900000;

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-download-196-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

// one ustar entry (header, data, padding to 512 bytes): the shape of gitleaks' release archives
function tarEntry(name, data, mode = 0o755) {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, 'utf8');
  h.write(`${mode.toString(8).padStart(7, '0')}\0`, 100, 8, 'ascii');
  h.write('0000000\0', 108, 8, 'ascii');
  h.write('0000000\0', 116, 8, 'ascii');
  h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
  h.write(`${MTIME.toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii');
  h.fill(' ', 148, 156);
  h.write('0', 156, 1, 'ascii');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return Buffer.concat([h, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}
const tarGz = (files) => zlib.gzipSync(Buffer.concat([...files.map(([n, d, m]) => tarEntry(n, d, m)), Buffer.alloc(1024)]));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// the executable inside an asset (what must land in the bin folder) and the asset's bytes
const binaryOf = (tool, assetName) => Buffer.from(`#!/bin/sh\necho ${tool} fake 196 ${assetName}\n`);
function assetBytes(tool, name) {
  if (tool === 'osv-scanner') return binaryOf(tool, name);
  return tarGz([['LICENSE', Buffer.from('MIT\n'), 0o644], ['README.md', Buffer.from('# gitleaks\n'), 0o644], ['gitleaks', binaryOf(tool, name), 0o755]]);
}
const isChecksums = (name) => /checksums\.txt$|SHA256SUMS$/.test(name);

/**
 * A fake GitHub for one tool: the release JSON, every asset's bytes and a checksums file listing them
 * (`<sha256>  <name>` lines, as goreleaser publishes). `checksumOf(name, realSum)` changes a line (null: no line).
 */
function fakeGitHub(tool, { rel = release(tool), checksumOf = (name, sum) => sum, releaseAnswer = null, offline = false } = {}) {
  const bytes = new Map(rel.assets.filter((a) => !isChecksums(a.name)).map((a) => [a.browser_download_url, assetBytes(tool, a.name)]));
  const sums = rel.assets.filter((a) => !isChecksums(a.name)).map((a) => [checksumOf(a.name, sha256(bytes.get(a.browser_download_url))), a.name]).filter(([s]) => s);
  const checksumsAsset = rel.assets.find((a) => isChecksums(a.name));
  if (checksumsAsset) bytes.set(checksumsAsset.browser_download_url, Buffer.from(sums.map(([s, n]) => `${s}  ${n}\n`).join('')));
  return async (url) => {
    const u = String(url);
    if (offline) throw new TypeError('fetch failed: getaddrinfo ENOTFOUND api.github.com');
    if (u.startsWith('https://api.github.com/') && u.includes(SLUG[tool])) {
      if (releaseAnswer) return releaseAnswer();
      const body = /\/releases\/?(\?.*)?$/.test(u) ? [rel] : rel;
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (bytes.has(u)) return new Response(bytes.get(u), { status: 200, headers: { 'content-type': 'application/octet-stream' } });
    return new Response('Not Found', { status: 404 });
  };
}

const binFiles = (dataDir) => {
  const bin = path.join(dataDir, 'tools', 'bin');
  return fs.existsSync(bin) ? fs.readdirSync(bin) : [];
};
const executable = (file) => process.platform === 'win32' || (fs.statSync(file).mode & 0o111) !== 0;

// ---- the asset of a platform and an architecture ----------------------------------------------------

test('#196 pickAsset: OSV-Scanner\'s raw binary per platform and architecture, with osv-scanner_SHA256SUMS', () => {
  const { pickAsset } = load();
  const cases = [['linux', 'x64', 'osv-scanner_linux_amd64'], ['linux', 'arm64', 'osv-scanner_linux_arm64'], ['darwin', 'x64', 'osv-scanner_darwin_amd64'], ['darwin', 'arm64', 'osv-scanner_darwin_arm64']];
  for (const [platform, arch, name] of cases) {
    const picked = pickAsset('osv-scanner', release('osv-scanner'), { platform, arch });
    assert.equal(picked?.asset?.name, name, `${platform} ${arch}`);
    assert.equal(picked?.checksums?.name, 'osv-scanner_SHA256SUMS', `${platform} ${arch}`);
  }
});

test('#196 pickAsset: gitleaks\' versioned .tar.gz per platform and architecture, with its _checksums.txt', () => {
  const { pickAsset } = load();
  const cases = [['linux', 'x64', 'gitleaks_8.21.2_linux_x64.tar.gz'], ['linux', 'arm64', 'gitleaks_8.21.2_linux_arm64.tar.gz'], ['darwin', 'x64', 'gitleaks_8.21.2_darwin_x64.tar.gz'], ['darwin', 'arm64', 'gitleaks_8.21.2_darwin_arm64.tar.gz']];
  for (const [platform, arch, name] of cases) {
    const picked = pickAsset('gitleaks', release('gitleaks'), { platform, arch });
    assert.equal(picked?.asset?.name, name, `${platform} ${arch}`);
    assert.equal(picked?.checksums?.name, 'gitleaks_8.21.2_checksums.txt', `${platform} ${arch}`);
  }
});

test('#196 pickAsset: an architecture the release has no asset for (ia32, s390x) gives null', () => {
  const { pickAsset } = load();
  for (const tool of ['osv-scanner', 'gitleaks']) {
    for (const arch of ['ia32', 's390x', 'mips']) assert.equal(pickAsset(tool, release(tool), { platform: 'linux', arch }), null, `${tool} ${arch}`);
  }
});

test('#196 toolsBinDir: Craftorio\'s own tools folder under the data folder', () => {
  const { toolsBinDir } = load();
  const dataDir = path.join(os.tmpdir(), 'craftorio-data-196');
  assert.equal(toolsBinDir(dataDir), path.join(dataDir, 'tools', 'bin'));
});

// ---- the install ----------------------------------------------------------------------------------

test('#196 installTool: OSV-Scanner on Linux x64 lands checked and executable in <data>/tools/bin', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('osv-scanner') });
  assert.equal(out.ok, true, out.error);
  assert.equal(out.path, path.join(dataDir, 'tools', 'bin', 'osv-scanner'));
  assert.equal(fs.readFileSync(out.path, 'utf8'), binaryOf('osv-scanner', 'osv-scanner_linux_amd64').toString());
  assert.ok(executable(out.path), 'chmod +x');
});

test('#196 installTool: gitleaks on Linux arm64 is unpacked from its archive, only the executable in the bin folder', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const out = await installTool('gitleaks', { platform: 'linux', arch: 'arm64', dataDir, fetch: fakeGitHub('gitleaks') });
  assert.equal(out.ok, true, out.error);
  assert.equal(out.path, path.join(dataDir, 'tools', 'bin', 'gitleaks'));
  assert.equal(fs.readFileSync(out.path, 'utf8'), binaryOf('gitleaks', 'gitleaks_8.21.2_linux_arm64.tar.gz').toString());
  assert.ok(executable(out.path), 'chmod +x');
  assert.deepEqual(binFiles(dataDir), ['gitleaks'], 'no LICENSE or README among the commands');
});

test('#196 installTool: macOS (the case without Homebrew) gets the same download, its darwin asset', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const out = await installTool('gitleaks', { platform: 'darwin', arch: 'arm64', dataDir, fetch: fakeGitHub('gitleaks') });
  assert.equal(out.ok, true, out.error);
  assert.equal(fs.readFileSync(out.path, 'utf8'), binaryOf('gitleaks', 'gitleaks_8.21.2_darwin_arm64.tar.gz').toString());
});

test('#196 installTool: a checksum that does not match installs nothing and says so', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const fetch = fakeGitHub('osv-scanner', { checksumOf: (name, sum) => (name === 'osv-scanner_linux_amd64' ? sha256(Buffer.from('another binary')) : sum) });
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 'x64', dataDir, fetch });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'checksum_mismatch' });
  assert.ok(typeof out.error === 'string' && out.error.length > 0, 'why');
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 installTool: a release that publishes no checksums installs nothing (checksum_missing)', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const rel = release('gitleaks');
  rel.assets = rel.assets.filter((a) => !isChecksums(a.name));
  const out = await installTool('gitleaks', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('gitleaks', { rel }) });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'checksum_missing' });
  assert.ok(typeof out.error === 'string' && out.error.length > 0, 'why');
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 installTool: a checksums file without a line for the asset installs nothing (checksum_missing)', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const fetch = fakeGitHub('osv-scanner', { checksumOf: (name, sum) => (name === 'osv-scanner_linux_arm64' ? null : sum) });
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 'arm64', dataDir, fetch });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'checksum_missing' });
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 installTool: an unknown architecture installs nothing (unsupported_arch) and names it', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 's390x', dataDir, fetch: fakeGitHub('osv-scanner') });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'unsupported_arch' });
  assert.match(String(out.error), /s390x/);
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 installTool: offline, the download fails with the network error and installs nothing', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const out = await installTool('gitleaks', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('gitleaks', { offline: true }) });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'download_failed' });
  assert.match(String(out.error), /ENOTFOUND/);
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 installTool: GitHub\'s rate limit (HTTP 403) is a failed download that says why', async (t) => {
  const { installTool } = load();
  const dataDir = tmp(t);
  const releaseAnswer = () => new Response(JSON.stringify({ message: 'API rate limit exceeded for 203.0.113.7.', documentation_url: 'https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting' }), { status: 403, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '0' } });
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('osv-scanner', { releaseAnswer }) });
  assert.deepEqual({ ok: out.ok, reason: out.reason }, { ok: false, reason: 'download_failed' });
  assert.match(String(out.error), /403|rate limit/i);
  assert.deepEqual(binFiles(dataDir), []);
});
