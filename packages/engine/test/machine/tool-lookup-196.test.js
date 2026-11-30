// #196: a tool the one-click install downloaded into Craftorio's tools folder (tool-download.js toolsBinDir) is
// found: by the CLI lookup the Security tab reads (security-run.js findCli, which says "installed") and in the
// PATH every run, terminal and agent gets (providers.js withCliPath, the spawn env of #397).
// The contract this file pins (tool-download.js does not exist yet: it is required inside each test):
// - toolsBinDir() without a data folder: the folder installTool uses by default and the lookup searches, read
//   at call time under the OS's per-user app data folder (as speech.js modelsDir: $XDG_CONFIG_HOME or
//   ~/.config on Linux, ~/Library/Application Support on macOS, %APPDATA% on Windows), so a test isolates it
//   through HOME / XDG_CONFIG_HOME / APPDATA.
// - findCli(cli) resolves an executable in that folder; withCliPath(env, platform) appends that folder (when it
//   exists) after the env's own PATH entries, once.
// macOS and Linux only (Windows installs with winget, its lookup is unchanged).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { insideFolder } = require('../../domains/machine/platform-paths');
const { withCliPath } = require('../../engine/providers');
const { findCli } = require('../../domains/security/security-run');

const load = () => require('../../domains/machine/tool-download');
const POSIX_ONLY = { skip: process.platform === 'win32' ? 'Windows installs these tools with winget' : false };
const FAKE = 'craftorio-fake-tool-196';

function isolatedData(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-lookup-196-'));
  const saved = {};
  for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'XDG_CONFIG_HOME']) saved[k] = process.env[k];
  process.env.HOME = path.join(dir, 'home');
  process.env.USERPROFILE = path.join(dir, 'home');
  process.env.APPDATA = path.join(dir, 'home', 'AppData', 'Roaming');
  process.env.XDG_CONFIG_HOME = path.join(dir, 'home', '.config');
  fs.mkdirSync(process.env.HOME, { recursive: true });
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const bin = load().toolsBinDir();
  assert.ok(insideFolder(bin, dir), `the default tools folder follows the isolated home: ${bin}`);
  fs.mkdirSync(bin, { recursive: true });
  return { dir, bin };
}

const entries = (env) => String(env.PATH || '').split(path.delimiter).filter(Boolean);

test('#196 the Security tab\'s lookup finds an executable in Craftorio\'s tools folder', POSIX_ONLY, async (t) => {
  const { bin } = isolatedData(t);
  const file = path.join(bin, FAKE);
  fs.writeFileSync(file, '#!/bin/sh\necho fake\n', { mode: 0o755 });
  const found = await findCli(FAKE);
  assert.equal(found?.file, file);
});

test('#196 the PATH runs and agents get includes the tools folder once, after their own entries (Linux and macOS)', POSIX_ONLY, (t) => {
  const { dir, bin } = isolatedData(t);
  const own = path.join(dir, 'own-bin');
  for (const platform of ['linux', 'darwin']) {
    const list = entries(withCliPath({ PATH: own }, platform));
    assert.equal(list[0], own, platform);
    assert.equal(list.filter((p) => p === bin).length, 1, `${platform}: ${list.join(path.delimiter)}`);
  }
});
