// #309: the run's context guard rail (settings.contextGuardRail, around 200M tokens of context read) is
// editable in Settings › Execution: the execution page (data-spage="execution") holds a number input
// data-testid="setting-context-guard-rail" (in millions). Seam: the Settings markup
// (packages/ui-kit/views/settings/settings-markup.js window.SettingsMarkup, drawn in a vm with the real
// select.js and the English catalog, as renderer-settings-sections.test.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { t } = require('../settings-source-329');
const { elements } = require('../page-pieces');
const { withIcons } = require('../kit-icons');

const DIR = path.join(__dirname, '..', '..', 'views', 'settings');

function drawnMarkup() {
  const sandbox = { t, selfHealingHtml: () => '', appUpdateHtml: () => '', console };
  sandbox.window = sandbox;
  sandbox.Select = require('../../select');
  vm.createContext(withIcons(sandbox));
  vm.runInContext(fs.readFileSync(path.join(DIR, 'settings-markup.js'), 'utf8'), sandbox);
  return String(sandbox.SettingsMarkup());
}
const pageOf = (el) => { for (let n = el?.parent; n; n = n.parent) if ('data-spage' in n.attrs) return n.attrs['data-spage']; return null; };

test('#309 Settings › Execution has a number input for the context guard rail', () => {
  const inputs = elements(drawnMarkup()).filter((e) => e.attrs['data-testid'] === 'setting-context-guard-rail');
  assert.equal(inputs.length, 1, 'one input data-testid="setting-context-guard-rail"');
  assert.equal(inputs[0].name, 'input');
  assert.equal(inputs[0].attrs.type, 'number');
  assert.equal(pageOf(inputs[0]), 'execution');
});
