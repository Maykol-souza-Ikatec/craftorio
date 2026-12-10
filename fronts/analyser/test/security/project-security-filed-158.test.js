// #158: a filed finding's card on the Security tab (fronts/analyser/views/project/project-security.js and
// project-security-view.js) says where it was filed and why. Acceptance tests, written before the code; loaded in a
// mini DOM as project-security-actions-154.test.js loads the tab, with the fake service of
// ./project-security-helpers.js.
// Contract: a finding whose `filed` (security:findings, #158) carries `where: 'local' | 'advisory' | 'platform'` and
// `visibility: 'public' | 'private' | 'internal' | 'unknown'` shows on its card an element
// [data-testid="security-filed-where"] whose text names the place (a local issue, a security advisory, the
// platform's issue) and the reason (e.g. the repository is public / private). A finding not filed has none.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const store = require('@craftorio/engine/domains/security/security-findings');
const { demoState, service } = require('./project-security-helpers');

const AT = '2026-11-29T09:30:00.000Z';

function loadWindow(opts) {
  const { api, calls } = service(opts);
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
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  return { PS, box, calls };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();

// the demo store with lodash's two findings filed as `filed`
function stateWithLodashFiled(filed) {
  const state = demoState();
  const ids = store.view(state).findings.filter((f) => f.package === 'lodash').map((f) => f.id);
  for (const id of ids) state.findings[id].filed = { ...filed, at: AT };
  return state;
}

async function cardsOf(filed) {
  const w = loadWindow({ state: stateWithLodashFiled(filed) });
  await w.PS.show('p1', w.box);
  await settle();
  const findings = [...w.box.querySelectorAll('[data-testid="security-finding"]')];
  const where = (card) => card.querySelector('[data-testid="security-filed-where"]');
  const lodash = findings.filter((f) => text(f).includes('lodash 4.17.20'));
  const axios = findings.find((f) => text(f).includes('axios 0.21.1'));
  return { lodash, axios, where };
}

test('#158 a finding filed as a local issue: its card says local issue, because the repository is public', async () => {
  const { lodash, axios, where } = await cardsOf({ issue: 3, issueUrl: null, where: 'local', visibility: 'public' });
  assert.equal(lodash.length, 2);
  const said = text(where(lodash[0]));
  assert.match(said, /local/i);
  assert.match(said, /public/i);
  assert.equal(where(axios) === null, true, 'a finding not filed says nowhere');
});

test('#158 a finding filed as a security advisory: its card says advisory', async () => {
  const { lodash, where } = await cardsOf({ issue: null, issueUrl: null, advisoryUrl: 'https://github.com/o/one/security/advisories/GHSA-abcd-efgh-ijkl', where: 'advisory', visibility: 'public' });
  assert.equal(where(lodash[0]) === null, false, 'the card says where');
  assert.match(text(where(lodash[0])), /advisory/i);
});

test('#158 a finding filed on the platform: its card says so, because the repository is private', async () => {
  const { lodash, where } = await cardsOf({ issue: 500, issueUrl: 'https://github.com/o/one/issues/500', where: 'platform', visibility: 'private' });
  assert.equal(where(lodash[0]) === null, false, 'the card says where');
  assert.match(text(where(lodash[0])), /private/i);
});
