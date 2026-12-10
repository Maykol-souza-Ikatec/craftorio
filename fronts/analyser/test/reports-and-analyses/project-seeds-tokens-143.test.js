// #143 acceptance tests (written before the code): the Reports tab's runs (the project's seeds,
// fronts/analyser/views/project/project-seeds.js) say their cost and their estimate in tokens by
// default, in dollars with the setting. The module runs in a mini DOM with a fake window.api returning
// literal rows, as project-seeds-360.test.js does.
//
// Contract assumed (the developer implements it):
// - settings.costUnit: 'tokens' (default, also when missing) | 'dollars', read from state.settings.
// - a seed's run (listSeeds' row.lastRun, seedHistory's entries) carries `tokens` next to `costUsd`, in
//   the sessions' shape ({ input, output, cache_read, cache_write }); its figure is input + output.
// - seedEstimate answers `{ costUsd, tokens, free }`, `tokens` the estimated input + output (a number).
// - tokens: "<figure> tokens" (I18n.formatTokens) where US$ is shown today (the row's last run, Run's
//   confirmation); dollars: as today (the app's fmtUsd).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);

// a seed run on the Oracle: 800k + 150k = 950k tokens (3M of cache), US$ 0.12
const LAST_RUN = { date: '2026-10-01T10:00:00Z', costUsd: 0.12, tokens: { input: 800000, output: 150000, cache_read: 3000000, cache_write: 0 }, source: 'oracle' };
const ROWS = [
  { id: 'dependency-map', name: 'dependency-map', summary: 'The dependency map.', cost: 'one Oracle turn', lastRun: LAST_RUN, tool: null, commitsSince: 3 },
  { id: 'churn-complexity', name: 'churn-complexity', summary: 'Churn against complexity.', cost: 'one Oracle turn', lastRun: null, tool: null, commitsSince: null },
];

function loadWindow(settings) {
  const asked = [];
  const api = {
    listSeeds: async () => ROWS.map((r) => JSON.parse(JSON.stringify(r))),
    seedEstimate: async () => ({ costUsd: 0.1, tokens: 1200000, free: false }),
    runSeed: async () => ({ date: '2026-10-15T10:00:00Z', source: 'oracle', costUsd: 0.1, simulated: false }),
    seedHistory: async () => [LAST_RUN],
    seedResult: async () => ({ html: '<p>x</p>', model: { nodes: [] } }),
    onEvent: () => () => {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    confirm: (message) => { asked.push(String(message)); return false; },
    api,
    state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture' }], simulationOnly: false, ...(settings ? { settings } : {}) },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${n}`, showToast: () => {},
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'json-schema.js'), 'utf8'), sandbox, { filename: 'json-schema.js' });
  vm.runInContext(fs.readFileSync(pageFileOf('views/project/project-seeds.js'), 'utf8'), sandbox, { filename: 'project-seeds.js' });
  const PS = sandbox.ProjectSeeds;
  assert.equal(typeof PS?.show, 'function', 'window.ProjectSeeds.show');
  if (typeof PS.onClick === 'function') dom.document.addEventListener('click', (e) => PS.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, asked, click };
}

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const q = (box, id) => box.querySelector(`[data-testid="${id}"]`);
const text = (el) => String(el?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

async function shown(settings) {
  const w = loadWindow(settings);
  await w.PS.show('p1', w.box);
  await settle();
  return w;
}
// Run on the never-run seed: the confirmation it asks before calling a real model
async function confirmation(settings) {
  const w = await shown(settings);
  w.click(q(w.box, 'seed-run-churn-complexity'));
  await settle();
  assert.equal(w.asked.length, 1, 'Run asks once before calling a real model');
  return w.asked[0];
}

test('#143 Reports tab: by default a seed\'s last run says its cost in tokens (input + output)', async () => {
  const row = text(q((await shown()).box, 'seed-dependency-map'));
  assert.match(row, /950k\s*tokens/);
  assert.doesNotMatch(row, /US\$/);
});

test('#143 Reports tab: by default Run\'s confirmation gives the estimate in tokens', async () => {
  const asked = await confirmation();
  assert.match(asked, /1[.,]2M\s*tokens/);
  assert.doesNotMatch(asked, /\$/);
});

test('#143 Reports tab with Dollars: the last run and the estimate read in US$ as today', async () => {
  const row = text(q((await shown({ costUnit: 'dollars' })).box, 'seed-dependency-map'));
  assert.match(row, /US\$ 0\.12/);
  assert.doesNotMatch(row, /tokens/);
  assert.match(await confirmation({ costUnit: 'dollars' }), /US\$ 0\.1/);
});
