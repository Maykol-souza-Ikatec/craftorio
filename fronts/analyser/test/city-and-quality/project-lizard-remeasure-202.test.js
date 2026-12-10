// #202 (review fix): after lizard's install, the Code tab (project-architecture.js) reads its city and facts again
// without a restart, and the Quality tab (project-health.js) lists the files left unmeasured with why, the HTML
// files' inline scripts included. Mini DOM, both tabs loaded, ProjectCity stubbed to count its reloads.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const INSTALL = 'python -m pip install --user lizard';
const UNMEASURED = {
  count: 1, extensions: ['.rs'], languages: ['Rust'], lizard_installed: false, install: INSTALL,
  files: [
    { file: 'src/lib.rs', extension: '.rs', lizard: true, reason: 'lizard is not installed' },
    { file: 'public/index.html', extension: '.html', lizard: false, reason: 'its inline <script> blocks are not measured' },
  ],
};

function makeModel() {
  const file = (name, language, complexity) => ({
    file: name, lines: 20, language, commits: 3, last_change: '2026-10-01T00:00:00Z', hotspot: 60, rank: 1, co_change: null,
    complexity, worst: complexity, functions: complexity == null ? null : 1, quadrant: null, score: null,
  });
  return {
    branch: 'main', commits: 3, head: { commit: '44'.repeat(20), date: '2026-10-10T12:00:00Z' }, window: { since: null, until: null }, shallow: false,
    include_mass: true, mass_changes: [], pairs: [], frames: [], danger_zone: [],
    excluded: { build: 0, generated: 0, lock: 0, project: 0, tests: 0, vendored: 0 },
    files: [file('src/a.js', 'JavaScript', 4), file('src/lib.rs', 'Rust', null), file('public/index.html', 'HTML', null)],
    languages: [{ language: 'JavaScript', lines: 20, files: 1 }],
    complexity: { status: 'measured', tool: 'the app', metric: 'cyclomatic', functions: 1, check: null, unmeasured: ['Rust'], needed: ['lizard'], reason: 'lizard is not installed', install: 'pip install lizard', unmeasured_code: UNMEASURED },
  };
}

function loadWindow() {
  const calls = { facts: [], city: 0, cityReloads: 0 };
  const exitListeners = [];
  const api = {
    architectureFacts: async (projectId, opts) => { calls.facts.push({ ...(opts || {}) }); return { state: 'ok', model: makeModel(), exclude: [], gate: [] }; },
    architectureReport: async () => ({ report: null, findings: [], gone: [], runsSince: 0 }),
    listArchitectureReports: async () => [],
    architectureEstimate: async () => ({ estimate: null }),
    architectureCity: async () => { calls.city++; return { state: 'ok', model: null, validation: null }; },
    chainEstimate: async () => null,
    getSettings: async () => ({ askInstallLizard: true }),
    onEvent: () => () => {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    api, state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture' }], simulationOnly: true, settings: { askInstallLizard: true } },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${n}`, showToast: () => {},
    onSuggestedCommandExit: (fn) => { exitListeners.push(fn); },
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const f of ['globs.js', 'json-schema.js', 'architecture-model.js', 'city-model.js', 'city-layout.js', 'architecture-facts-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', f), 'utf8'), sandbox, { filename: f });
  }
  vm.runInContext(fs.readFileSync(pageFileOf('date-range.js'), 'utf8'), sandbox, { filename: 'date-range.js' });
  sandbox.ProjectCity = {
    create: () => ({ el: dom.document.createElement('div'), update() {}, reload() { calls.cityReloads++; }, destroy() {} }),
  };
  for (const f of ['views/project/project-health.js', 'views/project/project-architecture.js']) {
    vm.runInContext(fs.readFileSync(pageFileOf(f), 'utf8'), sandbox, { filename: f });
  }
  dom.document.addEventListener('click', (e) => sandbox.ProjectHealth.onClick(e));
  const healthBox = dom.document.createElement('div');
  const codeBox = dom.document.createElement('div');
  dom.document.body.appendChild(healthBox);
  dom.document.body.appendChild(codeBox);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PH: sandbox.ProjectHealth, PA: sandbox.ProjectArchitecture, healthBox, codeBox, calls, click, exitListeners };
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const q = (root, id) => root.querySelector(`[data-testid="${id}"]`);

test('#202: the install terminal ending re-measures, and the open Code tab reads its city and facts again', async () => {
  const w = loadWindow();
  w.PA.show('p1', w.codeBox);
  w.PH.show('p1', w.healthBox);
  await settle();
  const before = { facts: w.calls.facts.length, reloads: w.calls.cityReloads };
  for (const fn of w.exitListeners) fn({ command: INSTALL });
  await settle();
  const after = w.calls.facts.slice(before.facts);
  assert.ok(after.some((o) => o.refresh === true), 'the Quality tab measures again');
  assert.ok(after.length >= 2, `the Code tab reads its facts again too: ${JSON.stringify(after)}`);
  assert.equal(w.calls.cityReloads, before.reloads + 1, 'the Code tab reads its city again');
});

test('#202: Install clicked, then the Code tab shown: it asks the engine to measure again and reads the city again', async () => {
  const w = loadWindow();
  w.PA.show('p1', w.codeBox);
  w.PH.show('p1', w.healthBox);
  await settle();
  const before = { facts: w.calls.facts.length, reloads: w.calls.cityReloads };
  w.click(q(w.healthBox, 'architecture-lizard-install'));
  await settle();
  assert.equal(w.calls.cityReloads, before.reloads, 'nothing measured while pip may still run');
  w.PA.show('p1', w.codeBox);
  await settle();
  const after = w.calls.facts.slice(before.facts);
  assert.ok(after.some((o) => o.refresh === true), `measured again on the next show: ${JSON.stringify(after)}`);
  assert.equal(w.calls.cityReloads, before.reloads + 1);
  w.PA.show('p1', w.codeBox);
  await settle();
  assert.equal(w.calls.cityReloads, before.reloads + 1, 'only once');
});

test('#202: the Quality tab lists the unmeasured files with why, the HTML inline scripts included', async () => {
  const w = loadWindow();
  w.PH.show('p1', w.healthBox);
  await settle();
  const list = q(w.healthBox, 'architecture-unmeasured');
  assert.ok(list, 'the list is drawn');
  const rows = list.querySelectorAll('[data-testid="architecture-unmeasured-file"]');
  assert.equal(rows.length, 2);
  const all = String(list.textContent).replace(/\s+/g, ' ');
  assert.match(all, /public\/index\.html/);
  assert.match(all, /HTML/);
  assert.match(all, /lizard/);
});
