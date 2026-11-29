// #159: the Security tab's "Fix all without a major upgrade" button (fronts/analyser/views/project/project-security.js),
// in a mini DOM loaded as project-security-actions-154.test.js loads it; the fake service of
// ./project-security-helpers.js, with the new method added here. Acceptance tests written before the code.
// Contract: a button data-testid="security-fix-all-no-major" ("Fix all without a major upgrade") shows when an
// open finding can be fixed without a major upgrade; a click calls api.fixAllSecurityWithoutMajor({ projectId })
// (channel security:fixAllWithoutMajor) once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const { demoState, service } = require('./project-security-helpers');

function loadWindow(opts) {
  const { api, calls } = service(opts);
  api.fixAllSecurityWithoutMajor = async (args) => {
    calls.push(['fixAllWithoutMajor', args]);
    return { ids: [], stage: 2, issues: [501] };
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
  for (const file of ['views/project/project-security-view.js', 'views/project/project-security.js']) vm.runInContext(fs.readFileSync(pageFileOf(file), 'utf8'), sandbox, { filename: path.basename(file) });
  const PS = sandbox.ProjectSecurity;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const fire = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, calls, fire };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const plain = (x) => JSON.parse(JSON.stringify(x));

async function shown(opts) {
  const w = loadWindow(opts);
  await w.PS.show('p1', w.box);
  await settle();
  return { ...w, q: (testid) => w.box.querySelector(`[data-testid="${testid}"]`) };
}

test('#159 the Security tab shows "Fix all without a major upgrade" when findings can be fixed without one', async () => {
  const w = await shown({ state: demoState() });
  const button = w.q('security-fix-all-no-major');
  assert.equal(button === null, false, 'the button is on the page');
  assert.match(text(button), /Fix all without a major upgrade/);
});

test('#159 "Fix all without a major upgrade" is not shown before any finding', async () => {
  const w = await shown();
  assert.equal(w.q('security-fix-all-no-major') === null, true);
});

test('#159 a click on "Fix all without a major upgrade" calls security:fixAllWithoutMajor once for the project', async () => {
  const w = await shown({ state: demoState() });
  w.fire(w.q('security-fix-all-no-major'));
  await settle();
  assert.deepEqual(plain(w.calls.filter(([c]) => c === 'fixAllWithoutMajor')), [['fixAllWithoutMajor', { projectId: 'p1' }]]);
});
