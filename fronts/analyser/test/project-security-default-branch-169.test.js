// #169 acceptance, written before the code: what the Security tab says of the default branch's update.
// - a tool behind origin/<default branch> (security:tools row `state: 'stale'`, `remoteCommitsSince: N`, the engine
//   contract of service/security-default-branch-169.test.js) reads "N commits on the remote since then";
// - when security:run could not fast-forward main (its result's `update`: { ok: false, reason, commit, text }), the
//   tab says so and names the commit the tools read (its 7-character short sha), in a toast or on the tab.
// Loaded in a mini DOM as project-security-actions-154.test.js loads the tab; the service is the fake one of
// ./project-security-helpers.js with security:run answering an `update`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const { service } = require('./project-security-helpers');

const COMMIT = 'abc1234def5678900000000000000000000000ff';

function loadWindow({ update } = {}) {
  const { api, calls } = service();
  const run = api.runSecurityTools;
  api.runSecurityTools = async (opts) => ({ ...(await run(opts)), update });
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
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { sandbox, PS, box, calls, toasts, click };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();

test('#169 a tool behind the remote reads "N commits on the remote since then"', () => {
  const w = loadWindow();
  const [status, cls] = w.sandbox.ProjectSecurityView.statusOf({ id: 'gitleaks', state: 'stale', commitsSince: 0, remoteCommitsSince: 3 });
  assert.match(String(status), /3 commits on the remote since then/);
  assert.equal(cls, 'warn');
  const [one] = w.sandbox.ProjectSecurityView.statusOf({ id: 'gitleaks', state: 'stale', commitsSince: 0, remoteCommitsSince: 1 });
  assert.match(String(one), /1 commit on the remote since then/);
});

test('#169 Run all that could not update main: the tab says so and names the commit the tools read', async () => {
  const update = { ok: false, branch: 'main', reason: 'dirty', commit: COMMIT, text: `The checkout has uncommitted changes: the local main was not updated, the report analyzes it at ${COMMIT.slice(0, 7)}.` };
  const w = loadWindow({ update });
  await w.PS.show('p1', w.box);
  await settle();
  w.click(w.box.querySelector('[data-testid="security-run-all"]'));
  await settle();
  assert.equal(w.calls.length, 1, 'security:run was called');
  const said = `${w.toasts.flat().map(String).join(' ')} ${text(w.box)}`;
  assert.equal(said.includes(COMMIT.slice(0, 7)), true, `the commit the tools read is named: ${said.slice(0, 300)}`);
  assert.match(said, /uncommitted|not updated/i, 'and why main was not updated');
});

test('#169 Run all that updated main says nothing more (no toast)', async () => {
  const w = loadWindow({ update: { ok: true, branch: 'main', reason: null, commit: COMMIT, text: 'main was fast-forwarded.' } });
  await w.PS.show('p1', w.box);
  await settle();
  w.click(w.box.querySelector('[data-testid="security-run-all"]'));
  await settle();
  assert.equal(w.toasts.length, 0);
});
