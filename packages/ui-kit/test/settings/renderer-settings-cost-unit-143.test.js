// #143 acceptance tests (written before the code): Settings has "Show costs in: Tokens / Dollars"
// (pt-BR "Mostrar custos em: Tokens / Dólares"), tokens by default.
// Seams: the Settings markup (packages/ui-kit/views/settings/settings-markup.js window.SettingsMarkup, drawn
// in a vm with the real select.js and the English catalog, as renderer-settings-lizard-202.test.js does),
// the settings a new workspace reads (packages/engine/domains/workspace/settings.js readSettings), the
// service's settings:get / settings:set, and the catalogs packages/shared/i18n/en.json and pt-BR.json.
// That the screens follow the setting at once: renderer-cost-tokens-143.test.js.
//
// Contract assumed (the developer implements it):
// - settings.costUnit: 'tokens' | 'dollars', 'tokens' in DEFAULT_SETTINGS (a new workspace, and one
//   whose settings.json has no costUnit, reads 'tokens').
// - Settings › General has one radio group with data-testid="settings-cost-unit" (the same id the
//   E2E scenarios of features/costs.feature use) whose radios have the values "tokens" and "dollars", labelled "Tokens" and "Dollars",
//   in a row labelled "Show costs in"; a change saves { costUnit } with api.setSettings.
// - the catalog keys are the developer's; en.json has the texts "Show costs in" (a trailing colon
//   allowed), "Tokens", "Dollars", and pt-BR.json has, under the same keys, "Mostrar custos em",
//   "Tokens", "Dólares".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { t } = require('../settings-source-329');
const { findEl, decode } = require('../page-pieces');
const { withIcons } = require('../kit-icons');

const DIR = path.join(__dirname, '..', '..', 'views', 'settings');
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'i18n', `${lang}.json`), 'utf8'));

function drawnMarkup() {
  const sandbox = { t, selfHealingHtml: () => '', appUpdateHtml: () => '', console };
  sandbox.window = sandbox;
  sandbox.Select = require('../../select');
  vm.createContext(withIcons(sandbox));
  vm.runInContext(fs.readFileSync(path.join(DIR, 'settings-markup.js'), 'utf8'), sandbox);
  return String(sandbox.SettingsMarkup());
}
const plain = (html) => decode(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

test('#143 Settings: a "Show costs in" control offers Tokens and Dollars', () => {
  const html = drawnMarkup();
  const control = findEl(html, (e) => e.attrs['data-testid'] === 'settings-cost-unit');
  assert.ok(control, 'data-testid="settings-cost-unit" is drawn');
  assert.match(control.outer, /type="radio"/);
  assert.match(control.outer, /value="tokens"/);
  assert.match(control.outer, /value="dollars"/);
  assert.match(plain(control.outer), /Tokens/);
  assert.match(plain(control.outer), /Dollars/);
  assert.match(plain(html), /Show costs in/);
});

test('#143 settings: a new workspace shows costs in tokens', (t2) => {
  const { readSettings } = require('@craftorio/engine/domains/workspace/settings');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-143-'));
  t2.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(readSettings({ settings: path.join(dir, 'settings.json') }).costUnit, 'tokens');
});

test('#143 settings: Settings can switch to dollars and back, and the choice is kept', (t2) => {
  const { makeService } = require('@craftorio/engine/test/service/helpers');
  const { api } = makeService(t2);
  assert.equal(api['settings:get']().costUnit, 'tokens');
  api['settings:set']({ costUnit: 'dollars' });
  assert.equal(api['settings:get']().costUnit, 'dollars');
  api['settings:set']({ costUnit: 'tokens' });
  assert.equal(api['settings:get']().costUnit, 'tokens');
});

test('#143 i18n: "Show costs in: Tokens / Dollars" in en and "Mostrar custos em: Tokens / Dólares" in pt-BR', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const keyOf = (re, prefix = '') => Object.keys(en).find((k) => k.startsWith(prefix) && typeof en[k] === 'string' && re.test(en[k]));
  const label = keyOf(/^Show costs in:?$/);
  // the choices' keys next to the label's (same prefix) first: "Tokens" is already a text elsewhere
  const prefix = String(label || '').replace(/[^.]*$/, '');
  const near = (re) => (label && keyOf(re, prefix)) || keyOf(re);
  const dollars = near(/^Dollars$/);
  const tokens = near(/^Tokens$/);
  assert.ok(label && dollars && tokens, `en.json has "Show costs in", "Tokens" and "Dollars" (found: ${label}, ${tokens}, ${dollars})`);
  assert.match(String(pt[label]), /^Mostrar custos em:?$/);
  assert.equal(pt[dollars], 'Dólares');
  assert.equal(pt[tokens], 'Tokens');
});
