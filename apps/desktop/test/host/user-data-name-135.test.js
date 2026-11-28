// #135: the host names the app Craftorio (app.setName) but keeps the user data folder it always had,
// <appData>/craftorio (on Linux "Craftorio" would be a new, empty folder). Only Electron's default folder
// moves: --user-data-dir (scripts/smoke-package.js) and an earlier app.setPath (a test fixture) stay, and
// CRAFTORIO_USER_DATA still wins outside the packaged app. main.js requires Electron at load, so like
// capture-mockup-region-836.test.js this slices its setup (from the name to the CRAFTORIO_USER_DATA
// override) and evaluates it with a fake `app` (the Electron boundary). Results are compared as strings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const mainSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'host', 'main.js'), 'utf8');
const APPDATA = path.resolve('/home/u/.config');

function setupSource() {
  const start = mainSrc.search(/^.*\bapp\.(getPath\('userData'\)|commandLine\.hasSwitch\('user-data-dir'\)|setName\()/m);
  assert.ok(start >= 0, 'main.js names the app');
  const end = mainSrc.indexOf('\n', mainSrc.search(/^.*process\.env\.CRAFTORIO_USER_DATA\) app\.setPath\('userData'/m));
  assert.ok(end > start, 'main.js applies CRAFTORIO_USER_DATA after naming the app');
  return mainSrc.slice(start, end); // the regex is line-anchored: start is the first statement's line
}

// Runs the setup with Electron's state before main.js: the app's name (package.json productName) and,
// unless given, the default user data folder <appData>/<name>.
function boot({ name = 'Craftorio', userData, switches = [], packaged = false, env = {} } = {}) {
  const paths = { appData: APPDATA, userData: userData || path.join(APPDATA, name) };
  let appName = name;
  const app = {
    isPackaged: packaged,
    getName: () => appName,
    setName: (n) => { appName = n; },
    getPath: (k) => paths[k],
    setPath: (k, v) => { paths[k] = v; },
    commandLine: { hasSwitch: (s) => switches.includes(s), getSwitchValue: () => '' },
    exit: () => { throw new Error('app.exit'); },
  };
  vm.runInNewContext(setupSource(), { app, path, process: { env, platform: 'linux' }, console: { log() {}, warn() {} } });
  return { name: appName, userData: paths.userData };
}

test('#135 from Electron\'s default folder, the user data goes to <appData>/craftorio and the name is Craftorio', () => {
  assert.deepEqual(boot(), { name: 'Craftorio', userData: path.join(APPDATA, 'craftorio') });
});

test('#135 the packaged app keeps <appData>/craftorio too, and ignores CRAFTORIO_USER_DATA', () => {
  assert.deepEqual(boot({ packaged: true, env: { CRAFTORIO_USER_DATA: '/scratch/ud' } }), { name: 'Craftorio', userData: path.join(APPDATA, 'craftorio') });
});

test('#135 a folder given with --user-data-dir stays', () => {
  const custom = path.resolve('/tmp/smoke-ud');
  assert.deepEqual(boot({ userData: custom, switches: ['user-data-dir'] }), { name: 'Craftorio', userData: custom });
});

test('#135 a folder set with app.setPath before main.js stays', () => {
  const fixture = path.resolve('/tmp/voice-check-ud');
  assert.deepEqual(boot({ userData: fixture }), { name: 'Craftorio', userData: fixture });
});

test('#135 CRAFTORIO_USER_DATA still wins from source', () => {
  assert.deepEqual(boot({ env: { CRAFTORIO_USER_DATA: '/scratch/ud' } }), { name: 'Craftorio', userData: path.resolve('/scratch/ud') });
});
