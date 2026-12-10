// #215 acceptance tests (written before the code): Settings › Advanced (Execution, before the page of sections) has two switches, Simulation mode
// (today's Developer mode: the Simulation checkboxes, simulated runs) and a new Developer mode (the lab
// screens), each with its help text.
// Seam: the Settings markup (packages/ui-kit/views/settings/settings-markup.js window.SettingsMarkup,
// drawn in a vm with the real select.js and the English catalog, as renderer-settings-cost-unit-143.test.js does).
//
// Contract assumed (the developer implements it):
// - the Advanced page (data-spage="advanced") has an `.s-row` with a switch input
//   data-setting="simulationMode" (data-testid="settings-simulation-mode") labelled "Simulation mode" whose
//   help speaks of simulation, and one with data-setting="developerMode" (data-testid="settings-developer-mode")
//   labelled "Developer mode" whose help speaks of the lab screens (lab / Inbox / Discovery / Errors), not of simulation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { t } = require('../settings-source-329');
const { elements, visibleText } = require('../page-pieces');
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

const ancestor = (el, pred) => { for (let n = el?.parent; n; n = n.parent) if (pred(n)) return n; return null; };
const hasClass = (el, c) => String(el.attrs.class || '').split(/\s+/).includes(c);

// the switch of a setting: { page (its data-spage), label (bold text), help (the rest of the label), type }
function switchOf(html, setting) {
  const input = elements(html).find((e) => e.name === 'input' && e.attrs['data-setting'] === setting);
  if (!input) return null;
  const row = ancestor(input, (n) => hasClass(n, 's-row'));
  const page = ancestor(input, (n) => 'data-spage' in n.attrs);
  const labelBox = row && elements(row.outer).find((e) => hasClass(e, 's-label'));
  const bold = labelBox && elements(labelBox.outer).find((e) => e.name === 'b');
  const label = bold ? visibleText(bold.inner) : '';
  const all = labelBox ? visibleText(labelBox.inner) : '';
  return { page: page?.attrs['data-spage'] || null, type: input.attrs.type || '', testid: input.attrs['data-testid'] || null, label, help: all.slice(label.length).trim() };
}

test('#215 Settings › Advanced: a "Simulation mode" switch (simulationMode) with a help text about simulation', () => {
  const sw = switchOf(drawnMarkup(), 'simulationMode');
  assert.ok(sw, 'an input data-setting="simulationMode" is drawn');
  assert.equal(sw.page, 'advanced');
  assert.equal(sw.type, 'checkbox');
  assert.equal(sw.label, 'Simulation mode');
  assert.equal(sw.testid, 'settings-simulation-mode'); // the id the E2E steps use (features/steps/setup.steps.js)
  assert.ok(sw.help.length > 10, `it has a help text (got "${sw.help}")`);
  assert.match(sw.help, /simulat/i);
});

test('#215 Settings › Advanced: a "Developer mode" switch (developerMode) whose help speaks of the lab screens, not of simulation', () => {
  const sw = switchOf(drawnMarkup(), 'developerMode');
  assert.ok(sw, 'an input data-setting="developerMode" is drawn');
  assert.equal(sw.page, 'advanced');
  assert.equal(sw.type, 'checkbox');
  assert.equal(sw.label, 'Developer mode');
  assert.equal(sw.testid, 'settings-developer-mode'); // features/steps/lab-screens.steps.js
  assert.ok(sw.help.length > 10, `it has a help text (got "${sw.help}")`);
  assert.doesNotMatch(sw.help, /simulat/i);
  assert.match(sw.help, /lab|Inbox|Discovery|Errors/i);
});
