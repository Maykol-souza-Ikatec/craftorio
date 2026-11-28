// Acceptance tests for #135: run from source on macOS, the Dock and the app menu said "Electron"
// (the name of node_modules/electron/dist/Electron.app), and app.getName() was not "Craftorio" either.
// - the root package.json (what `electron .` reads) carries "productName": "Craftorio";
// - apps/desktop/host/main.js calls app.setName('Craftorio') on every platform, before the app is ready.
//   main.js is not an Electron-free module, so like window-icon.test.js this reads its source;
// - the packager still names the app Craftorio on every OS (the release's names unchanged).
// Nothing here launches Electron or packages the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const mainSrc = () => fs.readFileSync(path.join(__dirname, '..', '..', 'host', 'main.js'), 'utf8');

test('#135 the root package.json names the product Craftorio (app.getName() from source)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.productName, 'Craftorio');
  assert.equal(pkg.name, 'craftorio', 'the npm package name stays');
});

test('#135 main.js sets the app name to Craftorio before the app is ready, on every platform', () => {
  const src = mainSrc();
  const m = /^(.*)\bapp\.setName\(\s*['"]Craftorio['"]\s*\)/m.exec(src);
  assert.ok(m, 'apps/desktop/host/main.js calls app.setName(\'Craftorio\')');
  assert.doesNotMatch(m[1], /\bif\s*\(|process\.platform|isPackaged|&&|\?/, 'not behind a platform or packaged condition');
  const ready = src.search(/\bapp\.whenReady\(/);
  assert.ok(ready > 0, 'main.js waits for app.whenReady()');
  assert.ok(m.index < ready, 'setName comes before app.whenReady()');
});

test('#135 the packaged app is still named Craftorio on every OS', () => {
  const src = fs.readFileSync(path.join(root, 'apps', 'desktop', 'scripts', 'package.js'), 'utf8');
  assert.match(src, /require\.main\s*===\s*module/, 'package.js runs the packager only when run directly');
  const { packagerOptions } = require('../../scripts/package.js');
  for (const platform of ['win32', 'darwin', 'linux']) {
    const o = packagerOptions({ platform, arch: 'x64', out: path.join(root, 'dist') });
    assert.equal(o.name, 'Craftorio', platform);
    assert.ok(o.executableName === undefined || o.executableName === 'Craftorio', `${platform}: executable name`);
    const info = o.extendInfo || {};
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      assert.ok(info[key] === undefined || info[key] === 'Craftorio', `${platform}: ${key}`);
    }
  }
});
