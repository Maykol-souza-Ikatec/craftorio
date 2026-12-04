// @ts-check
// #256: a code finding's file:line on the Security tab opens the file in a read-only view, its lines marked; "Show on
// the map" keeps the old City link. Acceptance tests written before the code.
// Seam: the Security tab in a mini DOM (as project-security-actions-154.test.js): project-security-view.js and
// project-security.js loaded in a vm sandbox, ProjectSecurity.show('p1', box), clicks dispatched on the document and
// handed to ProjectSecurity.onClick. The page harness (renderer-app-harness) cannot click inside the tab (its elements
// hold no children), so it cannot serve this.
// ASSUMPTION: the click on security-finding-open is handled by the code the Security tab loads
// (project-security.js / project-security-view.js) and the file view is drawn in the page's document (inside the
// tab's box or anywhere under document.body: the tests read document.body). The file view may live in those two
// files or in a new fronts/analyser/views/project/project-security-file.js, loaded first when it exists (the
// developer cannot edit this file: put the view there, or in the two files above).
// Contract pinned:
// - a code finding with a file: [data-testid=security-finding-open] (text "file:line", no data-pv-goto) and a
//   secondary [data-testid=security-finding-map] with data-pv-goto="code:city", data-file, data-line;
// - the open click reads the file with api.readProjectFile({ projectId, file }) and draws
//   [data-testid=security-file-view] with the file's path, a [data-testid=security-file-line][data-line=N] per line;
//   lines of any finding of that file in the list: data-marked="true"; the clicked one's: data-focused="true";
//   a [data-testid=security-file-finding] per finding of that file (title, rule, severity label, tool), the clicked one
//   data-focused="true";
// - a missing file ({ missing: true }): [data-testid=security-file-missing] and no line;
// - read-only: no textarea, input or contenteditable="true" in the view;
// - a secret finding: the open button too; the secret's value never in the page, its line present and marked.
// "Show on the map" selecting the Code tab is project.js's (data-pv-goto) and is left to the E2E scenario.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const store = require('@craftorio/engine/domains/security/security-findings');
const { service } = require('./project-security-helpers');

const FILES = ['views/project/project-security-view.js', 'views/project/project-security.js'];
const RAN = new Date('2026-11-29T09:12:00.000Z');
const BASE = { severity: 'medium', cvss: null, title: '', package: '', version: '', ecosystem: '', ids: [], rule: '', file: '', line: 0, commit: '', fixedIn: null, major: null, path: [], urls: [] };
const EVAL = { ...BASE, tool: 'semgrep', kind: 'code', severity: 'high', title: 'Detected eval with a non-literal argument', rule: 'javascript.lang.security.audit.eval-detected', file: 'src/billing.js', line: 12, endLine: 14 };
const REGEXP = { ...BASE, tool: 'semgrep', kind: 'code', severity: 'medium', title: 'RegExp called with a user-controlled pattern', rule: 'javascript.lang.security.audit.detect-non-literal-regexp', file: 'src/billing.js', line: 20, endLine: 21 };
const OTHER = { ...BASE, tool: 'semgrep', kind: 'code', severity: 'low', title: 'Weak hash used', rule: 'javascript.lang.security.audit.md5-used', file: 'src/other.js', line: 3 };
const GONE = { ...BASE, tool: 'semgrep', kind: 'code', severity: 'low', title: 'Insecure random', rule: 'javascript.lang.security.audit.math-random-used', file: 'src/gone.js', line: 5 };
const SECRET_VALUE = 'sk_live_51HxQabcDEF1234567890';
const SECRET = { ...BASE, tool: 'gitleaks', kind: 'secret', severity: 'high', title: 'stripe-access-token', rule: 'stripe-access-token', file: 'config/payments.js', line: 14, commit: '3f9c2ab41d07c5e8a9b6f2d310c4e7a85b9d6c21' };
const RAWS = [EVAL, REGEXP, OTHER, GONE, SECRET];

// the files on disk, as readProjectFile answers them (a missing one: { missing: true })
const numbered = (n, at = {}) => Array.from({ length: n }, (_, i) => at[i + 1] ?? `const l${i + 1} = ${i + 1};`).join('\n');
const DISK = {
  'src/billing.js': numbered(30),
  'src/other.js': numbered(5),
  'config/payments.js': numbered(20, { 14: `const STRIPE = "${SECRET_VALUE}";` }),
};

function state() {
  const s = store.emptyState();
  for (const tool of ['semgrep', 'gitleaks']) store.applyRun(s, { toolId: tool, raws: RAWS.filter((r) => r.tool === tool), runStamp: 'run-1', now: RAN, meta: { durationMs: 3000 } });
  return s;
}

function loadWindow() {
  const { api: base } = service({ state: state() });
  const reads = [];
  const api = {
    ...base,
    // the findings as the engine gives them, each with its end line (whether or not the store keeps it yet)
    securityFindings: async (o) => {
      const view = await base.securityFindings(o);
      const endOf = (f) => RAWS.find((r) => r.rule === f.rule && r.file === f.file && r.line === f.line)?.endLine;
      return { ...view, findings: view.findings.map((f) => (endOf(f) ? { ...f, endLine: endOf(f) } : f)) };
    },
    readProjectFile: async (o) => { reads.push({ projectId: o?.projectId, file: o?.file }); return DISK[o?.file] != null ? { text: DISK[o.file] } : { missing: true }; },
  };
  const sandbox = {
    console, setTimeout, clearTimeout, queueMicrotask, Promise,
    api, Select,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    errMsg: (e) => String(e?.message || e), showToast: () => {},
    dateOf: (iso) => String(iso).slice(0, 16).replace('T', ' '), fmtRelative: () => '48 min ago', uiLocale: () => 'en-US',
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  const optional = pageFileOf('views/project/project-security-file.js');
  if (optional) vm.runInContext(fs.readFileSync(optional, 'utf8'), sandbox, { filename: 'project-security-file.js' });
  for (const file of FILES) vm.runInContext(fs.readFileSync(pageFileOf(file), 'utf8'), sandbox, { filename: path.basename(file) });
  const PS = sandbox.ProjectSecurity;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  dom.document.addEventListener('change', (e) => PS.onChange(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const fire = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, body: dom.document.body, reads, fire };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function shown() {
  const w = loadWindow();
  await w.PS.show('p1', w.box);
  await settle();
  const all = (testid, within = w.body) => [...within.querySelectorAll(`[data-testid="${testid}"]`)];
  const view = () => all('security-file-view')[0] || null;
  // the open button of a finding by its place ("src/billing.js:12")
  const openOf = (where) => all('security-finding-open', w.box).find((b) => text(b).startsWith(where)) || null;
  const click = async (el) => { assert.ok(el, 'the element to click is on the page'); w.fire(el); await settle(); };
  const lines = () => (view() ? all('security-file-line', view()) : []);
  const linesWith = (attr) => lines().filter((l) => l.getAttribute(attr) === 'true').map((l) => Number(l.getAttribute('data-line')));
  return { ...w, all, view, openOf, click, lines, linesWith };
}

test('#256 a code finding offers its file:line to open (no data-pv-goto) and a "Show on the map" link to the City', async () => {
  const w = await shown();
  const open = w.openOf('src/billing.js:12');
  assert.ok(open, 'the open button of the finding at src/billing.js:12');
  assert.equal(text(open), 'src/billing.js:12');
  assert.equal(open.getAttribute('data-pv-goto'), null, 'opening no longer goes to the Code tab');
  const row = open.closest('[data-testid="security-finding"]');
  const map = row ? row.querySelector('[data-testid="security-finding-map"]') : null;
  assert.ok(map, 'the secondary "Show on the map" next to it');
  assert.deepEqual({ goto: map.getAttribute('data-pv-goto'), file: map.getAttribute('data-file'), line: map.getAttribute('data-line') }, { goto: 'code:city', file: 'src/billing.js', line: '12' });
});

test('#256 opening a finding shows its file read through readProjectFile, its range 12..14 marked and focused', async () => {
  const w = await shown();
  await w.click(w.openOf('src/billing.js:12'));
  assert.deepEqual(w.reads, [{ projectId: 'p1', file: 'src/billing.js' }]);
  assert.ok(w.view(), 'the file view is shown');
  assert.match(text(w.view()), /src\/billing\.js/);
  assert.equal(w.lines().length, 30, 'a line per line of the file');
  assert.match(text(w.lines().find((l) => l.getAttribute('data-line') === '13')), /const l13 = 13;/);
  const marked = w.linesWith('data-marked');
  assert.deepEqual([11, 12, 13, 14, 15].map((n) => marked.includes(n)), [false, true, true, true, false]);
  assert.deepEqual(w.linesWith('data-focused'), [12, 13, 14]);
});

test('#256 two findings in the same file: both ranges marked, the clicked one focused, each listed with title, rule, severity and tool', async () => {
  const w = await shown();
  await w.click(w.openOf('src/billing.js:20'));
  assert.deepEqual(w.linesWith('data-marked'), [12, 13, 14, 20, 21]);
  assert.deepEqual(w.linesWith('data-focused'), [20, 21]);
  const entries = w.view() ? w.all('security-file-finding', w.view()) : [];
  assert.equal(entries.length, 2, 'one entry per finding of that file (not src/other.js\'s)');
  const of = (title) => entries.find((e) => text(e).includes(title));
  const evalEntry = of(EVAL.title);
  const regexpEntry = of(REGEXP.title);
  assert.ok(evalEntry && regexpEntry, 'both findings are listed by their title');
  assert.deepEqual([EVAL.rule, 'High', 'Semgrep'].map((s) => text(evalEntry).includes(s)), [true, true, true]);
  assert.deepEqual([REGEXP.rule, 'Medium', 'Semgrep'].map((s) => text(regexpEntry).includes(s)), [true, true, true]);
  assert.deepEqual([evalEntry.getAttribute('data-focused'), regexpEntry.getAttribute('data-focused')], [null, 'true']);
});

test('#256 the file view is read-only: no textarea, input or contenteditable', async () => {
  const w = await shown();
  await w.click(w.openOf('src/billing.js:12'));
  const v = w.view();
  assert.ok(v, 'the file view is shown');
  assert.deepEqual([v.querySelectorAll('textarea').length, v.querySelectorAll('input').length, v.querySelectorAll('[contenteditable="true"]').length], [0, 0, 0]);
});

test('#256 a file that is not there says so, with no line', async () => {
  const w = await shown();
  await w.click(w.openOf('src/gone.js:5'));
  assert.ok(w.view(), 'the file view is shown');
  assert.equal(w.all('security-file-missing', w.view()).length, 1);
  assert.equal(w.lines().length, 0);
});

test('#256 a secret finding opens its file with its line marked, the secret\'s value never shown', async () => {
  const w = await shown();
  const open = w.openOf('config/payments.js:14');
  assert.ok(open, 'a secret finding offers its file to open');
  await w.click(open);
  assert.ok(w.view(), 'the file view is shown');
  assert.equal(w.lines().length, 20);
  assert.equal(w.linesWith('data-marked').includes(14), true, 'the secret\'s line is marked');
  assert.equal(w.body.innerHTML.includes(SECRET_VALUE), false, 'the value is nowhere in the page');
  assert.equal(text(w.body).includes(SECRET_VALUE), false);
});
