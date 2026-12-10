// The Reports tab's head (fronts/analyser/views/project/project-seeds.js, the project screen's tabs): "Run all"
// and "Update the stale ones (n)" add the estimates up, ask once when a real model is called, then run the seeds
// one after the other; a stale seed is one never run, failed, or with commits since its last run (a tool's free
// run is not). In a mini DOM, loaded as project-seeds-360.test.js loads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

const ROWS = [
  { id: 'churn-complexity', name: 'churn-complexity', summary: 'Churn.', lastRun: { date: '2026-11-27T10:00:00Z', costUsd: 0.2, source: 'oracle' }, tool: null, commitsSince: 0 },
  { id: 'dependency-map', name: 'dependency-map', summary: 'Deps.', lastRun: { date: '2026-11-20T10:00:00Z', costUsd: 0.3, source: 'oracle' }, tool: null, commitsSince: 12 },
  { id: 'pipeline-anatomy', name: 'pipeline-anatomy', summary: 'CI.', lastRun: null, tool: null, commitsSince: null },
  { id: 'quality-gate-report', name: 'quality-gate-report', summary: 'Gate.', lastRun: { date: '2026-11-21T10:00:00Z', costUsd: 0, source: 'tool' }, tool: 'node tools/gate.js', commitsSince: 4 },
];

function loadWindow({ simulationOnly = false, confirm = () => true, estimate = null } = {}) {
  const runs = [];
  const asked = [];
  const api = {
    listSeeds: async () => ROWS.map((r) => ({ ...r })),
    seedEstimate: async ({ seedId }) => (estimate ? estimate(seedId) : { costUsd: 0.25, free: seedId === 'quality-gate-report' }),
    runSeed: async ({ seedId }) => { runs.push(seedId); return { date: '2026-11-28T10:00:00Z', source: 'oracle', costUsd: 0.25 }; },
    seedHistory: async () => [],
    onEvent: () => () => {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    confirm: (msg) => { asked.push(String(msg)); return confirm(msg); },
    api, state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture' }], simulationOnly },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${Number(n).toFixed(2)}`, showToast: () => {},
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'json-schema.js'), 'utf8'), sandbox, { filename: 'json-schema.js' });
  vm.runInContext(fs.readFileSync(pageFileOf('views/project/project-seeds.js'), 'utf8'), sandbox, { filename: 'project-seeds.js' });
  const PS = sandbox.ProjectSeeds;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, runs, asked, click };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const q = (box, id) => box.querySelector(`[data-testid="${id}"]`);
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function shown(opts) {
  const w = loadWindow(opts);
  await w.PS.show('p1', w.box);
  await settle();
  return w;
}

test('isStale: never run, failed, or commits since; a tool is free and never stale', () => {
  const { PS } = loadWindow();
  assert.deepEqual(ROWS.map((r) => PS.isStale(r)), [false, true, true, false]);
  assert.equal(PS.isStale({ ...ROWS[0], error: 'gh: not logged in' }), true);
});

test('the head says "Update the stale ones (2)" and "Run all"', async () => {
  const w = await shown();
  assert.equal(text(q(w.box, 'seed-run-stale')), 'Update the stale ones (2)');
  assert.equal(text(q(w.box, 'seed-run-all')), 'Run all');
});

test('"Run all" asks once with the paid total, then runs every seed one after the other', async () => {
  const w = await shown();
  w.click(q(w.box, 'seed-run-all'));
  await settle();
  assert.equal(w.asked.length, 1, 'one confirmation');
  assert.match(w.asked[0], /4 reports/);
  assert.match(w.asked[0], /3 of them call a real model/);
  assert.match(w.asked[0], /US\$ 0\.75/);
  assert.deepEqual(w.runs, ['churn-complexity', 'dependency-map', 'pipeline-anatomy', 'quality-gate-report']);
});

test('"Update the stale ones" runs only the stale seeds', async () => {
  const w = await shown();
  w.click(q(w.box, 'seed-run-stale'));
  await settle();
  assert.equal(w.asked.length, 1);
  assert.match(w.asked[0], /2 reports/);
  assert.deepEqual(w.runs, ['dependency-map', 'pipeline-anatomy']);
});

test('a "Run all" the owner declines runs nothing', async () => {
  const w = await shown({ confirm: () => false });
  w.click(q(w.box, 'seed-run-all'));
  await settle();
  assert.equal(w.asked.length, 1);
  assert.deepEqual(w.runs, []);
});

test('a seed with no earlier run makes the total unknown in the question', async () => {
  const w = await shown({ estimate: (seedId) => ({ costUsd: seedId === 'pipeline-anatomy' ? null : 0.25, free: false }) });
  w.click(q(w.box, 'seed-run-all'));
  await settle();
  assert.match(w.asked[0], /the total is unknown/);
});

test('in simulation nothing is asked: the batch runs at once', async () => {
  const w = await shown({ simulationOnly: true });
  w.click(q(w.box, 'seed-run-stale'));
  await settle();
  assert.deepEqual(w.asked, []);
  assert.deepEqual(w.runs, ['dependency-map', 'pipeline-anatomy']);
});

test('the head\'s texts are in en.json and pt-BR.json', () => {
  const read = (lang) => JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${lang}.json`), 'utf8'));
  const en = read('en');
  const pt = read('pt-BR');
  assert.equal(en['project_seeds.run_all'], 'Run all');
  assert.equal(pt['project_seeds.run_all'], 'Executar todos');
  assert.equal(pt['project_seeds.run_stale'], 'Atualizar os desatualizados ({count})');
  for (const k of ['confirm_run_many', 'confirm_run_many_unknown', 'reports_lead', 'running_all']) {
    assert.equal(typeof en[`project_seeds.${k}`], 'string', `en ${k}`);
    assert.equal(typeof pt[`project_seeds.${k}`], 'string', `pt ${k}`);
  }
});

test('#523 the Reports lead points to updating the stale reports in one go, in en and pt-BR', () => {
  const read = (lang) => JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${lang}.json`), 'utf8'));
  assert.match(read('en')['project_seeds.reports_lead'], /Update the stale ones in one go\.$/);
  assert.match(read('pt-BR')['project_seeds.reports_lead'], /Atualize os desatualizados de uma vez\.$/);
});
