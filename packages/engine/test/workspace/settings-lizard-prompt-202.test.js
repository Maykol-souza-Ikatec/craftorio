// #202 acceptance (written before the code): "Don't ask again" for the lizard install prompt is a setting of this
// machine (the workspace's settings.json, packages/engine/domains/workspace/settings.js), on by default, and the
// setting can undo it.
// The contract this file pins (an assumption, the developer implements it): DEFAULT_SETTINGS.askInstallLizard = true;
// writeSettings(ws, { askInstallLizard: false }) keeps it (writeSettings drops the keys DEFAULT_SETTINGS lacks).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function tmpWs(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-202-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { root: dir, settings: path.join(dir, 'settings.json') };
}

test('#202 the lizard prompt is asked by default', (t) => {
  const settings = require('../../domains/workspace/settings');
  assert.equal(settings.DEFAULT_SETTINGS.askInstallLizard, true);
  assert.equal(settings.readSettings(tmpWs(t)).askInstallLizard, true);
});

test('#202 "Don\'t ask again" is kept on this machine, and the setting can turn the prompt back on', (t) => {
  const settings = require('../../domains/workspace/settings');
  const ws = tmpWs(t);
  settings.writeSettings(ws, { askInstallLizard: false });
  assert.equal(settings.readSettings(ws).askInstallLizard, false);
  settings.writeSettings(ws, { askInstallLizard: true });
  assert.equal(settings.readSettings(ws).askInstallLizard, true);
});
