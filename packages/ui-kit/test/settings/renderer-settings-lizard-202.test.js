// #202 review: Settings has the switch that undoes the Quality tab's "Don't ask again" (askInstallLizard).
// Seams: the Settings markup (packages/ui-kit/views/settings/settings-markup.js window.SettingsMarkup, drawn in a vm
// with the real select.js and the English catalog, as renderer-settings-base-check-85.test.js does), settings.js's
// fill and onchange of the [data-setting] switches (pulled out of the source, as renderer-settings.test.js does), the
// settings a new workspace reads (packages/engine/domains/workspace/settings.js readSettings) and the service's
// settings:set / settings:get (as fronts/analyser/test/city-and-quality/city-glow-setting-450.test.js tests cityGlow).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { t } = require('../settings-source-329');
const { withIcons } = require('../kit-icons');

const DIR = path.join(__dirname, '..', '..', 'views', 'settings');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

function drawnMarkup() {
  const sandbox = { t, selfHealingHtml: () => '', appUpdateHtml: () => '', console };
  sandbox.window = sandbox;
  sandbox.Select = require('../../select');
  vm.createContext(withIcons(sandbox));
  vm.runInContext(read('settings-markup.js'), sandbox);
  return String(sandbox.SettingsMarkup());
}

// settings.js's [data-setting] onchange, bound to one fake switch: { box, saved, sandbox }
function boundSwitch(setting, settings = {}) {
  const src = read('settings.js');
  const handler = /document\.querySelectorAll\('\[data-setting\]'\)\.forEach\(\(el\) => \(el\.onchange = async \(\) => \{[\s\S]*?\n {4}\}\)\);/.exec(src);
  assert.ok(handler, 'the [data-setting] switches\' onchange not found in settings.js: the source moved');
  const box = { dataset: { setting }, checked: true, onchange: null };
  const saved = [];
  const sandbox = {
    state: { settings: { ...settings } },
    document: { querySelectorAll: (sel) => (sel === '[data-setting]' ? [box] : []) },
    api: { setSettings: async (patch) => { saved.push(JSON.stringify(patch)); return { ...sandbox.state.settings, ...patch }; } },
    applyDeveloperMode() {}, refreshControlChannel() {}, window: {},
  };
  vm.createContext(withIcons(sandbox));
  vm.runInContext(handler[0], sandbox);
  return { box, saved, sandbox };
}

test('#202 Settings: the markup has the askInstallLizard checkbox', () => {
  const html = drawnMarkup();
  const input = /<input\b[^>]*data-setting="askInstallLizard"[^>]*>/.exec(html);
  assert.ok(input, 'an <input data-setting="askInstallLizard"> is drawn');
  assert.match(input[0], /type="checkbox"/);
  assert.match(input[0], /data-testid="setting-ask-install-lizard"/);
});

test('#202 Settings: a new workspace shows the askInstallLizard switch ticked', (t2) => {
  const { readSettings } = require('@craftorio/engine/domains/workspace/settings');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-202-'));
  t2.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = readSettings({ settings: path.join(dir, 'settings.json') });
  const fill = /document\.querySelectorAll\('\[data-setting\]'\)\.forEach\(\(el\) => \(el\.checked = [^\n]*/.exec(read('settings.js'));
  assert.ok(fill, 'the [data-setting] switches\' fill not found in settings.js: the source moved');
  const box = { dataset: { setting: 'askInstallLizard' }, checked: false };
  const sandbox = { state: { settings }, document: { querySelectorAll: (sel) => (sel === '[data-setting]' ? [box] : []) } };
  vm.createContext(withIcons(sandbox));
  vm.runInContext(fill[0], sandbox);
  assert.equal(box.checked, true);
});

test('#202 Settings: toggling the switch saves askInstallLizard (off, then on again)', async () => {
  const { box, saved, sandbox } = boundSwitch('askInstallLizard', { askInstallLizard: true });
  assert.equal(typeof box.onchange, 'function', 'the switch has its onchange');
  box.checked = false;
  await box.onchange();
  box.checked = true;
  await box.onchange();
  assert.deepEqual(saved, ['{"askInstallLizard":false}', '{"askInstallLizard":true}']);
  assert.equal(sandbox.state.settings.askInstallLizard, true);
});

test('#202 settings: askInstallLizard is on by default, Settings can turn it off and back on', (t2) => {
  const { makeService } = require('@craftorio/engine/test/service/helpers');
  const { api } = makeService(t2);
  assert.equal(api['settings:get']().askInstallLizard, true);
  api['settings:set']({ askInstallLizard: false });
  assert.equal(api['settings:get']().askInstallLizard, false);
  api['settings:set']({ askInstallLizard: true });
  assert.equal(api['settings:get']().askInstallLizard, true);
});
