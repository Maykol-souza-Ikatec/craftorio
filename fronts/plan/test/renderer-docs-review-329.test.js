// #329 the reviewer's verdict and its notes in the Documents editor (Plan & Design › Documents,
// fronts/plan/views/docs/docs.js with docs-review.js, DocsReview): the review score as its own element coloured by
// quality (never amber) with a verdict in words; the open notes listed apart, pinned to the sections, each with
// Aplicar (sends it to the writer), Editar and Descartar; the section list counts each section's open notes; the
// next step bar's filled button is the next note action while notes are open, else the sign-off (the approval
// gate's accept); the old sign-off panel over the document is gone. Acceptance tests written before the code: the
// real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api.
//
// The contract (the developer renders exactly these; id == data-testid):
// - `[data-testid="docs-review-verdict"]`, shown when the review has a score: `data-quality` = good | acceptable |
//   weak (DocsReview.quality: >= 9, >= 7, else); its visible text holds the score ("9.7" or "9,7") and the verdict
//   in words (docs.verdict_good / _acceptable / _weak in the UI language); no class of it or inside it contains
//   'amber' or 'warn'. Absent before any review.
// - `[data-testid="docs-review-notes"]` lists the open notes apart, grouped under a heading per section; each
//   `[data-testid="docs-review-note"]` carries `data-docs-section="<section id | general>"` (DocsReview.group) and
//   holds `[data-testid="docs-note-apply"]`, `[data-testid="docs-note-edit"]`, `[data-testid="docs-note-discard"]`
//   (their click wired on `#docs-editor` or one of its boxes, from the data-* attributes they carry). A note without
//   anchor, or whose anchor matches no section, sits under a group whose text has docs.notes_general.
// - each section item (`[data-testid="docs-section-item"][data-docs-section=id]`, #325) holds
//   `[data-testid="docs-section-notes"]` whose text is the number of that section's open notes; none at 0.
// - Descartar removes the note (its count goes down / disappears). Aplicar at the approval gate: the note leaves
//   the open list (queued) and goes to the writer (today: the gate answered `revise`, resolveApproval; at the edit
//   gate a requestEdit about the note).
// - `#docs-next-step` (data-testid docs-next-step, the editor's only `primary` button), at the approval gate
//   (step_id 'approval', choices accept / revise / stop): with open notes its text is not the accept label (a note
//   action); with none open (all discarded, or a review with notes: []) its text is the document's accept label
//   (docs.sign_off_spec for a spec). Disabled, it has a non-empty title.
// - no old sign-off panel (`[data-testid="doc-signoff"]`, DocsPanels.signoff) over the document: the accept label
//   is the text of exactly one button of the editor.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const I18N = path.join(__dirname, '..', '..', '..', 'packages', 'shared', 'i18n');
const catalogs = { en: JSON.parse(fs.readFileSync(path.join(I18N, 'en.json'), 'utf8')), 'pt-BR': JSON.parse(fs.readFileSync(path.join(I18N, 'pt-BR.json'), 'utf8')) };
const tr = (key, lang = 'en') => catalogs[lang][key];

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
  '',
].join('\n');

// requirements: 2 notes (r1, spec-r2), design: 1, general: 2 (no anchor, an anchor matching no section)
const NOTES = [
  { anchor: 'r1', severity: 'minor', quote: 'Documents screen', text: 'Name the offline case.' },
  { anchor: '#design', severity: 'major', text: 'Say how the page is sandboxed.' },
  { severity: 'minor', text: 'An old note without anchor.' },
  { anchor: 'spec-r2', severity: 'minor', text: 'Say who commits.' },
  { anchor: 'costs', severity: 'minor', text: 'A note on a section that is gone.' },
];
const review = (score, notes = NOTES) => ({ type: 'step.finished', step_id: 'review', output: { score, summary: 'ok', checks: [], notes: notes.map((n) => ({ ...n })) } });
const APPROVAL = {
  type: 'approval.requested', approval_id: 'a4', step_id: 'approval', message: 'The reviewer scored the spec.',
  choices: [{ id: 'accept', label: 'Sign off spec' }, { id: 'revise', label: 'Back to the edit' }, { id: 'stop', label: 'Stop without accepting' }],
};
const ACCEPT_KEY = 'docs.sign_off_spec'; // the spec's accept (DocsPanels.GATE.spec)

async function editorApp({ lang = 'en', api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listDocItems: async () => [{ item: ITEM, stage: 'design', docs: [
        { doc: 'intent', file: `docs/work/${ITEM}/intent.md`, status: 'accepted', translation: 'intent.pt-BR.md' },
        { doc: 'spec', file: `docs/work/${ITEM}/spec.md`, status: 'draft', translation: null },
      ] }],
      readDoc: async () => ({ item: ITEM, doc: 'spec', status: 'draft', source: { file: `docs/work/${ITEM}/spec.md`, markdown: SPEC_MD }, translation: null }),
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      requestEdit: async () => ({ output: { source_text: 'x', translation_text: 'x', reply: 'Done.' } }),
      applyDocRequest: async () => ({}),
      resolveApproval: async () => ({}),
      acceptDoc: async () => ({}),
      ...api,
    },
  });
  await app.boot();
  if (lang !== 'en') app.sandbox.I18n.setLanguage(lang);
  app.run("showView('docs')");
  await app.settle(10);
  return app;
}

async function openSpec(app, events = []) {
  await app.run(`DocsActions.openDoc('${ITEM}', 'spec')`);
  await app.settle(10);
  if (events.length) {
    await app.run(`DocsActions.follow('r1', ${JSON.stringify(events)})`);
    await app.settle(10);
  }
}

// ---- reading the page (as renderer-docs-sections-325.test.js) -------------------------------------------
function elementAt(html, start) {
  const tag = /^<([a-zA-Z][\w-]*)/.exec(html.slice(start))?.[1];
  if (!tag) return '';
  const re = new RegExp(`<(/?)${tag}(?=[\\s>/])[^>]*>`, 'g');
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1]) depth -= 1;
    else if (!m[0].endsWith('/>') && !/^<(input|img|br|hr)\b/i.test(m[0])) depth += 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return html.slice(start);
}
function elementsWith(html, mark) {
  const out = [];
  let from = 0;
  for (;;) {
    const at = html.indexOf(mark, from);
    if (at < 0) return out;
    const el = elementAt(html, html.lastIndexOf('<', at));
    if (el) out.push(el);
    from = at + mark.length;
  }
}
const fragment = (html, mark) => elementsWith(html, mark)[0] || '';
const openTag = (html) => html.slice(0, html.indexOf('>') + 1);
function attrsOf(html) {
  const attrs = {};
  for (const m of openTag(html).replace(/^<[\w-]+/, '').replace(/\/?>$/, '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[m[1]] = m[2] ?? '';
  return attrs;
}
const staticMarkup = (app) => String(app.defs.get('docs')?.markup || '');
const NOT_EDITOR = /^#docs-(new|list|intents|filters|views|sort|lead|chat)/;
const editorElements = (app) => [...app.elements].filter(([k]) => /^#docs-/.test(k) && !NOT_EDITOR.test(k)).map(([, e]) => e);
const editorHtml = (app) => [fragment(staticMarkup(app), 'id="docs-editor-area"'), ...editorElements(app).map((e) => String(e.innerHTML || ''))].join('\n');
const byTestid = (app, id) => elementsWith(editorHtml(app), `data-testid="${id}"`);

function controls(app) {
  const html = editorHtml(app);
  const out = [];
  for (const m of html.matchAll(/<(button|input|select|textarea|a)\b[^>]*>/gi)) {
    out.push({ tag: m[1].toLowerCase(), attrs: attrsOf(m[0]), text: text(elementAt(html, m.index) || m[0]) });
  }
  return out;
}
const primaryButtons = (app) => controls(app).filter((c) => c.tag === 'button' && String(c.attrs.class || '').split(/\s+/).includes('primary'))
  .map((c) => c.attrs['data-testid'] || c.text);
const nextStep = (app) => {
  const live = app.el('#docs-next-step');
  const html = fragment(fragment(editorHtml(app), 'data-testid="docs-next-step-bar"'), 'data-testid="docs-next-step"');
  const drawn = attrsOf(html);
  return {
    text: text(html),
    disabled: live.disabled === true || 'disabled' in drawn,
    title: String(live.title || live.getAttribute('title') || drawn.title || '').trim(),
  };
};

const verdict = (app) => {
  const html = byTestid(app, 'docs-review-verdict')[0];
  if (!html) return null;
  const classes = [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1]).join(' ');
  return { quality: attrsOf(html)['data-quality'] ?? null, text: text(html), classes };
};
// the open notes: { section, text, buttons: the testids of the buttons inside }
const notes = (app) => byTestid(app, 'docs-review-note').map((html) => ({
  section: attrsOf(html)['data-docs-section'] ?? null,
  text: text(html),
  buttons: [...html.matchAll(/<button\b[^>]*>/g)].map((m) => attrsOf(m[0])['data-testid']).filter(Boolean),
}));
// the open notes' count each section item shows: { [section id]: 'n' }
function sectionCounts(app) {
  const out = {};
  for (const html of byTestid(app, 'docs-section-item')) {
    const badge = fragment(html, 'data-testid="docs-section-notes"');
    if (badge) out[attrsOf(html)['data-docs-section']] = text(badge);
  }
  return out;
}

// ---- driving the page -----------------------------------------------------------------------------------
let clicks = 0;
const camel = (name) => name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
// a click on the drawn button `testid` of the note whose text holds `noteText` (first note when null): the
// button's own data-* attributes replayed on a fake target, the click bubbling through the editor
async function clickNote(app, testid, noteText = null) {
  const html = byTestid(app, 'docs-review-note').find((h) => noteText === null || text(h).includes(noteText));
  const button = html && fragment(html, `data-testid="${testid}"`);
  if (!button) return false;
  const attrs = Object.fromEntries(Object.entries(attrsOf(button)).filter(([k]) => k.startsWith('data-')));
  const dataset = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [camel(k), v]));
  clicks += 1;
  await app.click(`#t-note-${clicks}`, { dataset, attrs, within: ['#docs-notes', '#docs-section-list', '#docs-editor'] });
  await app.settle(10);
  return true;
}

// ---- the verdict ----------------------------------------------------------------------------------------
test('#329 the review score is its own element: good quality, the score and the verdict in words, never amber; none before a review', async () => {
  const app = await editorApp();
  await openSpec(app);
  assert.equal(verdict(app), null, 'a verdict before any review');
  await app.run(`DocsActions.follow('r1', ${JSON.stringify([review(9.7)])})`);
  await app.settle(10);
  const v = verdict(app);
  assert.notEqual(v, null, 'no docs-review-verdict after the review');
  assert.equal(v.quality, 'good');
  assert.match(v.text, /9[.,]7/);
  assert.equal(v.text.includes(tr('docs.verdict_good')), true, `the verdict words are missing: "${v.text}"`);
  assert.equal(/amber|warn/i.test(v.classes), false, `amber / warning class: "${v.classes}"`);
});

test('#329 the verdict follows the score (8 acceptable, 5 weak), in the UI language (pt-BR)', async () => {
  for (const [score, quality, key] of [[8, 'acceptable', 'docs.verdict_acceptable'], [5, 'weak', 'docs.verdict_weak']]) {
    const app = await editorApp({ lang: 'pt-BR' });
    await openSpec(app, [review(score)]);
    const v = verdict(app) || { quality: null, text: '', classes: '' };
    assert.equal(v.quality, quality, `score ${score}`);
    assert.equal(v.text.includes(tr(key, 'pt-BR')), true, `score ${score}: "${v.text}"`);
    assert.equal(/amber|warn/i.test(v.classes), false, `score ${score}: amber / warning class "${v.classes}"`);
  }
});

// ---- the notes ------------------------------------------------------------------------------------------
test('#329 the open notes are listed apart, each pinned to its section (or general) with Apply, Edit and Discard', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8)]);
  assert.equal(byTestid(app, 'docs-review-notes').length > 0, true, 'no docs-review-notes list');
  const list = notes(app);
  const sectionOf = (t) => list.find((n) => n.text.includes(t))?.section ?? null;
  assert.deepEqual(NOTES.map((n) => sectionOf(n.text)), ['requirements', 'design', 'general', 'requirements', 'general']);
  for (const n of list) {
    for (const id of ['docs-note-apply', 'docs-note-edit', 'docs-note-discard']) assert.equal(n.buttons.includes(id), true, `"${n.text}" has no ${id}`);
  }
});

test('#329 the notes without a section (no anchor, an anchor matching none) sit under the General group', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8)]);
  const box = text(byTestid(app, 'docs-review-notes')[0] || '');
  assert.equal(box.includes(tr('docs.notes_general')), true, `no "${tr('docs.notes_general')}" group: "${box}"`);
  const general = fragment(byTestid(app, 'docs-review-notes')[0] || '', tr('docs.notes_general'));
  assert.notEqual(general, '', 'the General heading is not in the list');
  assert.deepEqual(notes(app).filter((n) => n.section === 'general').map((n) => n.text.includes('old note') || n.text.includes('section that is gone')), [true, true]);
});

test('#329 each section item counts its open notes; a section without notes has no count', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8)]);
  assert.deepEqual(sectionCounts(app), { requirements: '2', design: '1' });
});

test('#329 Discard removes the note: its section\'s count goes away and the note leaves the list', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8), APPROVAL]);
  assert.equal(await clickNote(app, 'docs-note-discard', 'sandboxed'), true, 'no Discard on the design note');
  assert.deepEqual(sectionCounts(app), { requirements: '2' });
  assert.deepEqual(notes(app).map((n) => n.text.includes('sandboxed')), [false, false, false, false]);
});

test('#329 Apply at the approval gate sends the note to the writer and it leaves the open notes', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8), APPROVAL]);
  assert.equal(await clickNote(app, 'docs-note-apply', 'Name the offline case.'), true, 'no Apply on the r1 note');
  const revised = app.callsTo('resolveApproval').some((args) => args[0] === 'a4' && args[1] === 'revise');
  const asked = app.callsTo('requestEdit').some((args) => args.some((a) => String(a).includes('Name the offline case.')));
  assert.equal(revised || asked, true, 'the note was not sent to the writer (no revise answer, no request)');
  assert.equal(sectionCounts(app).requirements, '1', 'the applied note still counts as open');
});

// ---- the next step --------------------------------------------------------------------------------------
test('#329 at the approval gate with open notes the next step is a note action, not the sign-off, and the only primary button', async () => {
  const app = await editorApp();
  await openSpec(app, [review(8), APPROVAL]);
  const step = nextStep(app);
  assert.notEqual(step.text, '', 'no next step');
  assert.notEqual(step.text, tr(ACCEPT_KEY), 'the sign-off leads while notes are open');
  assert.deepEqual(primaryButtons(app), ['docs-next-step']);
});

test('#329 at the approval gate with no open note the next step is the sign-off (a review without notes, every note discarded)', async () => {
  const app = await editorApp();
  await openSpec(app, [review(9.5, []), APPROVAL]);
  assert.equal(nextStep(app).text, tr(ACCEPT_KEY), 'a review without notes');
  const other = await editorApp();
  await openSpec(other, [review(8), APPROVAL]);
  assert.equal(notes(other).length, NOTES.length, 'the open notes are not listed before Discard');
  for (let i = 0; i < NOTES.length && notes(other).length; i++) await clickNote(other, 'docs-note-discard');
  assert.deepEqual([notes(other).length, nextStep(other).text], [0, tr(ACCEPT_KEY)], 'every note discarded');
});

test('#329 the sign-off off while its answer is on its way has a title saying why', async () => {
  let release = () => {};
  const app = await editorApp({ api: { acceptDoc: () => new Promise((resolve) => { release = resolve; }) } });
  await openSpec(app, [review(9.5, []), APPROVAL]);
  const clicked = app.click('#docs-editor', { dataset: { docsGate: 'accept' } });
  await app.settle(10);
  const step = nextStep(app);
  release({});
  await clicked;
  assert.equal(step.disabled, true, 'the sign-off is still on while its answer is on its way');
  assert.notEqual(step.title, '', 'the disabled sign-off has no title');
});

test('#329 no old sign-off panel over the document: the accept is the text of exactly one button', async () => {
  const app = await editorApp();
  await openSpec(app, [review(9.5, []), APPROVAL]);
  assert.equal(byTestid(app, 'doc-signoff').length, 0, 'the old sign-off panel is still drawn');
  const accepts = controls(app).filter((c) => c.tag === 'button' && c.text === tr(ACCEPT_KEY)).map((c) => c.attrs['data-testid'] || '');
  assert.deepEqual(accepts, ['docs-next-step']);
});
