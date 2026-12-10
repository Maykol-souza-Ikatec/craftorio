// #154: what the Security tab does on a click (fronts/analyser/views/project/project-security.js), in a mini DOM,
// loaded as project-seeds-run-all.test.js loads the Reports tab; the service is the fake one of
// ./project-security-helpers.js.
// - Run all calls security:run with no tool named, a tool's own Run with that tool; the findings come after;
// - the filters narrow the list (a severity, a state, a tool) and say so when nothing is left;
// - Create issue calls security:createIssue (its second button with prioritize); the findings one upgrade fixes
//   then show the same issue, and Prioritize in place of the buttons; "Create issues (n)" files one per shared fix;
// - Details shows the problem, the suggested fix and Accept the risk: the form refuses an empty reason, then
//   sends the reason and the days; the finding leaves the open ones and Reopen brings it back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const { demoState, service } = require('./project-security-helpers');

function loadWindow(opts) {
  const { api, calls } = service(opts);
  const toasts = [];
  const sandbox = {
    console, setTimeout, clearTimeout, queueMicrotask, Promise,
    api, Select,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    errMsg: (e) => String(e?.message || e), showToast: (...a) => toasts.push(a),
    dateOf: (iso) => String(iso).slice(0, 16).replace('T', ' '), fmtRelative: () => '48 min ago', uiLocale: () => 'en-US',
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const file of ['views/project/project-security-view.js', 'views/project/project-security.js']) vm.runInContext(fs.readFileSync(pageFileOf(file), 'utf8'), sandbox, { filename: path.basename(file) });
  const PS = sandbox.ProjectSecurity;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  dom.document.addEventListener('change', (e) => PS.onChange(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const fire = (el, type) => el.dispatchEvent(new dom.classes.MouseEvent(type, { bubbles: true, cancelable: true }));
  return { PS, box, calls, toasts, click: (el) => fire(el, 'click'), change: (el) => fire(el, 'change') };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
// what the page sent, as plain data (the page runs in its own context)
const plain = (x) => JSON.parse(JSON.stringify(x));

async function shown(opts) {
  const w = loadWindow(opts);
  await w.PS.show('p1', w.box);
  await settle();
  const q = (testid, within = w.box) => within.querySelector(`[data-testid="${testid}"]`);
  const findings = () => [...w.box.querySelectorAll('[data-testid="security-finding"]')];
  const finding = (target) => findings().find((f) => text(f).includes(target));
  const click = async (el) => { assert.ok(el, 'the element to click is on the page'); w.click(el); await settle(); };
  return { ...w, q, findings, finding, click };
}

test('#154 Run all calls security:run with no tool named, then the findings show; a tool\'s Run names it', async () => {
  const w = await shown();
  assert.equal(w.findings().length, 0);
  await w.click(w.q('security-run-all'));
  assert.deepEqual(plain(w.calls), [['run', { projectId: 'p1', toolIds: null }]]);
  assert.equal(w.findings().length, 7);
  await w.click(w.q('security-tools-toggle'));
  await w.click(w.q('security-run-gitleaks'));
  assert.deepEqual(plain(w.calls[1]), ['run', { projectId: 'p1', toolIds: ['gitleaks'] }]);
});

test('#154 the filters narrow the list: a severity, a state, a tool', async () => {
  const w = await shown({ state: demoState() });
  await w.click(w.box.querySelector('[data-psec-sev="high"]'));
  assert.equal(w.findings().length, 3);
  await w.click(w.box.querySelector('[data-psec-sev="all"]'));
  const tool = w.q('security-filter-tool');
  tool.value = 'gitleaks';
  w.change(tool);
  await settle();
  assert.deepEqual(w.findings().map((f) => f.getAttribute('data-severity')), ['high'], 'only the secret');
  await w.click(w.box.querySelector('[data-psec-state="fixed"]'));
  assert.equal(w.findings().length, 0);
  assert.ok(w.q('security-none-shown'), 'says that nothing is in this state');
});

test('#154 Create issue and its prioritize; the findings one upgrade fixes share the issue; Create issues files the rest', async () => {
  const w = await shown({ state: demoState() });
  const lodash = () => w.findings().filter((f) => text(f).includes('lodash 4.17.20'));
  const id = lodash()[0].getAttribute('data-finding');
  await w.click(w.q('security-create-issue', lodash()[0]));
  assert.deepEqual(plain(w.calls[0]), ['createIssue', { projectId: 'p1', findingId: id, prioritize: false }]);
  assert.deepEqual(lodash().map((f) => text(w.q('security-finding-issue', f))), ['#501', '#501']);
  assert.equal(w.q('security-create-issue', lodash()[0]), null);
  assert.ok(w.q('security-prioritize', lodash()[0]), 'an issue off the roadmap can still be prioritized');
  await w.click(w.q('security-create-issue-prioritize', w.finding('axios 0.21.1')));
  assert.equal(w.calls[1][1].prioritize, true);
  assert.equal(text(w.q('security-create-issues')), 'Create issues (4)');
  await w.click(w.q('security-create-issues'));
  assert.equal(w.calls.filter(([c]) => c === 'createIssue').length, 6, 'one issue per finding left');
  assert.equal(w.box.querySelectorAll('[data-testid="security-create-issue"]').length, 0);
  assert.equal(w.q('security-create-issues').disabled, true);
});

test('#154 Details: the problem and the suggested fix; Accept the risk needs a reason, sends it with the days; Reopen', async () => {
  const w = await shown({ state: demoState() });
  const cookie = () => w.finding('cookie 0.4.0');
  const id = cookie().getAttribute('data-finding');
  await w.click(w.q('security-finding-more', cookie()));
  const details = text(w.q('security-finding-details', cookie()));
  assert.match(details, /Upgrade cookie 0\.4\.0 → 0\.7\.0\. It is a major upgrade/);
  assert.match(details, /Found by\s*OSV-Scanner/);
  await w.click(w.q('security-accept-risk', cookie()));
  assert.ok(w.q('security-risk-form', cookie()), 'the form opens under the finding');
  await w.click(w.q('security-risk-save', cookie()));
  assert.equal(w.calls.length, 0, 'nothing is sent without a reason');
  assert.match(text(w.q('security-risk-form', cookie())), /Say why the risk is accepted/);
  cookie().querySelector('[data-psec-reason]').value = 'The names are fixed in the code';
  await w.click(cookie().querySelector('[data-psec-days="30"]'));
  assert.equal(cookie().querySelector('[data-psec-reason]').value, 'The names are fixed in the code', 'the typed reason survives the redraw');
  await w.click(w.q('security-risk-save', cookie()));
  assert.deepEqual(plain(w.calls[0]), ['acceptRisk', { projectId: 'p1', findingId: id, reason: 'The names are fixed in the code', days: 30 }]);
  assert.equal(w.findings().length, 6, 'it left the open findings');
  await w.click(w.box.querySelector('[data-psec-state="accepted"]'));
  assert.equal(cookie().getAttribute('data-state'), 'accepted');
  assert.ok(w.q('security-finding-accepted', cookie()));
  await w.click(w.q('security-reopen', cookie()));
  assert.deepEqual(plain(w.calls[1]), ['reopen', { projectId: 'p1', findingId: id }]);
  await w.click(w.box.querySelector('[data-psec-state="open"]'));
  assert.equal(w.findings().length, 7);
});
