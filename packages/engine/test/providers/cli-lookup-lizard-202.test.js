// #202 acceptance (written before the code): packages/engine/engine/providers.js resolveCommand finds a lizard that
// `pip install --user` just put in the user's scripts folder, without restarting the app: ~/.local/bin on Linux,
// %APPDATA%\Python\Python3x\Scripts on Windows (any Python 3.x folder there).
// Each case runs in its own Node process, the platform faked there as in cli-lookup-316.test.js, with an isolated
// home / APPDATA and a PATH that holds nothing; the process looks lizard up once (not installed), then the fake
// lizard is created, then the same process looks it up again (no restart). No real lizard, no real install.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PROVIDERS = path.join(__dirname, '..', '..', 'engine', 'providers.js');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-lookup-202-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// resolveCommand('lizard') before and after the file `create` is written (mode 0o755), in one process
function lookupBeforeAndAfter({ platform, env, create }) {
  const script = `
    Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)} });
    const fs = require('fs');
    const path = require('path');
    const { resolveCommand } = require(${JSON.stringify(PROVIDERS)});
    const first = resolveCommand('lizard');
    const file = ${JSON.stringify(create)};
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '#!/bin/sh\\necho fake lizard\\n');
    fs.chmodSync(file, 0o755);
    const second = resolveCommand('lizard');
    process.stdout.write('\\n@@' + JSON.stringify({ first, second }));
  `;
  const out = execFileSync(process.execPath, ['-e', script], {
    env: { ...process.env, CRAFTORIO_SIMULATION_ONLY: '1', ...env },
    encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out.slice(out.lastIndexOf('\n@@') + 3));
}

test('#202 Linux: a lizard installed with pip --user in ~/.local/bin is found without a restart', { skip: process.platform === 'win32' && 'needs an executable bit' }, (t) => {
  const dir = tmp(t);
  const home = path.join(dir, 'home');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const file = path.join(home, '.local', 'bin', 'lizard');
  const { first, second } = lookupBeforeAndAfter({
    platform: 'linux',
    env: { HOME: home, USERPROFILE: home, PATH: bin, SHELL: path.join(home, 'no-such-shell') },
    create: file,
  });
  assert.equal(first, null, 'not installed before');
  assert.deepEqual(second, { file, shell: false });
});

test('#202 Windows: a lizard installed with pip --user in %APPDATA%\\Python\\Python312\\Scripts is found without a restart', (t) => {
  const dir = tmp(t);
  const home = path.join(dir, 'home');
  const appData = path.join(dir, 'AppData', 'Roaming');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  const file = path.join(appData, 'Python', 'Python312', 'Scripts', 'lizard.exe');
  const { first, second } = lookupBeforeAndAfter({
    platform: 'win32',
    env: { HOME: home, USERPROFILE: home, APPDATA: appData, PATH: bin, Path: bin },
    create: file,
  });
  assert.equal(first, null, 'not installed before');
  assert.ok(second, 'found after the install, in the same process');
  assert.equal(path.resolve(second.file), path.resolve(file));
});

// #202 review: the Microsoft Store's Python keeps `pip install --user` scripts in its package folder
test('#202 Windows: a lizard installed with the Microsoft Store Python\'s pip --user is found without a restart', (t) => {
  const dir = tmp(t);
  const home = path.join(dir, 'home');
  const appData = path.join(dir, 'AppData', 'Roaming');
  const localAppData = path.join(dir, 'AppData', 'Local');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(appData, { recursive: true });
  // the Store package folder exists before the install (Python is there), its Scripts folder comes with lizard
  const pkg = path.join(localAppData, 'Packages', 'PythonSoftwareFoundation.Python.3.12_qbz5n2kfra8p0');
  fs.mkdirSync(path.join(pkg, 'LocalCache', 'local-packages', 'Python312'), { recursive: true });
  const file = path.join(pkg, 'LocalCache', 'local-packages', 'Python312', 'Scripts', 'lizard.exe');
  const { first, second } = lookupBeforeAndAfter({
    platform: 'win32',
    env: { HOME: home, USERPROFILE: home, APPDATA: appData, LOCALAPPDATA: localAppData, PATH: bin, Path: bin },
    create: file,
  });
  assert.equal(first, null, 'not installed before');
  assert.ok(second, 'found after the install, in the same process');
  assert.equal(path.resolve(second.file), path.resolve(file));
});

test('#202 Windows: a Packages folder that is not the Store Python\'s is not searched', (t) => {
  const dir = tmp(t);
  const home = path.join(dir, 'home');
  const localAppData = path.join(dir, 'AppData', 'Local');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  const file = path.join(localAppData, 'Packages', 'SomeVendor.OtherApp_abc', 'LocalCache', 'local-packages', 'Python312', 'Scripts', 'lizard.exe');
  const { first, second } = lookupBeforeAndAfter({
    platform: 'win32',
    env: { HOME: home, USERPROFILE: home, LOCALAPPDATA: localAppData, PATH: bin, Path: bin },
    create: file,
  });
  assert.equal(first, null);
  assert.equal(second, null);
});
