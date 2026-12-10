// @ts-check
// #155 (Security tab phase 2): a code finding links to its file and line. The findings list of the Security tab
// (project-security-view.js findings(m)) drawn in a mini DOM like project-security-install-196.test.js, from the
// engine's own store (security-findings.js applyRun + view).
// The contract this file pins:
// - a code finding's row has a link/button data-testid="security-finding-open" whose text is "<file>:<line>" and
//   that carries data-file="<file>" and data-line="<line>";
// - a dependency finding's row has none.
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

const NOW = new Date('2026-12-02T10:00:00Z');
const BASE = { severity: 'medium', cvss: null, title: '', package: '', version: '', ecosystem: '', ids: [], rule: '', file: '', line: 0, commit: '', fixedIn: null, major: null, path: [], urls: [] };
const CODE = { ...BASE, tool: 'semgrep', kind: 'code', severity: 'high', title: 'Detected eval with a non-literal argument', rule: 'javascript.lang.security.audit.eval-detected.eval-detected', file: 'src/main.js', line: 12 };
const DEP = { ...BASE, tool: 'trivy', kind: 'dependency', severity: 'high', cvss: 7.5, title: 'qs prototype poisoning', package: 'qs', version: '6.5.2', ids: ['CVE-2022-24999'], file: 'package-lock.json', fixedIn: '6.5.3' };

function loadWindow() {
  const sandbox = {
    console, setTimeout, clearTimeout, queueMicrotask, Promise,
    api: {}, Select,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    errMsg: (e) => String(e?.message || e), showToast: () => {},
    dateOf: (iso) => String(iso).slice(0, 16).replace('T', ' '), fmtRelative: () => '48 min ago', uiLocale: () => 'en-US',
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const file of ['views/project/project-security-view.js', 'views/project/project-security.js']) vm.runInContext(fs.readFileSync(pageFileOf(file), 'utf8'), sandbox, { filename: path.basename(file) });
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  return { sandbox, box };
}

// the findings list of a store holding the Semgrep code finding and the Trivy dependency finding
function drawn() {
  const state = store.emptyState();
  store.applyRun(state, { toolId: 'semgrep', raws: [CODE], runStamp: 'run-1', now: NOW });
  store.applyRun(state, { toolId: 'trivy', raws: [DEP], runStamp: 'run-1', now: NOW });
  const view = store.view(state, { now: NOW });
  const { sandbox, box } = loadWindow();
  box.innerHTML = sandbox.ProjectSecurityView.findings({
    view, tools: [], filter: { severity: 'all', state: 'open', tool: 'all' }, open: new Set(), selected: new Set(), busy: false, creating: false, risk: null,
  });
  const rows = box.querySelectorAll('[data-testid="security-finding"]');
  const rowOf = (kindWord) => [...rows].find((r) => String(r.textContent).includes(kindWord)) || null;
  return { code: rowOf('src/main.js'), dep: rowOf('qs 6.5.2') };
}
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const attr = (el, name) => (el ? el.getAttribute(name) : null);

test('#155 a code finding links to its file and line: data-testid security-finding-open, "src/main.js:12", data-file and data-line', () => {
  const { code } = drawn();
  assert.ok(code, 'the code finding is drawn');
  const open = code.querySelector('[data-testid="security-finding-open"]');
  assert.ok(open, 'the link to the file and line');
  assert.deepEqual({ text: text(open), file: attr(open, 'data-file'), line: attr(open, 'data-line') }, { text: 'src/main.js:12', file: 'src/main.js', line: '12' });
});

test('#155 a dependency finding has no link to a file and line', () => {
  const { dep } = drawn();
  assert.ok(dep, 'the dependency finding is drawn');
  assert.equal(dep.querySelector('[data-testid="security-finding-open"]'), null);
});
