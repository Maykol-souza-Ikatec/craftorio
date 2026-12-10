// #255: a code package of the Security tab with very many findings (fronts/analyser/views/project/
// project-security-view.js packages, state in project-security.js), in the mini DOM of
// project-security-packages-170.test.js, from the engine's own store (security-findings.js applyRun + view) and the
// fake service of ./project-security-helpers.js. Acceptance tests written before the code.
// Assumed contract (text, not markup):
// - a package shows its first 20 findings, sorted by file then line (numeric), each a "security-package-finding"
//   with its checkbox; below them a control "Show 1905 more" (pt-BR "Ver mais (1905)") shows the rest, then
//   "Show less" ("Ver menos") folds them back; the open state of each package survives a redraw of the tab
//   (ProjectSecurity.show again on the same project, as the polling does);
// - the controls are clickable elements found by their text (any tag): "Uncheck all" / "Check all"
//   ("Desmarcar todos" / "Marcar todos") act on every finding of the package, folded or not;
// - "security-package-count" ("1925 findings") and "Create issue and prioritize the package" count every checked
//   finding, folded or not;
// - the package's subject names at most 3 folders then "+ 2 folders" (pt-BR "+ 2 pastas"), the full list in the
//   title attribute of the same element;
// - a code finding with a file shows "file:line"; one without a file shows its rule or title, never a bare ":5",
//   and its package's subject is not "./";
// - a package over ~200 findings suggests splitting it by folder (en text matching /split/i, pt-BR /dividir/i);
//   a small one does not.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const I18n = require('@craftorio/shared/i18n');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const store = require('@craftorio/engine/domains/security/security-findings');
const { service } = require('./project-security-helpers');

const NOW = new Date('2026-12-02T10:00:00Z');
const BASE = { severity: 'medium', cvss: null, title: '', package: '', version: '', ecosystem: '', ids: [], rule: '', file: '', line: 0, commit: '', fixedIn: null, major: null, path: [], urls: [] };
const code = (file, line, more = {}) => ({ ...BASE, tool: 'semgrep', kind: 'code', title: 'Detected eval with a non-literal argument', rule: 'javascript.eval-detected', file, line, ...more });
const pad = (n) => String(n).padStart(3, '0');

// 1925 findings in src/m/: file-000.js at lines 25, 3 and 10, then file-001.js ... file-961.js at lines 100 and 7
function bigRaws() {
  const sorted = [code('src/m/file-000.js', 3), code('src/m/file-000.js', 10), code('src/m/file-000.js', 25)];
  for (let i = 1; i <= 961; i++) sorted.push(code(`src/m/file-${pad(i)}.js`, 7), code(`src/m/file-${pad(i)}.js`, 100));
  // unsorted: the odd places backwards, then the even ones
  return [...sorted.filter((_, i) => i % 2).reverse(), ...sorted.filter((_, i) => !(i % 2))];
}
const FIRST_20 = [
  'src/m/file-000.js:3', 'src/m/file-000.js:10', 'src/m/file-000.js:25',
  'src/m/file-001.js:7', 'src/m/file-001.js:100', 'src/m/file-002.js:7', 'src/m/file-002.js:100',
  'src/m/file-003.js:7', 'src/m/file-003.js:100', 'src/m/file-004.js:7', 'src/m/file-004.js:100',
  'src/m/file-005.js:7', 'src/m/file-005.js:100', 'src/m/file-006.js:7', 'src/m/file-006.js:100',
  'src/m/file-007.js:7', 'src/m/file-007.js:100', 'src/m/file-008.js:7', 'src/m/file-008.js:100',
  'src/m/file-009.js:7',
];
// 30 findings in lib/
const smallRaws = () => Array.from({ length: 30 }, (_, i) => code(`lib/x-${pad(i)}.js`, i + 1, { rule: 'lib.rule' }));

// packages as security:packages answers them: one per `groups` entry, its findings in the order of its raws
function packagesFor(groups) {
  return (findings) => groups.map(({ id, raws }) => {
    const ids = raws.map((r) => findings.find((f) => f.file === r.file && f.line === r.line && f.rule === r.rule)?.id).filter(Boolean);
    return { id, kind: 'code', title: id, findingIds: ids, count: ids.length, tools: ['semgrep'], filed: null };
  });
}

function loadWindow(groups) {
  const state = store.emptyState();
  store.applyRun(state, { toolId: 'semgrep', raws: groups.flatMap((g) => g.raws), runStamp: 'run-1', now: NOW });
  const { api, calls } = service({ state });
  const packages = packagesFor(groups);
  api.securityPackages = async (o) => { calls.push(['packages', o]); return { packages: packages(store.view(state, { now: NOW }).findings) }; };
  api.createSecurityPackageIssue = async (o) => { calls.push(['createPackageIssue', o]); return { ids: o.findingIds, filed: null }; };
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
  dom.document.addEventListener('change', (e) => PS.onChange(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const fire = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, calls, fire, state };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const plain = (x) => JSON.parse(JSON.stringify(x));

async function shown(groups, lang = 'en') {
  const was = I18n.getLanguage();
  I18n.setLanguage(lang);
  const w = loadWindow(groups);
  await w.PS.show('p1', w.box);
  await settle();
  const all = (testid, within = w.box) => [...within.querySelectorAll(`[data-testid="${testid}"]`)];
  const card = (id) => all('security-package').find((c) => c.getAttribute('data-package') === id) || null;
  const rows = (id) => all('security-package-finding', card(id));
  // the "file:line" each row shows
  const places = (id) => rows(id).map((r) => (text(r).match(/\S+:\d+/) || [''])[0]);
  const count = (id) => text(card(id)?.querySelector('[data-testid="security-package-count"]'));
  // the innermost element of the package whose own text matches `re` (a button, a link... whatever its tag)
  const control = (id, re) => {
    const els = card(id) ? [...card(id).getElementsByTagName('*')] : [];
    return els.filter((el) => re.test(text(el)) && !el.children.some((c) => re.test(text(c))))[0] || null;
  };
  const click = async (id, re) => {
    const el = control(id, re);
    assert.ok(el, `package ${id}: a control matching ${re} (its text: ${text(card(id)).slice(0, 300)})`);
    w.fire(el);
    await settle();
  };
  const redraw = async () => { await w.PS.show('p1', w.box); await settle(); };
  const checkboxOf = (id, place) => rows(id).find((r) => (text(r).match(/\S+:\d+/) || [''])[0] === place)?.querySelector('input[type="checkbox"]') || null;
  const restore = () => I18n.setLanguage(was);
  return { ...w, all, card, rows, places, count, control, click, redraw, checkboxOf, restore };
}

const BIG = 'code:src/m/';
const SMALL = 'code:lib/';
const big = () => [{ id: BIG, raws: bigRaws() }];

test('#255 a 1925-finding package shows its first 20 findings, sorted by file then line, and "Show 1905 more"', async (t) => {
  const w = await shown(big());
  t.after(w.restore);
  assert.ok(w.card(BIG), 'the package is shown');
  assert.equal(w.rows(BIG).length, 20, 'only 20 rows');
  assert.equal(w.rows(BIG).filter((r) => r.querySelector('input[type="checkbox"]')).length, 20, '20 checkboxes');
  assert.deepEqual(w.places(BIG), FIRST_20);
  assert.ok(w.control(BIG, /Show 1905 more/), `"Show 1905 more" (package text: ${text(w.card(BIG)).slice(-300)})`);
});

test('#255 pt-BR: the control says "Ver mais (1905)", then "Ver menos"', async (t) => {
  const w = await shown(big(), 'pt-BR');
  t.after(w.restore);
  assert.equal(w.rows(BIG).length, 20);
  await w.click(BIG, /Ver mais \(1905\)/);
  assert.equal(w.rows(BIG).length, 1925);
  assert.ok(w.control(BIG, /Ver menos/), '"Ver menos"');
});

test('#255 "Show 1905 more" shows every finding, a redraw keeps it open, "Show less" folds back; each package on its own', async (t) => {
  const w = await shown([{ id: BIG, raws: bigRaws() }, { id: SMALL, raws: smallRaws() }]);
  t.after(w.restore);
  assert.equal(w.rows(SMALL).length, 20, 'the small package folded too');
  assert.ok(w.control(SMALL, /Show 10 more/), 'the small package: "Show 10 more"');
  await w.click(BIG, /Show 1905 more/);
  assert.equal(w.rows(BIG).length, 1925, 'every finding shown');
  assert.ok(w.control(BIG, /Show less/), '"Show less"');
  assert.equal(w.control(BIG, /Show \d+ more/), null, 'no "Show n more" while open');
  await w.redraw();
  assert.equal(w.rows(BIG).length, 1925, 'still open after the redraw');
  assert.equal(w.rows(SMALL).length, 20, 'the other package stays folded');
  await w.click(BIG, /Show less/);
  assert.equal(w.rows(BIG).length, 20, 'folded back');
  assert.ok(w.control(BIG, /Show 1905 more/), '"Show 1905 more" again');
});

test('#255 a finding unchecked in the folded part stays out: the count and the issue count every checked finding', async (t) => {
  const w = await shown(big());
  t.after(w.restore);
  assert.match(w.count(BIG), /\b1925 findings\b/, 'every finding checked, folded or not');
  await w.click(BIG, /Show 1905 more/);
  const box = w.checkboxOf(BIG, 'src/m/file-500.js:7');
  assert.ok(box, 'the row of src/m/file-500.js:7 once open');
  assert.equal(box.checked, true);
  box.click();
  await settle();
  await w.click(BIG, /Show less/);
  assert.equal(w.rows(BIG).length, 20, 'folded');
  assert.match(w.count(BIG), /\b1924 findings\b/);
  w.fire(w.card(BIG).querySelector('[data-testid="security-package-create"]'));
  await settle();
  const [call] = plain(w.calls.filter(([c]) => c === 'createPackageIssue').map(([, o]) => o));
  assert.ok(call, 'the issue is created');
  const gone = w.state && Object.values(w.state.findings).find((f) => f.file === 'src/m/file-500.js' && f.line === 7)?.id;
  assert.equal(call.findingIds.length, 1924);
  assert.equal(call.findingIds.includes(gone), false, 'the unchecked finding stays out');
});

test('#255 "Uncheck all" / "Check all" act on the whole package', async (t) => {
  const w = await shown(big());
  t.after(w.restore);
  await w.click(BIG, /^Uncheck all$/);
  assert.match(w.count(BIG), /\b0 findings\b/);
  assert.equal(w.rows(BIG).filter((r) => r.querySelector('input[type="checkbox"]')?.checked).length, 0, 'no row checked');
  await w.click(BIG, /^Check all$/);
  assert.match(w.count(BIG), /\b1925 findings\b/);
  assert.equal(w.rows(BIG).filter((r) => r.querySelector('input[type="checkbox"]')?.checked).length, 20, 'the rows shown checked');
});

test('#255 pt-BR: "Desmarcar todos" / "Marcar todos"', async (t) => {
  const w = await shown(big(), 'pt-BR');
  t.after(w.restore);
  await w.click(BIG, /^Desmarcar todos$/);
  assert.match(w.count(BIG), /\b0 achados\b/);
  await w.click(BIG, /^Marcar todos$/);
  assert.match(w.count(BIG), /\b1925 achados\b/);
});

const FOLDERS = ['src/alpha/', 'src/beta/', 'src/delta/', 'src/epsilon/', 'src/gamma/'];
const fiveFolders = () => [{ id: 'code:src/alpha/', raws: FOLDERS.map((f, i) => code(`${f}a.js`, i + 1)) }];
// the element of the package's head whose title names every folder
const subjectOf = (w, id) => [...w.card(id).getElementsByTagName('*')].find((el) => FOLDERS.every((f) => String(el.getAttribute('title') || '').includes(f))) || null;

test('#255 a subject of 5 folders names 3 and "+ 2 folders", all 5 in its tooltip', async (t) => {
  const w = await shown(fiveFolders());
  t.after(w.restore);
  const subject = subjectOf(w, 'code:src/alpha/');
  assert.ok(subject, 'an element whose title names the 5 folders');
  const shownText = text(subject);
  assert.equal(FOLDERS.filter((f) => shownText.includes(f)).length, 3, `3 folders named: ${shownText}`);
  assert.match(shownText, /\+ ?2 folders/);
});

test('#255 pt-BR: "+ 2 pastas"', async (t) => {
  const w = await shown(fiveFolders(), 'pt-BR');
  t.after(w.restore);
  const subject = subjectOf(w, 'code:src/alpha/');
  assert.ok(subject, 'an element whose title names the 5 folders');
  assert.match(text(subject), /\+ ?2 pastas/);
});

test('#255 a code finding with a file shows "file:line" in its package', async (t) => {
  const w = await shown([{ id: 'code:src/', raws: [code('src/main.js', 12)] }]);
  t.after(w.restore);
  assert.deepEqual(w.places('code:src/'), ['src/main.js:12']);
});

test('#255 a code finding without a file shows its rule or title, never a bare ":5", and is not under "./"', async (t) => {
  const raws = [code('', 5, { rule: 'NODE_INTEGRATION_JS_CHECK', title: 'Disable nodeIntegration for untrusted origins' })];
  const w = await shown([{ id: 'code:./', raws }]);
  t.after(w.restore);
  const [row] = w.rows('code:./');
  assert.ok(row, 'the finding is in its package');
  const rowText = text(row);
  assert.ok(/NODE_INTEGRATION_JS_CHECK|Disable nodeIntegration/.test(rowText), `its rule or title: "${rowText}"`);
  assert.equal(/(^|\s):\d+/.test(rowText), false, `no bare ":5": "${rowText}"`);
  assert.equal([...w.card('code:./').getElementsByTagName('*')].some((el) => text(el) === './'), false, 'its subject is not "./"');
  const listed = w.all('security-finding').map((r) => r.innerHTML).join('');
  assert.equal(/>\s*:\d+\s*</.test(listed), false, 'no bare ":5" in the findings list either');
});

test('#255 a package over 200 findings suggests splitting it by folder; a small one does not', async (t) => {
  const w = await shown([{ id: BIG, raws: bigRaws() }, { id: SMALL, raws: smallRaws() }]);
  t.after(w.restore);
  assert.match(text(w.card(BIG)), /split/i, 'the big package suggests splitting');
  assert.equal(/split/i.test(text(w.card(SMALL))), false, 'the small package does not');
});

test('#255 pt-BR: the big package suggests dividing it', async (t) => {
  const w = await shown(big(), 'pt-BR');
  t.after(w.restore);
  assert.match(text(w.card(BIG)), /dividir/i);
});

// n code findings in lib/<id>/, one per file
const many = (id, n) => ({ id: `code:lib/${id}/`, raws: Array.from({ length: n }, (_, i) => code(`lib/${id}/f-${pad(i)}.js`, 1, { rule: `rule.${id}` })) });

test('#255 the split hint starts above 200 findings: 200 has none, 201 has it', async (t) => {
  const w = await shown([many('a', 200), many('b', 201)]);
  t.after(w.restore);
  assert.equal(w.count('code:lib/a/'), '200 findings');
  assert.equal(w.count('code:lib/b/'), '201 findings');
  assert.equal(/split/i.test(text(w.card('code:lib/a/'))), false, '200 findings: no split hint');
  assert.match(text(w.card('code:lib/b/')), /split/i, '201 findings: the split hint');
});

const PKGS = ['axios', 'express', 'lodash', 'minimist', 'qs'];
const dep = (name, i) => ({ ...BASE, tool: 'semgrep', kind: 'dependency', ecosystem: 'npm', package: name, version: '1.0.0', ids: [`GHSA-255-000${i}`], title: `${name} advisory`, rule: `dep.${name}` });

test('#255 a dependency package of 5 packages names 3 and "+ 2 more", never "folders"', async (t) => {
  const w = await shown([{ id: 'deps:npm', raws: PKGS.map(dep) }]);
  t.after(w.restore);
  const subject = [...w.card('deps:npm').getElementsByTagName('*')].find((el) => PKGS.every((p) => String(el.getAttribute('title') || '').includes(p))) || null;
  assert.ok(subject, 'an element whose title names the 5 packages');
  const shownText = text(subject);
  assert.equal(PKGS.filter((p) => shownText.includes(p)).length, 3, `3 packages named: ${shownText}`);
  assert.match(shownText, /\+ ?2 more/);
  assert.equal(/folder/i.test(shownText), false, `no "folders": ${shownText}`);
});
