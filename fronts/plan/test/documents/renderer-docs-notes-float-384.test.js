// #374 / #384 the Documents editor's "One at a time" view (fronts/plan/views/docs/docs-notes.js renderFloat, docs.css):
// - the open review notes of the SHOWN section float over the reader (#docs-note-float, data-testid docs-note-float),
//   with the list's Apply / Edit / Discard under docs-float-* test ids (the left list keeps docs-review-note & co);
//   another section shows its own notes; "Whole document", the Markdown source or a section without notes: none;
// - "Hide notes" / "Show notes (N)" (data-testid docs-notes-toggle) collapses it for the session (sessionStorage
//   craftorio.docs.notesHidden) and brings it back;
// - the left column's full notes list sits in a collapsed "Reviewer's notes · N" (<details class="docs-notes-fold">);
// - the decision card takes the section pane: the reader (and the floating notes) are hidden only while a card is
//   shown (docs.css `.docs-decision-box:has(.docs-decision-card) ~ …`), so once the decisions are recorded, the
//   box holding only "N decisions recorded", the document shows again.
// The real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ITEM = 'write-doc';
const SPEC_MD = [
  '# Write doc',
  '',
  '## Requirements',
  '',
  '**R1. Documents screen.** The list of the work items and their documents.',
  '',
  '**R2. The living document.** The document is edited by request, one commit each.',
  '',
  '## Design',
  '',
  'The editor draws the document in a sandboxed page.',
  '',
  '## Open questions',
  '',
  '**D1. Offline list?** Should the list work offline? **Recommended:** yes.',
  '- Alternative: no.',
  '',
].join('\n');
// requirements: 2 notes, design: 1, general: 1
const NOTES = [
  { anchor: 'r1', severity: 'minor', quote: 'Documents screen', text: 'Name the offline case.' },
  { anchor: '#design', severity: 'major', text: 'Say how the page is sandboxed.' },
  { severity: 'minor', text: 'An old note without anchor.' },
  { anchor: 'spec-r2', severity: 'minor', text: 'Say who commits.' },
];
const REVIEW = { type: 'step.finished', step_id: 'review', output: { score: 8, summary: 'ok', checks: [], notes: NOTES } };
const EDIT_GATE = { type: 'approval.requested', approval_id: 'a3', step_id: 'edit', edit: { agent: 'writer' } };
const RECORDED_MD = SPEC_MD.replace('- Alternative: no.', '**Chosen:** yes.'); // D1 recorded (DocModel's CHOSEN)
const WRITER_TURN = { output: { source_text: RECORDED_MD, translation_text: '', reply: 'Done.' } };

async function editorApp({ session = {} } = {}) {
  let md = SPEC_MD; // the spec as committed (the writer's turn records D1)
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    session,
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listDocItems: async () => [{ item: ITEM, stage: 'design', docs: [
        { doc: 'intent', file: `docs/work/${ITEM}/intent.md`, status: 'accepted', translation: null },
        { doc: 'spec', file: `docs/work/${ITEM}/spec.md`, status: 'draft', translation: null },
      ] }],
      readDoc: async () => ({ item: ITEM, doc: 'spec', status: 'draft', source: { file: `docs/work/${ITEM}/spec.md`, markdown: md }, translation: null }),
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      requestEdit: async () => { md = RECORDED_MD; return WRITER_TURN; },
      applyDocRequest: async () => ({}),
      resolveApproval: async () => ({}),
      acceptDoc: async () => ({}),
    },
  });
  await app.boot();
  app.run("showView('docs')");
  await app.settle(10);
  await app.run(`DocsActions.openDoc('${ITEM}', 'spec')`);
  await app.settle(10);
  await app.run(`DocsActions.follow('r1', ${JSON.stringify([REVIEW, EDIT_GATE])})`);
  await app.settle(10);
  return app;
}

// ---- reading the page ----------------------------------------------------------------------------------------
const float = (app) => app.el('#docs-note-float');
const floatHtml = (app) => String(float(app).innerHTML || '');
const shownNotes = (app) => [...floatHtml(app).matchAll(/data-testid="docs-float-review-note"/g)].length;
const floatVisible = (app) => !float(app).classList.contains('hidden');
const listHtml = (app) => String(app.el('#docs-notes').innerHTML || '');
let clicks = 0;
async function chooseSection(app, id) {
  clicks += 1;
  await app.click(`#t-section-${clicks}`, { dataset: { docsSection: id }, attrs: { 'data-docs-section': id }, within: ['#docs-section-list', '#docs-editor'] });
  await app.settle(10);
}
async function showTab(app, tab) {
  clicks += 1;
  await app.click(`#t-tab-${clicks}`, { dataset: { docsTab: tab }, attrs: { 'data-docs-tab': tab }, within: ['#docs-toolbar-box', '#docs-editor'] });
  await app.settle(10);
}
async function toggle(app) {
  await app.click('[data-docs-notes-toggle]', { dataset: { docsNotesToggle: '' }, within: ['#docs-note-float', '#docs-section-pane', '#docs-editor'] });
  await app.settle(10);
}

// ---- the shown section's notes -------------------------------------------------------------------------------
test('#374 the shown section\'s open notes float over the reader: Requirements its 2, Design its 1, with Apply / Edit / Discard', async () => {
  const app = await editorApp();
  await chooseSection(app, 'requirements');
  assert.equal(floatVisible(app), true, 'no floating notes over Requirements');
  assert.equal(shownNotes(app), 2);
  assert.deepEqual(['Name the offline case.', 'Say who commits.', 'sandboxed', 'without anchor'].map((s) => text(floatHtml(app)).includes(s)), [true, true, false, false]);
  for (const id of ['docs-float-note-apply', 'docs-float-note-edit', 'docs-float-note-discard']) assert.equal(floatHtml(app).includes(`data-testid="${id}"`), true, `no ${id}`);
  assert.equal(/data-testid="docs-(review-note|note-apply)"/.test(floatHtml(app)), false, 'the floating notes reuse the list\'s test ids');
  await chooseSection(app, 'design');
  assert.equal(shownNotes(app), 1);
  assert.equal(text(floatHtml(app)).includes('Say how the page is sandboxed.'), true);
});

test('#374 no floating notes over a section without notes, the Whole document or the Markdown source', async () => {
  const app = await editorApp();
  await chooseSection(app, 'open-questions');
  assert.deepEqual([floatVisible(app), shownNotes(app)], [false, 0], 'notes float over a section without notes');
  await chooseSection(app, 'design');
  assert.equal(floatVisible(app), true);
  await showTab(app, 'preview');
  assert.deepEqual([floatVisible(app), shownNotes(app)], [false, 0], 'notes float over the Whole document');
});

test('#374 "Hide notes" collapses them to "Show notes (N)" for the session; "Show notes" brings them back', async () => {
  const app = await editorApp();
  await chooseSection(app, 'requirements');
  assert.equal(text(floatHtml(app)).includes('Hide notes'), true, 'no Hide notes');
  await toggle(app);
  assert.equal(float(app).classList.contains('collapsed'), true, 'not collapsed');
  assert.deepEqual([shownNotes(app), text(floatHtml(app))], [0, 'Show notes (2)']);
  assert.equal(app.sandbox.sessionStorage.getItem('craftorio.docs.notesHidden'), '1');
  await chooseSection(app, 'design'); // kept while moving between sections
  assert.equal(text(floatHtml(app)), 'Show notes (1)');
  await toggle(app);
  assert.equal(float(app).classList.contains('collapsed'), false);
  assert.equal(shownNotes(app), 1);
  assert.equal(app.sandbox.sessionStorage.getItem('craftorio.docs.notesHidden'), '0');
});

test('#374 the notes hidden earlier in the session start collapsed', async () => {
  const app = await editorApp({ session: { 'craftorio.docs.notesHidden': '1' } });
  await chooseSection(app, 'requirements');
  assert.deepEqual([floatVisible(app), float(app).classList.contains('collapsed'), text(floatHtml(app))], [true, true, 'Show notes (2)']);
});

test('#374 the left column keeps every open note in a collapsed "Reviewer\'s notes · 4"', async () => {
  const app = await editorApp();
  const html = listHtml(app);
  assert.match(html, /^<details class="docs-notes-fold">/, 'the list is not a collapsed <details>');
  assert.equal(text(html.slice(0, html.indexOf('</summary>'))), "Reviewer's notes · 4");
  assert.equal([...html.matchAll(/data-testid="docs-review-note"/g)].length, 4);
});

// ---- the reader beside the decision card (#384) -------------------------------------------------------------
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'views', 'docs', 'docs.css'), 'utf8');

test('#384 docs.css hides the reader and the floating notes only while a decision card is shown, not while the box has any content', () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(rules, /\.docs-decision-box:has\(\.docs-decision-card\)\s*~\s*\.docs-reader\s*\{\s*display:\s*none;?\s*\}/);
  assert.match(rules, /\.docs-decision-box:has\(\.docs-decision-card\)\s*~\s*\.docs-note-float\b/);
  assert.equal(/\.docs-decision-box:not\(:empty\)\s*~/.test(rules), false, 'a rule still hides by the box being non-empty');
  // the card takes the pane's height instead of a squeezed strip
  assert.match(rules, /\.docs-decision-box:has\(\.docs-decision-card\)\s*\{[^}]*flex:\s*1 1 auto/);
});

test('#384 the decision box holds a card while D1 is open, and only the "recorded" line once it is recorded (the reader back)', async () => {
  const app = await editorApp();
  await chooseSection(app, 'open-questions');
  const box = () => String(app.el('#docs-decision-box').innerHTML || '');
  assert.equal(box().includes('data-testid="docs-decision-card"'), true, 'no decision card for D1');
  const option = /<button[^>]*data-testid="docs-decision-option"[^>]*data-docs-option="0"[^>]*>/.exec(box())?.[0] || /<button[^>]*data-docs-option="0"[^>]*data-testid="docs-decision-option"[^>]*>/.exec(box())?.[0] || '';
  assert.notEqual(option, '', 'no first option on the card');
  const data = (html) => Object.fromEntries([...html.matchAll(/\s(data-[\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? '']));
  const press = async (html) => {
    const attrs = data(html);
    clicks += 1;
    await app.click(`#t-press-${clicks}`, { dataset: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v])), attrs, within: ['#docs-section-pane', '#docs-editor'] });
    await app.settle(20);
  };
  await press(option);
  const record = /<button[^>]*data-testid="docs-decisions-record"[^>]*>/.exec(box())?.[0] || '';
  assert.notEqual(record, '', 'no record button once D1 is answered');
  await press(record);
  assert.equal(app.callsTo('requestEdit').length, 1, 'the answer was not recorded');
  assert.equal(box().includes('data-testid="docs-decision-card"'), false, 'a decision card is still shown (the reader stays hidden)');
  assert.equal(box().includes('data-testid="docs-decisions-recorded"'), true, 'no "recorded" line');
});
