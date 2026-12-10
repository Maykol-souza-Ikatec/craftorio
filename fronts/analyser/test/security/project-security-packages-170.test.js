// #170: the Security tab's suggested packages (fronts/analyser/views/project/project-security.js and
// project-security-view.js), in a mini DOM loaded as project-security-fix-all-159.test.js loads it, with the fake
// service of ./project-security-helpers.js (the demo's 7 findings) plus the two new methods. Acceptance tests
// written before the code. Same data-testids as the E2E steps (features/steps/security-packages-170.steps.js).
// Assumed contract:
// - the tab reads api.securityPackages({ projectId }) (channel security:packages) → { packages: [{ id, kind, title,
//   findingIds, count, tools, ecosystem?, packages?, filed }] } and shows them in data-testid="security-packages",
//   above the findings rows; one data-testid="security-package" each with:
//   "security-package-count" (e.g. "3 npm packages · 4 findings", following the findings still selected),
//   "security-package-tools" (the tools' names, as "security-finding-tools"), one "security-package-finding" per
//   finding (its label, e.g. "lodash 4.17.20", a checkbox checked while it is in the package, and the finding's
//   issue "#n" and roadmap stage once filed) and the button "security-package-create" ("Create issue and prioritize
//   the package") → api.createSecurityPackageIssue({ projectId, packageId, findingIds }) with the findings still
//   checked (channel security:createPackageIssue);
// - a checkbox "security-finding-select" on each finding row of the list; "security-package-make" makes a package
//   of the findings selected there (shown as a "security-package", no packageId when it is created);
// - "Fix all without a major upgrade" (data-testid="security-fix-all-no-major", #159) is gone, its i18n keys too.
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

const ISSUE = 501;
const STAGE = 2;
const I18N_DIR = path.join(__dirname, '..', '..', '..', '..', 'packages', 'shared', 'i18n');

// the demo's packages as security:packages would answer them (built here, not with security-packages.js): the
// non-major npm upgrades together, cookie's major upgrade, the secret and the code alert each alone
function packagesOf(state) {
  const open = store.view(state).findings.filter((f) => f.state === 'new' || f.state === 'known');
  const tools = (list) => [...new Set(list.flatMap((f) => f.tools || []))];
  const pkg = (id, kind, list, more = {}) => {
    const filed = list.find((f) => f.filed?.issue)?.filed || null;
    return { id, kind, title: id, findingIds: list.map((f) => f.id), count: list.length, tools: tools(list), filed, ...more };
  };
  const npm = open.filter((f) => f.kind === 'dependency' && f.fixedIn && f.major === false);
  const majors = open.filter((f) => f.kind === 'dependency' && f.major === true);
  return [
    pkg('dependencies:npm', 'dependencies', npm, { ecosystem: 'npm', packages: [...new Set(npm.map((f) => f.package))] }),
    ...majors.map((f) => pkg(`major:${f.package}`, 'major', [f], { ecosystem: f.ecosystem, packages: [f.package] })),
    ...open.filter((f) => f.kind === 'secret').map((f) => pkg(`secret:${f.id}`, 'secret', [f])),
    ...open.filter((f) => f.kind === 'code').map((f) => pkg(`code:${f.id}`, 'code', [f])),
  ];
}

function loadWindow(opts) {
  const { api, calls } = service(opts);
  // the helper's findings view reads this same store object
  const state = opts?.state || null;
  const toasts = [];
  api.securityPackages = async (o) => {
    calls.push(['packages', o]);
    if (opts?.packagesFail) throw new Error(opts.packagesFail);
    return { packages: state ? packagesOf(state) : [] };
  };
  api.createSecurityPackageIssue = async (o) => {
    calls.push(['createPackageIssue', o]);
    for (const id of o.findingIds) state.findings[id].filed = { issue: ISSUE, issueUrl: null, stage: STAGE, where: 'local', visibility: 'public', at: '2026-11-29T10:00:00.000Z' };
    return { ids: o.findingIds, filed: { issue: ISSUE, stage: STAGE } };
  };
  const sandbox = {
    console, setTimeout, clearTimeout, queueMicrotask, Promise,
    api, Select,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    errMsg: (e) => String(e?.message || e), showToast: (...args) => { toasts.push(args.map(String).join(' | ')); },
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
  const fire = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, calls, fire, toasts };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const plain = (x) => JSON.parse(JSON.stringify(x));

async function shown() {
  const state = demoState();
  const w = loadWindow({ state });
  await w.PS.show('p1', w.box);
  await settle();
  const all = (testid, within = w.box) => [...within.querySelectorAll(`[data-testid="${testid}"]`)];
  const cards = () => all('security-package');
  const packageFindings = (card) => all('security-package-finding', card);
  // the package card holding every finding named (by its label's text, as the E2E steps find it)
  const cardHolding = (...names) => cards().filter((c) => names.every((n) => packageFindings(c).some((pf) => text(pf).includes(n))));
  const viewFindings = store.view(state).findings;
  const idOf = (name) => viewFindings.find((f) => f.package === name)?.id;
  const row = (id) => all('security-finding').find((r) => r.getAttribute('data-finding') === id);
  return { ...w, state, all, cards, packageFindings, cardHolding, idOf, row, q: (testid) => w.box.querySelector(`[data-testid="${testid}"]`) };
}

const createCalls = (w) => plain(w.calls.filter(([c]) => c === 'createPackageIssue').map(([, o]) => o));

test('#170 the Security tab shows the suggested packages above the findings', async () => {
  const w = await shown();
  assert.equal(w.q('security-packages') === null, false, 'the packages are shown');
  assert.equal(w.cards().length, 4, 'the npm upgrades, cookie, the secret, the code alert');
  const order = [...w.box.querySelectorAll('[data-testid]')].map((el) => el.getAttribute('data-testid'));
  assert.ok(order.indexOf('security-packages') >= 0 && order.indexOf('security-packages') < order.indexOf('security-finding'), 'above the first finding row');
});

test('#170 a package shows its count and the tools that found its findings', async () => {
  const w = await shown();
  const [npm] = w.cardHolding('minimist', 'axios', 'lodash');
  assert.ok(npm, 'one package holds the non-major npm upgrades');
  assert.equal(w.packageFindings(npm).length, 4);
  const count = text(npm.querySelector('[data-testid="security-package-count"]'));
  assert.match(count, /3 npm packages/);
  assert.match(count, /4 findings/);
  const tools = text(npm.querySelector('[data-testid="security-package-tools"]'));
  assert.match(tools, /npm audit/);
  assert.match(tools, /OSV-Scanner/);
  const [cookie] = w.cardHolding('cookie');
  assert.equal(w.packageFindings(cookie).length, 1, 'a major upgrade alone');
});

test('#170 "Create issue and prioritize the package" sends the package and all its findings once', async () => {
  const w = await shown();
  const [npm] = w.cardHolding('minimist');
  assert.ok(npm, 'the npm package is shown');
  const button = npm.querySelector('[data-testid="security-package-create"]');
  assert.equal(button === null, false, 'the button is on the package');
  assert.match(text(button), /Create issue and prioritize the package/);
  w.fire(button);
  await settle();
  const calls = createCalls(w);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].projectId, 'p1');
  assert.equal(calls[0].packageId, 'dependencies:npm');
  assert.deepEqual([...calls[0].findingIds].sort(), packagesOf(demoState())[0].findingIds.slice().sort());
});

test('#170 a finding unselected in a package is left out of the issue, and the count follows', async () => {
  const w = await shown();
  const [npm] = w.cardHolding('minimist');
  assert.ok(npm, 'the npm package is shown');
  const axiosRow = w.packageFindings(npm).find((pf) => text(pf).includes('axios'));
  const box = axiosRow.querySelector('input[type="checkbox"]');
  assert.equal(box === null, false, 'each finding of a package has a checkbox');
  assert.equal(box.checked, true, 'checked while in the package');
  box.click();
  await settle();
  const [after] = w.cardHolding('minimist');
  const count = text(after.querySelector('[data-testid="security-package-count"]'));
  assert.match(count, /2 npm packages/);
  assert.match(count, /3 findings/);
  w.fire(after.querySelector('[data-testid="security-package-create"]'));
  await settle();
  const [call] = createCalls(w);
  assert.equal(call.findingIds.includes(w.idOf('axios')), false, 'axios stays out');
  assert.equal(call.findingIds.length, 3);
});

test('#170 a package made by hand from the findings selected in the list', async () => {
  const w = await shown();
  const axios = w.idOf('axios');
  const cookie = w.idOf('cookie');
  for (const id of [axios, cookie]) {
    const select = w.row(id)?.querySelector('[data-testid="security-finding-select"]');
    assert.ok(select, 'each finding row has a select checkbox');
    select.click();
    await settle();
  }
  const make = w.q('security-package-make');
  assert.equal(make === null, false, 'the make-a-package button');
  w.fire(make);
  await settle();
  const made = w.cardHolding('axios', 'cookie');
  assert.equal(made.length, 1, 'the package made by hand is shown');
  assert.equal(w.packageFindings(made[0]).length, 2);
  w.fire(made[0].querySelector('[data-testid="security-package-create"]'));
  await settle();
  const [call] = createCalls(w);
  assert.deepEqual([...call.findingIds].sort(), [axios, cookie].sort());
  assert.equal(call.packageId ?? null, null, 'a package made by hand has no suggested id');
});

test('#170 after the package is prioritized its findings show the issue and the roadmap stage', async () => {
  const w = await shown();
  assert.ok(w.cardHolding('minimist')[0], 'the npm package is shown');
  w.fire(w.cardHolding('minimist')[0].querySelector('[data-testid="security-package-create"]'));
  await settle();
  const [npm] = w.cardHolding('minimist');
  for (const pf of w.packageFindings(npm)) {
    assert.match(text(pf), new RegExp(`#${ISSUE}`), `${text(pf)}: its issue`);
    assert.match(text(pf), new RegExp(`roadmap stage ${STAGE}`), `${text(pf)}: its stage`);
  }
  for (const id of packagesOf(w.state)[0].findingIds) {
    const r = w.row(id);
    assert.equal(text(r.querySelector('[data-testid="security-finding-issue"]')), `#${ISSUE}`);
    assert.match(text(r.querySelector('[data-testid="security-finding-stage"]')), new RegExp(`roadmap stage ${STAGE}`));
  }
});

test('#170 "Fix all without a major upgrade" is gone from the tab and from the translations', async () => {
  const w = await shown();
  assert.equal(w.q('security-packages') === null, false, 'the packages replace it');
  assert.equal(w.q('security-fix-all-no-major'), null);
  assert.equal(/Fix all without a major upgrade/.test(text(w.box)), false);
  for (const lang of ['en', 'pt-BR']) {
    const keys = Object.keys(JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8')));
    assert.deepEqual(keys.filter((k) => k.startsWith('project_security.fix_all')), [], `${lang}: no fix-all key left`);
  }
});

test('#170 "Create issue and prioritize the package" is translated in en and pt-BR', () => {
  const en = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'en.json'), 'utf8'));
  const pt = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'pt-BR.json'), 'utf8'));
  const key = Object.keys(en).find((k) => k.startsWith('project_security.') && en[k] === 'Create issue and prioritize the package');
  assert.ok(key, 'the en key');
  assert.equal(typeof pt[key], 'string');
  assert.ok(pt[key] && pt[key] !== en[key], 'pt-BR has its own words');
});

test('#170 a read of the packages that fails says so in a toast and the findings stay on the tab', async () => {
  const state = demoState();
  const w = loadWindow({ state, packagesFail: 'disk full' });
  await w.PS.show('p1', w.box);
  await settle();
  const toast = w.toasts.find((m) => /Could not read the packages of findings/.test(m));
  assert.ok(toast, `a toast says the packages could not be read (toasts: ${JSON.stringify(w.toasts)})`);
  assert.match(toast, /disk full/, 'with the error');
  assert.equal(w.box.querySelectorAll('[data-testid="security-package"]').length, 0, 'no package shown');
  assert.equal(w.box.querySelectorAll('[data-testid="security-finding"]').length, store.view(state).findings.length, 'every finding still on the tab');
});
