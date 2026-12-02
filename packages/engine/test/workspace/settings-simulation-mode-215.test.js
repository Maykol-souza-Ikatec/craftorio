// #215 acceptance tests (written before the code): today's "Developer mode" (the Simulation checkboxes,
// simulated runs/PO/Oracle/filing) becomes "Simulation mode" (settings.simulationMode), and a new
// "Developer mode" (settings.developerMode) shows the lab screens. Seam: the settings a workspace reads
// and writes (packages/engine/domains/workspace/settings.js readSettings / writeSettings / DEFAULT_SETTINGS).
//
// Contract assumed (the developer implements it):
// - DEFAULT_SETTINGS has simulationMode: false and developerMode: false (a new workspace reads both off).
// - a settings.json saved before #215 with developerMode: true and no simulationMode key meant
//   simulation: it reads as simulationMode: true, developerMode: false. Once simulationMode is saved
//   (any later write), the two are the owner's: developerMode: true set by hand stays true.
// - the two switches are independent (simulation on + developer off, simulation off + developer on).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const settingsModule = () => require('@craftorio/engine/domains/workspace/settings');

function tempWs(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-215-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { settings: path.join(dir, 'settings.json') };
}
const saveRaw = (ws, obj) => fs.writeFileSync(ws.settings, JSON.stringify(obj, null, 2));
const modes = (s) => ({ simulationMode: s.simulationMode, developerMode: s.developerMode });

test('#215 defaults: simulationMode and developerMode are both off', () => {
  const { DEFAULT_SETTINGS } = settingsModule();
  assert.deepEqual(modes(DEFAULT_SETTINGS), { simulationMode: false, developerMode: false });
});

test('#215 a new workspace (no settings.json) reads Simulation mode off and Developer mode off', (t) => {
  const { readSettings } = settingsModule();
  assert.deepEqual(modes(readSettings(tempWs(t))), { simulationMode: false, developerMode: false });
});

test('#215 migration: a saved developerMode true with no simulationMode reads as Simulation mode on, Developer mode off', (t) => {
  const { readSettings } = settingsModule();
  const ws = tempWs(t);
  saveRaw(ws, { setupDone: true, developerMode: true });
  assert.deepEqual(modes(readSettings(ws)), { simulationMode: true, developerMode: false });
});

test('#215 migration: a saved developerMode false with no simulationMode reads both off', (t) => {
  const { readSettings } = settingsModule();
  const ws = tempWs(t);
  saveRaw(ws, { setupDone: true, developerMode: false });
  assert.deepEqual(modes(readSettings(ws)), { simulationMode: false, developerMode: false });
});

test('#215 migration happens once: after a save, Developer mode turned on by hand stays on (and Simulation mode stays on)', (t) => {
  const { readSettings, writeSettings, savedSettings } = settingsModule();
  const ws = tempWs(t);
  saveRaw(ws, { setupDone: true, developerMode: true });
  writeSettings(ws, { developerMode: true });
  assert.deepEqual(modes(readSettings(ws)), { simulationMode: true, developerMode: true });
  // and the file now carries both, so a later read never migrates again
  assert.deepEqual(modes(savedSettings(ws)), { simulationMode: true, developerMode: true });
  assert.deepEqual(modes(readSettings(ws)), { simulationMode: true, developerMode: true });
});

test('#215 a write of anything else after the migration saves the migrated values', (t) => {
  const { readSettings, writeSettings, savedSettings } = settingsModule();
  const ws = tempWs(t);
  saveRaw(ws, { setupDone: true, developerMode: true });
  writeSettings(ws, { keepAwake: true });
  assert.deepEqual(modes(savedSettings(ws)), { simulationMode: true, developerMode: false });
  assert.deepEqual(modes(readSettings(ws)), { simulationMode: true, developerMode: false });
});

test('#215 independent, as saved: simulation on + developer off, and simulation off + developer on, read back as they are', (t) => {
  const { readSettings } = settingsModule();
  const a = tempWs(t);
  saveRaw(a, { setupDone: true, simulationMode: true, developerMode: false });
  assert.deepEqual(modes(readSettings(a)), { simulationMode: true, developerMode: false });
  const b = tempWs(t);
  saveRaw(b, { setupDone: true, simulationMode: false, developerMode: true });
  assert.deepEqual(modes(readSettings(b)), { simulationMode: false, developerMode: true });
});

test('#215 independent, as written: each switch turns on alone', (t) => {
  const { readSettings, writeSettings } = settingsModule();
  const a = tempWs(t);
  assert.deepEqual(modes(writeSettings(a, { simulationMode: true })), { simulationMode: true, developerMode: false });
  assert.deepEqual(modes(readSettings(a)), { simulationMode: true, developerMode: false });
  const b = tempWs(t);
  assert.deepEqual(modes(writeSettings(b, { developerMode: true })), { simulationMode: false, developerMode: true });
  assert.deepEqual(modes(readSettings(b)), { simulationMode: false, developerMode: true });
});
