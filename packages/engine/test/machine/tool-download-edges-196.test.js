// #196: edges of packages/engine/domains/machine/tool-download.js installTool (the main contract is in
// tool-download-196.test.js): a gitleaks archive with no gitleaks executable, an archive that is not gzip (its
// checksum matching), and an executable already in the tools folder (an update) replaced with no .part left.
// No network: the recorded releases (../fixtures/tool-releases-196.json) and a fake GitHub serving made-up bytes.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const { installTool } = require('../../domains/machine/tool-download');
const RELEASES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'tool-releases-196.json'), 'utf8'));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const isChecksums = (name) => /checksums\.txt$|SHA256SUMS$/.test(name);

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-download-edges-196-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

// one ustar entry, the shape of gitleaks' archives
function tarEntry(name, data) {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, 'utf8');
  h.write('0000755\0', 100, 8, 'ascii');
  h.write('0000000\0', 108, 8, 'ascii');
  h.write('0000000\0', 116, 8, 'ascii');
  h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
  h.write('00000000000\0', 136, 12, 'ascii');
  h.fill(' ', 148, 156);
  h.write('0', 156, 1, 'ascii');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return Buffer.concat([h, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}

// a fake GitHub for `tool`: every asset answers `bytesOf(name)`, the checksums file lists their real SHA-256
function fakeGitHub(tool, bytesOf) {
  const rel = RELEASES[tool];
  const files = new Map(rel.assets.filter((a) => !isChecksums(a.name)).map((a) => [a.browser_download_url, { name: a.name, data: bytesOf(a.name) }]));
  const sums = [...files.values()].map((f) => `${sha256(f.data)}  ${f.name}\n`).join('');
  const checksums = rel.assets.find((a) => isChecksums(a.name));
  return async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com/')) return new Response(JSON.stringify(/\/releases\/?$/.test(u) ? [rel] : rel), { status: 200 });
    if (checksums && u === checksums.browser_download_url) return new Response(sums, { status: 200 });
    if (files.has(u)) return new Response(files.get(u).data, { status: 200 });
    return new Response('Not Found', { status: 404 });
  };
}
const binFiles = (dataDir) => {
  const bin = path.join(dataDir, 'tools', 'bin');
  return fs.existsSync(bin) ? fs.readdirSync(bin) : [];
};

test('#196 a gitleaks archive with no gitleaks executable inside: download_failed, nothing installed', async (t) => {
  const dataDir = tmp(t);
  const archive = zlib.gzipSync(Buffer.concat([tarEntry('LICENSE', Buffer.from('MIT\n')), tarEntry('README.md', Buffer.from('# gitleaks\n')), Buffer.alloc(1024)]));
  const out = await installTool('gitleaks', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('gitleaks', () => archive) });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'download_failed');
  assert.equal(typeof out.error, 'string');
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 a gitleaks asset that is not a gzip archive (its checksum matching): download_failed, nothing installed', async (t) => {
  const dataDir = tmp(t);
  const out = await installTool('gitleaks', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('gitleaks', () => Buffer.from('not a gzip archive')) });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'download_failed');
  assert.deepEqual(binFiles(dataDir), []);
});

test('#196 an OSV-Scanner already in the tools folder is replaced by the new download, with no .part file left', async (t) => {
  const dataDir = tmp(t);
  const bin = path.join(dataDir, 'tools', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'osv-scanner'), '#!/bin/sh\necho old\n');
  const fresh = Buffer.from('#!/bin/sh\necho osv-scanner new 196\n');
  const out = await installTool('osv-scanner', { platform: 'linux', arch: 'x64', dataDir, fetch: fakeGitHub('osv-scanner', () => fresh) });
  assert.equal(out.ok, true, out.error);
  assert.equal(fs.readFileSync(path.join(bin, 'osv-scanner'), 'utf8'), '#!/bin/sh\necho osv-scanner new 196\n');
  assert.deepEqual(binFiles(dataDir), ['osv-scanner']);
});
