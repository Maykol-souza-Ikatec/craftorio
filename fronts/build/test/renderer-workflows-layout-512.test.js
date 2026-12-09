// #512: the Workflows screens at 1366 and 1024 px. No browser here: @craftorio/ui-kit/test/css-layout.js
// cascades style.css and the Workflows stylesheets (their @media rules for the window's width) onto the
// markup the renderer returns, resolves the grid columns the CSS gives at that width and estimates
// which element comes out wider than its box (what scrollWidth > clientWidth catches in a browser).
// - Definitions: a card of the paired groups (Planning and Design beside Monitor and improve) keeps
//   its actions row (Restore default, Show in Start, Download, Open in Builder, Run) inside.
// - The page head at 1024 px (Keep awake's box, the workspace folder) fits the view: no horizontal scroll.
// - Runs with the side panel open at 1366 px: the title column is wide enough to read a title.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n.js');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { parseHtml, styleSheet, layoutOf, elements, tracks, px } = require('@craftorio/ui-kit/test/css-layout.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(ROOT, rel);
const appSrc = fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', 'app.js'), 'utf8');
const workflowInputsSrc = fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', 'workflow-inputs.js'), 'utf8');
const src = fs.readFileSync(pageFileOf('views/workflows/workflows.js'), 'utf8');
const SHEETS = ['style.css', 'views/workflows/workflows.css', 'views/workflows/workflows-runs.css'];
// a title column narrower than this shows a pt-BR run title as "#392 Ag…" beside its project pill
const READABLE_TITLE = 240;

function withPtBr(t) {
  I18n.setLanguage('pt-BR');
  t.after(() => I18n.setLanguage('en'));
}
function extract(name, re, from = src) {
  const m = re.exec(from);
  assert.ok(m, `${name} not found: the source moved`);
  return m[0];
}

// the Definitions card renderer, loaded from the real source (renderer-workflow-definitions.test.js's seam)
function loadCard() {
  const sandbox = { state: { settings: {}, projects: [] }, CSS: { escape: String }, window: {} };
  sandbox.window = sandbox;
  vm.createContext(withI18n(sandbox));
  vm.runInContext(workflowInputsSrc, sandbox);
  vm.runInContext([
    extract('esc', /const esc = \(s\) => [^\n]+;/, appSrc),
    'function robotAvatar() { return "<svg width=\\"28\\"></svg>"; }',
    extract('wfDefs', /const wfDefs = \{[^\n]+\};/),
    extract('stepFlow', /function stepFlow\(w\) \{[\s\S]*?\n\}/),
    extract('stepList', /function stepList\(w\) \{[\s\S]*?\n\}/),
    extract('originBadge', /function originBadge\(w\) \{[\s\S]*?\n\}/),
    extract('workflowCard', /function workflowCard\(w\) \{[\s\S]*?\n\}/),
    'this.workflowCard = workflowCard;',
  ].join('\n'), sandbox);
  return sandbox.workflowCard;
}

// an edited bundled workflow with a newer default (Restore default and the "newer default" badge)
const WRITE_DOC = {
  name: 'write-doc', file: 'write-doc.yaml', version: '0.1.0', origin: 'modified', restorable: true,
  updateAvailable: true, bundledVersion: '0.2.0', category: 'plan',
  description: 'Writes a spec, a plan or an ADR from a task, reviewed before it is saved.',
  agents: { writer: { provider: 'claude', model: 'claude-opus-5-5' }, reviewer: { provider: 'codex', model: 'gpt-5' } },
  inputs: { mode: { enum: ['local', 'remote'], default: 'local' } },
  outputs: { doc_path: { description: 'The document written' } },
  steps: [{ id: 'write' }, { id: 'review' }, { id: 'approve', type: 'human_approval' }, { id: 'save' }],
};

// the view's content width at a window width: the sidebar and the view's side paddings taken out
function viewWidth(L, viewport) {
  const doc = parseHtml('<div class="app"><aside class="sidebar"></aside><main class="content"><section class="view"></section></main></div>');
  const all = elements(doc);
  const sidebar = all.find((e) => e.classes.has('sidebar'));
  const view = all.find((e) => e.classes.has('view'));
  const s = L.computed(view);
  return viewport - (px(L.computed(sidebar).width) || 0) - (px(s.padL) || 0) - (px(s.padR) || 0);
}
const gapOf = (L, el) => px(L.computed(el).columnGap) || 0;
const padOf = (L, el) => (px(L.computed(el).padL) || 0) + (px(L.computed(el).padR) || 0);

test('#512 Definitions at 1366 px: a card of the paired groups keeps its actions row inside', (t) => {
  withPtBr(t);
  const sheet = styleSheet(SHEETS, { viewport: 1366 });
  const L = layoutOf(sheet);
  const card = String(loadCard()(WRITE_DOC));
  const doc = parseHtml(`<div class="wf-list"><div class="wf-group-pair">
    <section class="wf-section wf-group wf-group-planning-design"><div class="wf-grid">${card}</div></section>
    <section class="wf-section wf-group wf-group-monitor-improve"><div class="wf-grid"></div></section>
  </div></div>`);
  const all = elements(doc);
  const pair = all.find((e) => e.classes.has('wf-group-pair'));
  const grid = all.find((e) => e.classes.has('wf-grid'));
  const article = all.find((e) => e.classes.has('wf-card'));
  const group = tracks(L.computed(pair).gridTemplateColumns, viewWidth(L, 1366), gapOf(L, pair))[0];
  const cardWidth = tracks(L.computed(grid).gridTemplateColumns, group, gapOf(L, grid))[0];
  const found = L.overflows(article, cardWidth);
  assert.deepEqual(found, [], `a ${Math.round(cardWidth)}px card in a ${Math.round(group)}px group; wider than their box:\n${found.join('\n')}`);
});

test('#512 the Workflows page head at 1024 px fits the view (Keep awake and a long workspace folder)', (t) => {
  withPtBr(t);
  const L = layoutOf(styleSheet(SHEETS, { viewport: 1024 }));
  const head = extract('page-head', /<div class="page-head">[\s\S]*?(?=\n {8}<div class="tabs page-tabs")/);
  const sandbox = withI18n({});
  vm.createContext(sandbox);
  const html = vm.runInContext(`\`${head}\``, sandbox)
    .replace(/(<span id="workflows-page-title">)[^<]*/, '$1Definições')
    .replace('<span id="workflows-dir" class="mono"></span>', '<span id="workflows-dir" class="mono">C:\\Users\\maria.fernanda.oliveira\\Documents\\craftorio-workspace\\workflows</span>')
    .replace('<span class="badge keep-awake-status" data-keep-awake-status></span>', '<span class="badge keep-awake-status" data-keep-awake-status>Desligado</span>');
  const doc = parseHtml(`<section class="view">${html}</section>`);
  const pageHead = elements(doc).find((e) => e.classes.has('page-head'));
  const width = viewWidth(L, 1024);
  const found = L.overflows(pageHead, width);
  assert.deepEqual(found, [], `the page head in a ${Math.round(width)}px view; wider than their box:\n${found.join('\n')}`);
});

test(`#512 Runs at 1366 px with the side panel open: the title column is at least ${READABLE_TITLE}px`, (t) => {
  withPtBr(t);
  const L = layoutOf(styleSheet(SHEETS, { viewport: 1366 }));
  const doc = parseHtml('<div class="rnb-split"><section class="rnb-card"><div class="rnb-grid-done rnb-row"></div></section><aside class="rnb-detail"></aside></div>');
  const all = elements(doc);
  const split = all.find((e) => e.classes.has('rnb-split'));
  const row = all.find((e) => e.classes.has('rnb-grid-done'));
  const cols = tracks(L.computed(split).gridTemplateColumns, viewWidth(L, 1366), gapOf(L, split));
  const list = cols[0] - 2; // the card's border
  const rowCols = tracks(L.computed(row).gridTemplateColumns, list - padOf(L, row), gapOf(L, row));
  assert.ok(rowCols[1] >= READABLE_TITLE, `a ${Math.round(list)}px list (${cols.length} columns: ${cols.map(Math.round).join(' + ')}): the title column is ${Math.round(rowCols[1])}px of ${rowCols.map(Math.round).join(' / ')}`);
});
