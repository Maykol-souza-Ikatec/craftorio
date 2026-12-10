// #512: the Workflows screens at 1366 and 1024 px. No browser here: @craftorio/ui-kit/test/css-layout.js
// cascades style.css and the Workflows stylesheets (their @media rules for the window's width) onto the
// markup the renderer returns, resolves the grid columns the CSS gives at that width and estimates
// which element comes out wider than its box (what scrollWidth > clientWidth catches in a browser).
// - Definitions: a card of the paired groups (Planning and Design beside Monitor and improve) keeps
//   its actions row (Restore default, Show in Start, Download, Open in Builder, Run) inside at 1024,
//   1366 and 1920 px, on one line at 1366 px; a paired group shown alone takes the whole width.
// - The page head and the Definitions toolbar at 1024 px fit the view: no horizontal scroll.
// - Runs with the side panel open at 1366 px: the title column is wide enough to read a title.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n.js');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { parseHtml, styleSheet, layoutOf, elements, tracks, px } = require('@craftorio/ui-kit/test/css-layout.js');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);
// app.js split (dom.js holds esc): the kit's page scripts in their load order
const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', f), 'utf8')).join('\n');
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

// a card of the paired groups at a window width: the card, its width, its group's width
function pairedCard(L, viewport) {
  const card = String(loadCard()(WRITE_DOC));
  const doc = parseHtml(`<div class="wf-list"><div class="wf-group-pair">
    <section class="wf-section wf-group wf-group-planning-design"><div class="wf-grid">${card}</div></section>
    <section class="wf-section wf-group wf-group-monitor-improve"><div class="wf-grid"></div></section>
  </div></div>`);
  const all = elements(doc);
  const pair = all.find((e) => e.classes.has('wf-group-pair'));
  const grid = all.find((e) => e.classes.has('wf-grid'));
  const group = tracks(L.computed(pair).gridTemplateColumns, viewWidth(L, viewport), gapOf(L, pair))[0];
  return { article: all.find((e) => e.classes.has('wf-card')), width: tracks(L.computed(grid).gridTemplateColumns, group, gapOf(L, grid))[0], group };
}

for (const viewport of [1024, 1366, 1920]) {
  test(`#512 Definitions at ${viewport} px: a card of the paired groups keeps its actions row inside`, (t) => {
    withPtBr(t);
    const L = layoutOf(styleSheet(SHEETS, { viewport }));
    const { article, width, group } = pairedCard(L, viewport);
    const found = L.overflows(article, width);
    assert.deepEqual(found, [], `a ${Math.round(width)}px card in a ${Math.round(group)}px group; wider than their box:\n${found.join('\n')}`);
  });
}

test('#512 Definitions at 1366 px: a paired card is wide enough for its actions on one line', (t) => {
  withPtBr(t);
  const L = layoutOf(styleSheet(SHEETS, { viewport: 1366 }));
  const { article, width } = pairedCard(L, 1366);
  const row = elements(article).find((e) => e.classes.has('wf-actions'));
  const items = row.children.filter((c) => c.tag && L.computed(c).display !== 'none');
  const oneLine = items.reduce((a, c) => a + L.minContent(c), 0) + (items.length - 1) * gapOf(L, row);
  assert.ok(oneLine <= width - padOf(L, article), `the actions need ${Math.round(oneLine)}px on one line in a ${Math.round(width)}px card`);
});

test('#512 Definitions: a paired group shown alone (its group pill) takes the whole width, not half of it', (t) => {
  withPtBr(t);
  const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  const filters = { innerHTML: '', querySelectorAll: () => [] };
  const search = { value: '' };
  const els = { '#workflows-list': box, '#wf-sections': filters, '#wf-search': search };
  const wf = (file, name, category) => ({ file, name, category, origin: 'default', steps: [{ id: 'write' }], agents: {} });
  const sandbox = {
    state: { workflows: [wf('a.yaml', 'Alpha', 'plan'), wf('m.yaml', 'Mon', 'monitor')], settings: {}, projects: [] },
    CSS: { escape: String }, document: { querySelector: (s) => els[s] || null, querySelectorAll: () => [] },
  };
  sandbox.window = sandbox;
  sandbox.$ = (s) => els[s];
  vm.createContext(withI18n(sandbox));
  vm.runInContext(workflowInputsSrc, sandbox);
  const appPart = (name, re) => extract(name, re, appSrc);
  vm.runInContext([
    appPart('CATEGORIES', /const CATEGORIES = \{[\s\S]*?\n\};/),
    appPart('esc', /const esc = \(s\) => [^\n]+;/),
    'function robotAvatar() { return ""; }',
    ...['WF_SECTIONS', 'WF_GROUPS'].map((n) => extract(n, new RegExp(`const ${n} = \\{[\\s\\S]*?\\n\\};`))),
    extract('WF_SHIP', /const WF_SHIP = \[[\s\S]*?\n\];/),
    ...['wfDefs', 'wfSectionOf', 'wfSectionName', 'wfByFile', 'wfBaseName', 'pipeGroup', 'typeShownBy'].map((n) => extract(n, new RegExp(`const ${n} = [^\\n]+;`))),
    ...['wfGroupOf', 'wfTypeRows', 'typeGrid', 'typeCard', 'typeMode', 'wfMatches', 'pipeMatches', 'renderWorkflowDefinitions', 'stepFlow', 'workflowCard', 'pipelineCard', 'wireWorkflowDefinitions', 'stepList', 'originBadge']
      .map((n) => extract(n, new RegExp(`function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))),
    'this.wfDefs = wfDefs; this.renderWorkflowDefinitions = renderWorkflowDefinitions;',
  ].join('\n'), sandbox);
  sandbox.wfDefs.section = 'planning-design';
  sandbox.renderWorkflowDefinitions();
  assert.match(box.innerHTML, /data-group="planning-design"/, 'the Planning and Design group is not shown');
  assert.doesNotMatch(box.innerHTML, /wf-group-pair/, 'a group shown alone still sits in the two-column pair');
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

test('#512 the Definitions toolbar at 1024 px (section chips, search, import) fits the view', (t) => {
  withPtBr(t);
  const L = layoutOf(styleSheet(SHEETS, { viewport: 1024 }));
  const bar = extract('wf-toolbar', /<div class="pr-toolbar wf-toolbar">[\s\S]*?\n {10}<\/div>/);
  const sandbox = withI18n({});
  vm.createContext(sandbox);
  const chips = ['Todos 36', 'Codificar e construir 15', 'Entregar e Manter 5', 'Planejamento e Design 11', 'Monitorar e melhorar 5']
    .map((c) => `<button class="chip">${c}</button>`).join('');
  const html = vm.runInContext(`\`${bar}\``, sandbox).replace(/(<div id="wf-sections"[^>]*>)<\/div>/, `$1${chips}</div>`);
  const toolbar = elements(parseHtml(html)).find((e) => e.classes.has('wf-toolbar'));
  const width = viewWidth(L, 1024);
  const found = L.overflows(toolbar, width);
  assert.deepEqual(found, [], `the toolbar in a ${Math.round(width)}px view; wider than their box:\n${found.join('\n')}`);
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
