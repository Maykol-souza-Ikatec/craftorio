// #137 acceptance, written before the code: the Health (Architecture) tab's Refresh pulls main and runs the report
// again, and a filed finding whose issue closed / PR merged says so on its card until the next report.
// The tab (fronts/analyser/views/project/project-health.js) in a mini DOM, loaded as
// project-architecture-facts-386.test.js loads it, the service faked at window.api.
//
// The contract assumed here (new in #137):
// - Refresh (`data-arch-refresh`, now also data-testid="architecture-refresh") is a real-model turn: a click calls
//   api.analyzeArchitecture(projectId, { mock }) (architecture:analyze, which updates main first) and then reads the
//   tab again with architecture:facts { refresh: true }. The button shows the estimate of architecture:estimate, as
//   "Run the report again" does: data-testid="architecture-refresh-estimate" inside it, "≈ US$ 0.42".
// - architecture:analyze answers { report, updated } where updated = { ok, branch, from, to, commit, reason, text }:
//   ok false when main could not be fast-forwarded, `reason` one of 'dirty' (uncommitted changes), 'other-branch'
//   (another branch is checked out), 'diverged' (local main has commits the remote has not), `commit` the commit
//   analyzed (full sha). The tab then shows data-testid="architecture-update-note" saying why (e.g. "uncommitted")
//   and which commit it analyzed (at least its first 7 characters).
// - architecture:report's findings[].filed gains `issueState` ('open' | 'closed' | null) and `prState` (the PR of the
//   issue's run: 'merged' | 'closed' | 'open' | null). A filed finding with issueState 'closed' or prState 'merged'
//   shows data-testid="architecture-finding-closed" (text naming the issue closed and the PR merged) instead of its
//   stage badge (architecture-finding-stage) and of its "new" status badge (architecture-finding-status).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);
const OLD = 'a1b2c3d4e5'.repeat(4);
const ANALYZED = 'f0e1d2c3b4'.repeat(4);
const URL_OF = (n) => `https://github.com/o/r/issues/${n}`;

function makeModel() {
  const files = ['src/app.js', 'src/util.js'].map((file, i) => ({
    file, lines: 100 - i, language: 'JavaScript', commits: 5 - i, last_change: '2026-10-01T00:00:00Z', hotspot: (100 - i) * (5 - i), rank: i + 1,
    co_change: null, complexity: null, worst: null, functions: 0, quadrant: null, score: null,
  }));
  return {
    branch: 'main', commits: 6, head: { commit: OLD, date: '2026-10-10T12:00:00Z' }, window: { since: null, until: null }, shallow: false,
    include_mass: true, mass_changes: [], pairs: [], frames: [], danger_zone: [],
    complexity: { status: 'unmeasured', tool: null, metric: null, functions: 0, check: null, unmeasured: [], needed: [], reason: 'none', install: null },
    excluded: { build: 0, generated: 0, lock: 0, project: 0, tests: 0, vendored: 0 }, files, languages: [{ language: 'JavaScript', lines: 199, files: 2 }],
  };
}

const FINDINGS = [
  { kind: 'oversized-unit', title: 'app.js does too much', severity: 'high', files: [{ path: 'src/app.js', lines: '1-40' }], evidence: 'Busy file.', refactor: 'Split app.js.' },
  { kind: 'missing-abstraction', title: 'util.js repeats a rule', severity: 'medium', files: [{ path: 'src/util.js', lines: '1' }], evidence: 'Copies.', refactor: 'One home.' },
];

// filedOf(i) → the finding's `filed` or null
// statusOf(i) → the finding's new / kept status
function reportView(filedOf, statusOf = () => 'new') {
  return {
    report: { id: 'r1', date: '2026-10-10T13:00:00Z', head: { commit: OLD }, simulated: true, report: { summary: 'A small app.', areas: [], findings: FINDINGS } },
    previousId: null, gone: [], runsSince: 0, running: null,
    findings: FINDINGS.map((f, i) => ({ ...f, status: statusOf(i), filed: filedOf(i), proposal: null })),
  };
}

function loadWindow({ estimate = { usd: 0.42, basis: 3 }, analyzeAnswer = null, filedOf = () => null, statusOf } = {}) {
  const calls = { analyze: [], facts: [] };
  const api = {
    architectureFacts: async (projectId, opts) => { calls.facts.push(JSON.stringify(opts || {})); return { state: 'ok', model: makeModel(), exclude: [], gate: [] }; },
    architectureReport: async () => JSON.parse(JSON.stringify(reportView(filedOf, statusOf))),
    listArchitectureReports: async () => [{ id: 'r1', date: '2026-10-10T13:00:00Z', findings: 2, simulated: true }],
    architectureEstimate: async () => ({ estimate }),
    analyzeArchitecture: async (projectId, opts) => {
      calls.analyze.push(JSON.stringify({ projectId, ...(opts || {}) }));
      return analyzeAnswer || { report: { id: 'r2' }, updated: { ok: true, branch: 'main', from: OLD, to: ANALYZED, commit: ANALYZED, reason: null, text: null } };
    },
    createFindingIssue: async () => ({ filed: null }),
    onEvent: () => () => {},
  };
  const toasts = [];
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    api, state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture' }], simulationOnly: true },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${n}`, showToast: (m) => { toasts.push(String(m)); },
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  dom.classes.Element.prototype.getContext = () => null;
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const f of ['globs.js', 'json-schema.js', 'architecture-model.js', 'city-model.js', 'city-layout.js', 'architecture-facts-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', f), 'utf8'), sandbox, { filename: f });
  }
  vm.runInContext(fs.readFileSync(pageFileOf('date-range.js'), 'utf8'), sandbox, { filename: 'date-range.js' });
  vm.runInContext(fs.readFileSync(pageFileOf('views/project/project-health.js'), 'utf8'), sandbox, { filename: 'project-health.js' });
  dom.document.addEventListener('click', (e) => sandbox.ProjectHealth.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PH: sandbox.ProjectHealth, box, calls, toasts, click };
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const q = (root, id) => root.querySelector(`[data-testid="${id}"]`);
const qa = (root, id) => Array.from(root.querySelectorAll(`[data-testid="${id}"]`));
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const refreshButton = (box) => box.querySelector('[data-arch-refresh]');
const findingOf = (box, file) => qa(box, 'architecture-finding').find((el) => text(el).includes(file));

async function shown(opts) {
  const w = loadWindow(opts);
  w.PH.show('p1', w.box);
  await settle();
  return w;
}

// ---------- Refresh: a real-model turn, with its estimate ----------

test('#137 Refresh shows the estimate of the report it runs, as Run the report again does', async () => {
  const { box } = await shown();
  const button = refreshButton(box);
  assert.ok(button, 'the Refresh button is drawn');
  assert.equal(button.getAttribute('data-testid'), 'architecture-refresh');
  const estimate = q(button, 'architecture-refresh-estimate');
  assert.ok(estimate, 'the estimate is inside the Refresh button');
  assert.equal(text(estimate), '≈ US$ 0.42');
});

test('#137 a click on Refresh runs the report again (architecture:analyze) and reads the facts again', async () => {
  const { box, calls, click } = await shown();
  const factsBefore = calls.facts.length;
  click(refreshButton(box));
  await settle();
  assert.equal(calls.analyze.length, 1, 'Refresh runs the report once');
  assert.equal(JSON.parse(calls.analyze[0]).projectId, 'p1');
  assert.equal(JSON.parse(calls.analyze[0]).mock, true, 'simulation only: the simulated report');
  const after = calls.facts.slice(factsBefore).map((s) => JSON.parse(s));
  assert.equal(after.length >= 1, true, 'the facts are read again after the report');
  assert.equal(after.some((o) => o.refresh === true), true, 'computed again (refresh)');
});

for (const [reason, words] of [['dirty', /uncommitted/i], ['other-branch', /branch/i], ['diverged', /diverged/i]]) {
  test(`#137 Refresh on a checkout that cannot be fast-forwarded (${reason}) says why and which commit it analyzed`, async () => {
    const analyzeAnswer = {
      report: { id: 'r2' },
      updated: { ok: false, branch: 'main', from: ANALYZED, to: ANALYZED, commit: ANALYZED, reason, text: null },
    };
    const { box, click } = await shown({ analyzeAnswer });
    assert.equal(q(box, 'architecture-update-note'), null, 'no note before the update');
    click(refreshButton(box));
    await settle();
    const note = q(box, 'architecture-update-note');
    assert.ok(note, 'the tab says main was not updated');
    assert.match(text(note), words, `the note says why: ${text(note)}`);
    assert.equal(text(note).includes(ANALYZED.slice(0, 7)), true, `the note names the commit analyzed: ${text(note)}`);
  });
}

// ---------- a filed finding whose issue closed and PR merged ----------

test('#137 a filed finding whose issue is closed and PR merged shows so, not "new" and "stage N"', async () => {
  const filedOf = (i) => (i === 0
    ? { issue: 432, issueUrl: URL_OF(432), stage: 2, waiting: false, issueState: 'closed', prState: 'merged' }
    : { issue: 433, issueUrl: URL_OF(433), stage: 3, waiting: false, issueState: 'open', prState: null });
  const { box } = await shown({ filedOf });
  const done = findingOf(box, 'src/app.js');
  assert.ok(done, 'the finding is drawn');
  const marker = q(done, 'architecture-finding-closed');
  assert.ok(marker, 'the card marks the issue closed and the PR merged');
  assert.match(text(marker), /closed/i);
  assert.match(text(marker), /merged/i);
  assert.equal(q(done, 'architecture-finding-stage'), null, 'no stage badge any more');
  const status = q(done, 'architecture-finding-status');
  assert.equal(status ? /\bnew\b/i.test(text(status)) : false, false, `no "new" badge: ${text(status)}`);
  assert.equal(text(done).includes('#432'), true, 'the issue is still named');
  // the open one keeps its stage
  const open = findingOf(box, 'src/util.js');
  assert.equal(q(open, 'architecture-finding-closed'), null, 'an open issue is not marked closed');
  assert.ok(q(open, 'architecture-finding-stage'), 'an open issue keeps its stage');
});

test('#137 a closed filed finding seen again by a later report keeps its "kept" badge next to the closed marker', async () => {
  const filedOf = (i) => (i === 0 ? { issue: 432, issueUrl: URL_OF(432), stage: 2, waiting: false, issueState: 'closed', prState: 'merged' } : null);
  const { box } = await shown({ filedOf, statusOf: () => 'kept' });
  const done = findingOf(box, 'src/app.js');
  assert.ok(q(done, 'architecture-finding-closed'), 'the card marks the issue closed');
  const status = q(done, 'architecture-finding-status');
  assert.equal(status === null, false, 'the status badge is still drawn');
  assert.equal(text(status), 'kept');
  assert.equal(q(done, 'architecture-finding-stage'), null, 'no stage badge');
});

test('#137 a filed finding whose issue is closed but whose PR state is unknown shows it closed', async () => {
  const filedOf = (i) => (i === 0 ? { issue: 432, issueUrl: URL_OF(432), stage: 2, waiting: false, issueState: 'closed', prState: null } : null);
  const { box } = await shown({ filedOf });
  const done = findingOf(box, 'src/app.js');
  const marker = q(done, 'architecture-finding-closed');
  assert.equal(marker === null, false, 'the card marks the issue closed');
  assert.match(text(marker), /closed/i);
  assert.equal(q(done, 'architecture-finding-stage'), null, 'no stage badge');
});
