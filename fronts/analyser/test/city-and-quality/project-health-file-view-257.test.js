// #257 acceptance: a Quality finding's files, readable and openable. Written before the code, in a mini DOM as
// project-health-730.test.js loads the Quality tab (window.ProjectHealth).
// - The finding's header (data-testid="architecture-finding-target") shows the first file's name with its folder
//   shortened from the left (`…/domains/po/product-owner.js`), its full path as the tooltip (title), `+n` kept.
// - Each `path:lines` of an expanded finding (data-testid="architecture-finding-file"), and the header's file,
//   opens the shared read-only file view (#256's modal, data-testid="file-view", role="dialog"; a page script
//   whose name contains `file-view`, loaded here when index.html lists it) on the file read with
//   api.readProjectFile(projectId, path, { commit: the report's head.commit }), the finding's ranges marked
//   (data-testid="file-view-line" with data-line and data-marked), the finding's title, kind and severity
//   next to the code, read-only, a "changed since the analysis" note (file-view-changed), a "no longer
//   exists" note (file-view-missing), the read's error shown, and a Close (file-view-close).
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('@craftorio/ui-kit/test/page-registries');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n.js');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const { pageScripts, scriptFile } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { buildModel } = require('@craftorio/shared/architecture-model');

const hash = '57'.repeat(20);
const LONG = 'packages/engine/domains/po/some/deeper/folder/structure/that/goes/on/and/on/product-owner.js';
const FILES = [{ path: 'src/run.js', lines: 100 }, { path: 'src/a.js', lines: 40 }];
const factsModel = () => buildModel({
  head: { commit: hash, date: '2026-01-05T12:00:00Z' }, branch: 'main', shallow: false, window: { since: null, until: null },
  files: FILES.map((f) => ({ ...f })), log: `\x01${hash} 2026-01-05T12:00:00Z\n\n${FILES.map((f) => `A\t${f.path}`).join('\n')}\n`,
  ignoreRevs: [], attributes: '', exclude: [], includeMass: true, complexity: null,
});

const TITLE = 'The product owner logic has no abstraction.';
// 0: high, a long first path and two more files; 1: medium, one short path; 2: low, two ranges of one file
const FINDINGS = [
  { kind: 'missing-abstraction', title: TITLE, severity: 'high', status: 'new', files: [{ path: LONG, lines: '1-3' }, { path: 'src/b.js', lines: '4' }, { path: 'src/c.js' }], evidence: 'Three copies.', refactor: 'Extract one.', filed: null, proposal: null },
  { kind: 'god-file', title: 'The run loop does too much.', severity: 'medium', status: 'kept', files: [{ path: 'src/run.js', lines: '2-3' }], evidence: 'It changes in every commit.', refactor: 'Split the loop.', filed: null, proposal: null },
  { kind: 'duplicated-rule', title: 'The rule is written twice.', severity: 'low', status: 'new', files: [{ path: 'src/a.js', lines: '2-3' }, { path: 'src/a.js', lines: '6-7' }], evidence: 'Two copies of the rule.', refactor: 'Keep one copy.', filed: null, proposal: null },
];
const REPORTS = [{ id: 'r1', date: '2026-10-20T10:00:00Z', findings: 3, simulated: true }];
const TEN_LINES = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join('\n');

// the shared modules and the page's project scripts the views/project/ views use, as index.html lists them,
// and #256's file view (any page script whose name has `file-view`; none before the code)
const SHARED = /\/packages\/shared\/(globs|json-schema|architecture-[\w-]+|city-[\w-]+|findings-model|code-complexity)\.js$/;
function projectScripts() {
  return pageScripts().filter((name) => SHARED.test(name) || name === 'date-range.js' || /file-view/.test(name)
    || (name.startsWith('views/project/') && name !== 'views/project/project.js'));
}

// `files`: what readProjectFile answers per path, an object ({ text, changed, missing }) or an Error (rejects)
// `gone`: the previous report's findings the latest no longer has (architecture:report's view.gone)
function healthWindow({ findings = FINDINGS, files = {}, gone = [] } = {}) {
  const calls = { read: [] };
  const view = () => ({
    report: { id: 'r1', date: '2026-10-20T10:00:00Z', head: { commit: hash }, simulated: true, report: { summary: 'A small engine.', areas: [], findings: findings.map(({ status, filed: _f, proposal, ...f }) => f) } },
    previousId: gone.length ? 'r0' : null, gone, runsSince: 0, running: null,
    findings: findings.map((f) => ({ ...f, sent: false, sentTo: null })),
  });
  const api = {
    architectureFacts: async () => ({ state: 'ok', model: factsModel(), exclude: [], gate: [] }),
    architectureReport: async () => JSON.parse(JSON.stringify(view())),
    listArchitectureReports: async () => JSON.parse(JSON.stringify(REPORTS)),
    architectureEstimate: async () => ({ estimate: { usd: 0.5, basis: 2 } }),
    architectureCity: async () => ({ state: 'not-git', model: null, validation: null }),
    chainEstimate: async () => null,
    refactorProposals: async () => [],
    listProjects: async () => [{ id: 'p1', name: 'fixture', folder: 'C:/fixture', exists: true }],
    readProjectFile: async (projectId, file, opts) => {
      calls.read.push({ projectId: String(projectId), file: String(file), commit: opts?.commit ?? null });
      const out = files[file];
      if (out instanceof Error) throw out;
      return { file, text: TEN_LINES, changed: false, ...(out || {}) };
    },
    onEvent: () => () => {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (fn) => setTimeout(fn, 0), cancelAnimationFrame: (h) => clearTimeout(h),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    api, state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture', exists: true }], simulationOnly: true, pv: { id: 'p1', project: { id: 'p1', folder: 'C:/fixture' } } },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${n}`, showToast: () => {}, openProjectView: () => {},
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  dom.classes.Element.prototype.getContext = () => null;
  withI18n(sandbox);
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(sandbox);
  for (const name of projectScripts()) vm.runInContext(fs.readFileSync(scriptFile(name), 'utf8'), sandbox, { filename: path.basename(name) });
  const PH = sandbox.ProjectHealth;
  assert.equal(typeof PH?.show, 'function', 'window.ProjectHealth.show(projectId, box)');
  dom.document.addEventListener('click', (e) => sandbox.ProjectHealth.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PH, box, doc: dom.document, calls, click };
}

const settle = async () => { for (let i = 0; i < 15; i++) await new Promise((r) => setImmediate(r)); };
const q = (root, id) => root?.querySelector(`[data-testid="${id}"]`) || null;
const qa = (root, id) => Array.from(root?.querySelectorAll(`[data-testid="${id}"]`) || []);
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const hidden = (el) => el.hasAttribute('hidden') || el.classList.contains('hidden') || el.style.display === 'none'
  || (el.localName === 'dialog' && !el.hasAttribute('open'));
// shown: in the document and neither it nor a parent hidden
const shown = (el) => { if (!el?.isConnected) return false; for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentNode) if (hidden(cur)) return false; return true; };
// the finding whose header's file is `file` (its full path in the target's title)
const findingOf = (w, file) => qa(w.box, 'architecture-finding').find((el) => q(el, 'architecture-finding-target')?.getAttribute('title') === file) || null;
const fileEntry = (w, label) => qa(w.box, 'architecture-finding-file').find((el) => text(el) === label) || null;
const fileView = (w) => qa(w.doc, 'file-view').find(shown) || null;
const markedLines = (view) => qa(view, 'file-view-line').filter((el) => el.getAttribute('data-marked') !== null).map((el) => Number(el.getAttribute('data-line')));

async function openHealth(t, opts) {
  const was = I18n.getLanguage();
  I18n.setLanguage('en');
  t.after(() => I18n.setLanguage(was));
  const w = healthWindow(opts);
  w.PH.show('p1', w.box);
  await settle();
  assert.equal(qa(w.box, 'architecture-finding').length, (opts?.findings || FINDINGS).length, 'the tab drew the report\'s findings');
  return w;
}

// clicks the expanded finding's entry `label` (`path:lines`) and waits for the view
async function openEntry(w, label) {
  const entry = fileEntry(w, label);
  assert.equal(entry !== null, true, `a clickable data-testid="architecture-finding-file" reading "${label}": ${qa(w.box, 'architecture-finding-file').map(text).join(' | ')}`);
  w.click(entry);
  await settle();
  const view = fileView(w);
  assert.equal(view !== null, true, 'the file view (data-testid="file-view") is open');
  return view;
}

// ---- the readable name ------------------------------------------------------------------------------

test('#257 a long first path shows its name with the folder cut from the left, the full path as tooltip, and +n', async (t) => {
  const w = await openHealth(t);
  const target = q(findingOf(w, LONG), 'architecture-finding-target');
  assert.equal(target !== null, true, `data-testid="architecture-finding-target" titled with the full path: ${qa(w.box, 'architecture-finding-target').map((el) => el.getAttribute('title')).join(' | ')}`);
  const shownText = text(target);
  assert.equal(shownText.startsWith('…'), true, `cut from the left: "${shownText}"`);
  assert.equal(shownText.includes('+2'), true, `the two more files: "${shownText}"`);
  const name = shownText.replace(/\s*\+2\s*$/, '');
  assert.equal(name.endsWith('product-owner.js'), true, `the file name whole at the end: "${name}"`);
  assert.equal(name.length < LONG.length, true, `shorter than the full path: "${name}"`);
});

test('#257 a short path shows its name whole, the full path as tooltip, no +n', async (t) => {
  const w = await openHealth(t);
  const target = q(findingOf(w, 'src/run.js'), 'architecture-finding-target');
  assert.equal(target !== null, true, 'the header target titled "src/run.js"');
  const shownText = text(target);
  assert.equal(shownText.endsWith('run.js'), true, `the name: "${shownText}"`);
  assert.equal(shownText.includes('+'), false, `one file, no +n: "${shownText}"`);
});

// ---- opening the file view ----------------------------------------------------------------------------

test('#257 clicking a path:lines reads the file at the report\'s commit and opens the view with that range marked', async (t) => {
  const w = await openHealth(t);
  const view = await openEntry(w, 'src/run.js:2-3');
  assert.deepEqual(w.calls.read, [{ projectId: 'p1', file: 'src/run.js', commit: hash }]);
  assert.equal(view.getAttribute('role'), 'dialog');
  assert.equal(text(q(view, 'file-view-path')).includes('src/run.js'), true, `the path: "${text(q(view, 'file-view-path'))}"`);
  const lines = qa(view, 'file-view-line').map((el) => Number(el.getAttribute('data-line')));
  assert.deepEqual(lines, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'one line per line of the file, numbered from 1');
  assert.deepEqual(markedLines(view), [2, 3], 'only the finding\'s range is marked');
});

test('#257 a finding entry without lines reads as its path', async (t) => {
  const w = await openHealth(t);
  assert.equal(fileEntry(w, 'src/c.js') !== null, true, `an entry "src/c.js": ${qa(w.box, 'architecture-finding-file').map(text).join(' | ')}`);
  assert.equal(fileEntry(w, `${LONG}:1-3`) !== null, true, 'the long path whole in the details, with its lines');
});

test('#257 several ranges of one file in a finding are all marked, from either entry', async (t) => {
  for (const label of ['src/a.js:2-3', 'src/a.js:6-7']) {
    const w = await openHealth(t);
    const view = await openEntry(w, label);
    assert.deepEqual(markedLines(view), [2, 3, 6, 7], `from ${label}`);
  }
});

test('#257 clicking the header\'s file opens the view on the first file with its ranges marked', async (t) => {
  const w = await openHealth(t);
  const target = q(findingOf(w, LONG), 'architecture-finding-target');
  assert.equal(target !== null, true, 'the header target titled with the long path');
  w.click(target);
  await settle();
  assert.deepEqual(w.calls.read, [{ projectId: 'p1', file: LONG, commit: hash }]);
  const view = fileView(w);
  assert.equal(view !== null, true, 'the file view is open');
  assert.deepEqual(markedLines(view), [1, 2, 3]);
});

test('#257 the view shows the finding\'s title, kind and severity, and is read-only', async (t) => {
  const w = await openHealth(t);
  const view = await openEntry(w, `${LONG}:1-3`);
  assert.equal(text(q(view, 'file-view-title')), TITLE);
  assert.equal(text(q(view, 'file-view-kind')).includes('missing-abstraction'), true, `the kind: "${text(q(view, 'file-view-kind'))}"`);
  assert.equal(/high/i.test(text(q(view, 'file-view-severity'))), true, `the severity: "${text(q(view, 'file-view-severity'))}"`);
  assert.equal(view.querySelectorAll('textarea').length, 0, 'no textarea');
  const editable = Array.from(view.querySelectorAll('[contenteditable]')).filter((el) => el.getAttribute('contenteditable') !== 'false').length;
  assert.equal(editable, 0, 'nothing contenteditable');
});

// ---- the file's state since the analysis --------------------------------------------------------------

test('#257 a file changed since the analysis says so in the view', async (t) => {
  const w = await openHealth(t, { files: { 'src/run.js': { changed: true } } });
  const view = await openEntry(w, 'src/run.js:2-3');
  assert.equal(shown(q(view, 'file-view-changed')), true, 'data-testid="file-view-changed" shown');
  assert.equal(q(view, 'file-view-missing') !== null && shown(q(view, 'file-view-missing')), false, 'not missing');
});

test('#257 a file that no longer exists says so in the view', async (t) => {
  const w = await openHealth(t, { files: { 'src/run.js': { text: '', changed: false, missing: true } } });
  const view = await openEntry(w, 'src/run.js:2-3');
  assert.equal(shown(q(view, 'file-view-missing')), true, 'data-testid="file-view-missing" shown');
});

test('#257 an unchanged file shows neither the changed nor the missing note', async (t) => {
  const w = await openHealth(t);
  const view = await openEntry(w, 'src/run.js:2-3');
  assert.equal(qa(view, 'file-view-changed').some(shown), false, 'no changed note');
  assert.equal(qa(view, 'file-view-missing').some(shown), false, 'no missing note');
});

test('#257 Close closes the file view', async (t) => {
  const w = await openHealth(t);
  const view = await openEntry(w, 'src/run.js:2-3');
  const close = q(view, 'file-view-close');
  assert.equal(close !== null, true, 'data-testid="file-view-close"');
  w.click(close);
  await settle();
  assert.equal(fileView(w) === null, true, 'the dialog is gone or hidden');
});

test('#257 a read that fails (outside the project) shows its message, no crash', async (t) => {
  const message = 'The file is outside the project folder.';
  const w = await openHealth(t, { files: { 'src/run.js': new Error(message) } });
  const entry = fileEntry(w, 'src/run.js:2-3');
  assert.equal(entry !== null, true, 'the entry "src/run.js:2-3"');
  w.click(entry);
  await settle();
  assert.equal(w.calls.read.length, 1, 'the file was asked for');
  assert.equal(text(w.doc.body).includes(message), true, 'the error\'s message is shown');
  assert.equal(q(w.box, 'project-health') !== null, true, 'the tab is still drawn');
});

// ---- after the review: a gone finding's commit, the severity badge's colour ---------------------------------

test('#257 a gone finding opens its file at the previous report\'s commit (reportCommit), its range marked', async (t) => {
  const previous = '0a'.repeat(20);
  const gone = [{ kind: 'god-file', title: 'The old loop did too much.', severity: 'medium', status: 'gone', score: 40, files: [{ path: 'src/old.js', lines: '4-5' }], evidence: 'Old.', refactor: 'Gone now.', reportCommit: previous }];
  const w = await openHealth(t, { gone });
  const entry = qa(w.box, 'architecture-finding-gone').flatMap((el) => qa(el, 'architecture-finding-file')).find((el) => text(el) === 'src/old.js:4-5') || null;
  assert.equal(entry !== null, true, 'the gone finding lists "src/old.js:4-5"');
  w.click(entry);
  await settle();
  assert.deepEqual(w.calls.read, [{ projectId: 'p1', file: 'src/old.js', commit: previous }], 'read as the previous analysis read it, not at the latest report\'s commit');
  const view = fileView(w);
  assert.equal(view !== null, true, 'the file view is open');
  assert.deepEqual(markedLines(view), [4, 5]);
  assert.equal(text(q(view, 'file-view-title')), 'The old loop did too much.');
});

test('#257 the view\'s severity badge carries the list\'s sev-* class (the same colours, decision #154)', async (t) => {
  for (const [label, sev] of [[`${LONG}:1-3`, 'sev-high'], ['src/run.js:2-3', 'sev-medium'], ['src/a.js:2-3', 'sev-low']]) {
    const w = await openHealth(t);
    const view = await openEntry(w, label);
    const badge = q(view, 'file-view-severity');
    assert.equal(badge !== null, true, `a severity badge for ${label}`);
    assert.equal(badge.classList.contains('fv-sev'), true, `fv-sev on ${label}: ${badge.getAttribute('class')}`);
    assert.equal(badge.classList.contains(sev), true, `${sev} on ${label}: ${badge.getAttribute('class')}`);
  }
});
