// Acceptance tests for #135: run from source on macOS (`npm start`), the Dock's label and the app menu
// come from the bundle that runs the app, node_modules/electron/dist/Electron.app, whose Info.plist says
// "Electron". A dev-only step, scripts/dev-macos-name.js, renames that local bundle to Craftorio.
// Its contract (exports, and it does its work only when run directly: require.main === module):
// - renameBundle(plistPath, name = 'Craftorio') -> true when it changed the file, false when the file
//   already said `name`: sets CFBundleName and CFBundleDisplayName (adds the second when missing) and
//   leaves every other key alone (CFBundleExecutable stays, the binary is not renamed);
// - run({ platform, plistPath }) -> false and the file untouched off macOS; on darwin, renameBundle;
// - electronPlistPath() -> the local Electron bundle's Info.plist under the repository's node_modules.
// npm start (prestart) or postinstall runs it. Every test works on a copy of an Info.plist in a temp folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const SCRIPT = path.join(root, 'scripts', 'dev-macos-name.js');
const load = () => require(SCRIPT);

const plist = (keys) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${keys.map(([k, v]) => `\t<key>${k}</key>\n\t<string>${v}</string>`).join('\n')}
</dict>
</plist>
`;

const ELECTRON_KEYS = [
  ['CFBundleDisplayName', 'Electron'],
  ['CFBundleExecutable', 'Electron'],
  ['CFBundleIdentifier', 'com.github.Electron'],
  ['CFBundleName', 'Electron'],
  ['CFBundlePackageType', 'APPL'],
];

function copyPlist(t, keys = ELECTRON_KEYS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plist-135-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'Info.plist');
  fs.writeFileSync(file, plist(keys));
  return file;
}

// The <string> value of a key in an XML plist (null when the key is missing).
function value(text, key) {
  const m = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(text);
  return m ? m[1] : null;
}

test('#135 renameBundle sets CFBundleName and CFBundleDisplayName to Craftorio and keeps the other keys', (t) => {
  const { renameBundle } = load();
  const file = copyPlist(t);
  assert.equal(renameBundle(file), true);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(value(text, 'CFBundleName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleDisplayName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleExecutable'), 'Electron', 'the binary keeps its name');
  assert.equal(value(text, 'CFBundleIdentifier'), 'com.github.Electron');
  assert.equal(value(text, 'CFBundlePackageType'), 'APPL');
  assert.match(text, /^<\?xml[\s\S]*<\/plist>\s*$/, 'still a whole plist');
});

test('#135 renameBundle adds CFBundleDisplayName when the bundle has none', (t) => {
  const { renameBundle } = load();
  const file = copyPlist(t, ELECTRON_KEYS.filter(([k]) => k !== 'CFBundleDisplayName'));
  assert.equal(renameBundle(file), true);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(value(text, 'CFBundleName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleDisplayName'), 'Craftorio');
  assert.equal(value(text, 'CFBundleExecutable'), 'Electron');
});

test('#135 renameBundle is idempotent: a second run changes nothing', (t) => {
  const { renameBundle } = load();
  const file = copyPlist(t);
  renameBundle(file);
  const once = fs.readFileSync(file, 'utf8');
  const mtime = fs.statSync(file).mtimeMs;
  assert.equal(renameBundle(file), false);
  assert.equal(fs.readFileSync(file, 'utf8'), once);
  assert.equal(fs.statSync(file).mtimeMs, mtime, 'the file is not rewritten');
});

test('#135 run does nothing on Windows and Linux', (t) => {
  const { run } = load();
  for (const platform of ['win32', 'linux']) {
    const file = copyPlist(t);
    const before = fs.readFileSync(file, 'utf8');
    assert.equal(run({ platform, plistPath: file }), false, platform);
    assert.equal(fs.readFileSync(file, 'utf8'), before, `${platform}: the plist is untouched`);
  }
});

test('#135 run on macOS renames the bundle, once', (t) => {
  const { run } = load();
  const file = copyPlist(t);
  assert.equal(run({ platform: 'darwin', plistPath: file }), true);
  assert.equal(value(fs.readFileSync(file, 'utf8'), 'CFBundleName'), 'Craftorio');
  assert.equal(run({ platform: 'darwin', plistPath: file }), false);
});

test('#135 the default target is the local Electron bundle under the repository\'s node_modules', () => {
  const { electronPlistPath } = load();
  const p = path.resolve(electronPlistPath());
  assert.equal(p, path.join(root, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'Info.plist'));
});

test('#135 loading the script changes nothing: it works only when run directly', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(src, /require\.main\s*===\s*module/);
});

test('#135 npm start or postinstall runs the dev step; the packaging never does', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const hooks = [pkg.scripts.prestart, pkg.scripts.start, pkg.scripts.postinstall].filter(Boolean).join(' && ');
  assert.match(hooks, /scripts\/dev-macos-name\.js/, 'prestart, start or postinstall runs scripts/dev-macos-name.js');
  for (const name of ['build', 'prebuild', 'package']) {
    assert.doesNotMatch(String(pkg.scripts[name] || ''), /dev-macos-name/, `npm run ${name} does not run it`);
  }
  const packageJs = fs.readFileSync(path.join(root, 'apps', 'desktop', 'scripts', 'package.js'), 'utf8');
  assert.doesNotMatch(packageJs, /dev-macos-name/, 'apps/desktop/scripts/package.js does not run it');
});
