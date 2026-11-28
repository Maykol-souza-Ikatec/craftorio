// #135 scripts/dev-macos-name.js on the bundles it may meet: a read-only Info.plist never stops
// `npm start` (run directly, it exits 0 and only warns), a CRLF plist keeps its line endings, and a
// binary plist is left alone. The direct run goes through a child process with a preload that plays
// macOS and makes the write fail (the file system boundary); the rest works on copies in a temp folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const SCRIPT = path.join(root, 'scripts', 'dev-macos-name.js');
const load = () => require(SCRIPT);

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plist-135b-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const value = (text, key) => {
  const m = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(text);
  return m ? m[1] : null;
};

const PLIST_LF = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<plist version="1.0">',
  '<dict>',
  '\t<key>CFBundleExecutable</key>',
  '\t<string>Electron</string>',
  '\t<key>CFBundleName</key>',
  '\t<string>Electron</string>',
  '</dict>',
  '</plist>',
  '',
].join('\n');

test('#135 run directly on a read-only bundle: exits 0 and only warns', (t) => {
  const dir = tmpDir(t);
  const preload = path.join(dir, 'preload.js');
  const plistText = JSON.stringify(PLIST_LF);
  fs.writeFileSync(preload, [
    "const fs = require('fs');",
    "Object.defineProperty(process, 'platform', { value: 'darwin' });",
    "const isPlist = (p) => String(p).endsWith('Info.plist');",
    'const exists = fs.existsSync, read = fs.readFileSync, write = fs.writeFileSync;',
    'fs.existsSync = (p, ...a) => (isPlist(p) ? true : exists(p, ...a));',
    `fs.readFileSync = (p, ...a) => (isPlist(p) ? ${plistText} : read(p, ...a));`,
    "fs.writeFileSync = (p, ...a) => { if (isPlist(p)) { const e = new Error('EACCES: permission denied'); e.code = 'EACCES'; throw e; } return write(p, ...a); };",
    '',
  ].join('\n'));
  const r = spawnSync(process.execPath, ['-r', preload, SCRIPT], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, `exit code (stderr: ${r.stderr})`);
  assert.match(r.stderr + r.stdout, /could not|EACCES/i, 'a warning says the bundle was not renamed');
});

test('#135 renameBundle on a CRLF plist sets both keys and keeps CRLF everywhere', (t) => {
  const { renameBundle } = load();
  const file = path.join(tmpDir(t), 'Info.plist');
  fs.writeFileSync(file, PLIST_LF.replace(/\n/g, '\r\n'));
  assert.equal(renameBundle(file), true);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(value(text, 'CFBundleName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleDisplayName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleExecutable'), 'Electron');
  assert.equal(/(^|[^\r])\n/.test(text), false, 'no bare LF');
  assert.equal(renameBundle(file), false, 'a second run changes nothing');
});

test('#135 renameBundle leaves a binary plist untouched', (t) => {
  const { renameBundle } = load();
  const file = path.join(tmpDir(t), 'Info.plist');
  const bytes = Buffer.concat([Buffer.from('bplist00'), Buffer.from([0xd1, 0x01, 0x02, 0x5c]), Buffer.from('CFBundleName'), Buffer.from([0x58]), Buffer.from('Electron'), Buffer.from([0x00, 0xff, 0x08, 0x0b])]);
  fs.writeFileSync(file, bytes);
  const mtime = fs.statSync(file).mtimeMs;
  assert.equal(renameBundle(file), false);
  assert.equal(Buffer.compare(fs.readFileSync(file), bytes), 0, 'same bytes');
  assert.equal(fs.statSync(file).mtimeMs, mtime, 'not rewritten');
});
