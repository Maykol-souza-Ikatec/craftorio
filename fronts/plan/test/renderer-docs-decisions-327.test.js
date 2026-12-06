// #327 the Documents editor's open decisions as option cards, recorded in ONE writer pass (Plan & Design › Documents,
// fronts/plan/views/docs/docs.js with docs-decisions.js), on the sections layout of #325 and the change review of
// #326. Acceptance tests written before the code: the real page in the renderer harness
// (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api.
//
// The contract (the developer renders exactly these; the markup of the cards is DocsDecisions.cardsHtml's, see
// docs-decisions-327.test.js):
// - with a write-doc run waiting at its edit gate and the section holding the open decisions chosen, the editor
//   (#docs-section-pane) draws one `docs-decision-card` per open decision (data-docs-decision="<D id>"), the first
//   unanswered one aria-current="true"; each option a `docs-decision-option` (data-docs-decision, data-docs-option =
//   its index), the recommended one data-recommended="true" with "Recommended" / "Recomendado"; a
//   `docs-decision-other` ("Other" / "Outro") on each card; one `docs-decisions-accept-all` control;
// - a click on an option (wired by its data-* attributes, inside #docs-section-pane / #docs-editor) answers it and the
//   focus (aria-current) moves to the next unanswered decision;
// - the next-step bar's `docs-next-step` (the primary button) reads "Record N decisions" / "Gravar N decisões" while
//   the document has open decisions at the edit gate; disabled with a non-empty title and a
//   `docs-next-step-status` reason while a decision has no answer (or an "Other" without text);
// - its click sends every answer in ONE writer turn (one api.requestEdit(runId, gateId, text, images, decisions) call
//   holding every decision and its choice) and ONE api.applyDocRequest whose request text (5th argument) starts with
//   "Record the chosen option for " (the change enters reviewed, #326: it counts in no remaining).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ITEM = 'write-doc';
const SPEC_MD = [
  '# Write doc', //                                                                  1
  '', //                                                                             2
  '## Requirements', //                                                              3
  '', //                                                                             4
  '**R1. Documents screen.** The list of the work items and their documents.', //    5
  '', //                                                                             6
  '## Open questions', //                                                            7
  '', //                                                                             8
  '**D1. Offline list?** Should the list work offline? **Recommended:** yes.', //    9
  '', //                                                                            10
  '**D2. Where the export lives**', //                                              11
  '- **Recommended:** a button on the list.', //                                    12
  '- Alternatives:', //                                                             13
  '  - A menu entry.', //                                                           14
  '  - A separate screen.', //                                                      15
  '', //                                                                            16
].join('\n');
const SPEC_PT = [
  '# Escrever doc', '', '## Requisitos', '',
  '**R1. Tela de documentos.** A lista dos itens de trabalho e seus documentos.', '',
  '## Decisões em aberto', '',
  '**D1. Lista offline?** A lista deve funcionar offline? **Recomendado:** sim.', '',
  '**D2. Onde fica a exportação**', '- **Recomendado:** um botão na lista.', '- Alternativas:', '  - Um item de menu.', '  - Uma tela separada.', '',
].join('\n');
const RECORDED = SPEC_MD.replace('Should the list work offline? **Recommended:** yes.', '**Chosen:** yes.');
const EDIT_GATE = { type: 'approval.requested', approval_id: 'a3', step_id: 'edit', edit: { agent: 'writer' } };
const WRITER_TURN = { output: { source_text: '**D1. Offline list?** **Chosen:** yes.\n\n**D2. Where the export lives**\n- **Chosen:** a button on the list.', translation_text: '**D1. Lista offline?** **Escolhido:** sim.\n\n**D2. Onde fica a exportação**\n- **Escolhido:** um botão na lista.', reply: 'Recorded.' } };

// run: false → a draft no write-doc run is writing (no gate followed); api: overrides of the fake window.api
async function withDecisions({ lang = 'en', run = true, api = {} } = {}) {
  const state = { changes: [] };
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listDocItems: async () => [{ item: ITEM, stage: 'design', ...(run ? { runId: 'r1', runDoc: 'spec' } : {}), docs: [
        { doc: 'intent', file: `docs/work/${ITEM}/intent.md`, status: 'accepted', translation: 'intent.pt-BR.md' },
        { doc: 'spec', file: `docs/work/${ITEM}/spec.md`, status: 'draft', translation: 'spec.pt-BR.md' },
      ] }],
      listActiveRuns: async () => (run ? [{ runId: 'r1', gates: [{ approval_id: 'a3', step_id: 'edit', edit: { agent: 'writer' } }] }] : []),
      readDoc: async () => ({ item: ITEM, doc: 'spec', status: 'draft', source: { file: `docs/work/${ITEM}/spec.md`, markdown: SPEC_MD }, translation: { file: `docs/work/${ITEM}/spec.pt-BR.md`, markdown: SPEC_PT } }),
      listDocChanges: async () => ({ changes: state.changes, unreviewed: state.changes.map((c) => c.commit), base: 'abc123' }),
      readDocAt: async (project, item, doc, commit) => ({ item, doc, commit, file: `docs/work/${ITEM}/spec.md`, before: SPEC_MD, after: RECORDED }),
      requestEdit: async () => WRITER_TURN,
      applyDocRequest: async (projectId, item, doc, messageId, request) => {
        state.changes = [...state.changes, { commit: 'c9dec00327', messageId, subject: String(request || ''), files: [`docs/work/${ITEM}/spec.md`], undone: false }];
        return { commit: 'c9dec00327', problems: [] };
      },
      markDocReviewed: async (runId, commit) => [commit],
      resolveApproval: async () => ({}),
      ...api,
    },
  });
  await app.boot();
  if (lang !== 'en') app.sandbox.I18n.setLanguage(lang);
  app.run("showView('docs')");
  await app.settle(10);
  await app.click('#docs-list', { dataset: { item: ITEM, docsOpen: 'spec', ...(run ? { run: 'r1' } : {}) } });
  await app.settle(10);
  if (run) {
    await app.run(`DocsActions.follow('r1', ${JSON.stringify([EDIT_GATE])})`);
    await app.settle(10);
  }
  await chooseSection(app, lang === 'en' ? 'open-questions' : 'decisoes-em-aberto');
  return app;
}

// ---- reading the page (as renderer-docs-changes-326.test.js) ------------------------------------------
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
const cards = (app) => byTestid(app, 'docs-decision-card').map((html) => ({ id: attrsOf(html)['data-docs-decision'], current: attrsOf(html)['aria-current'] === 'true', text: text(html) }));
const current = (app) => cards(app).filter((c) => c.current).map((c) => c.id);
const nextStep = (app) => {
  const live = app.el('#docs-next-step');
  const drawn = fragment(fragment(editorHtml(app), 'data-testid="docs-next-step-bar"'), 'data-testid="docs-next-step"');
  const a = attrsOf(drawn);
  return {
    text: String(live.textContent || '').trim() || text(drawn),
    disabled: live.disabled === true || 'disabled' in a,
    title: String(live.title || live.getAttribute?.('title') || a.title || '').trim(),
    primary: String(live.className || a.class || '').split(/\s+/).includes('primary'),
    html: drawn,
  };
};
const liveText = (app, id) => String(app.el(`#${id}`).textContent || '').trim() || text(fragment(editorHtml(app), `data-testid="${id}"`));
const remaining = (app) => {
  const bar = fragment(editorHtml(app), 'data-testid="docs-next-step-bar"');
  return text(fragment(bar, 'data-testid="docs-changes-remaining"')) || String(app.el('#docs-changes-remaining').textContent || '').trim();
};
const count = (s) => (s === '' ? 0 : Number((/\d+/.exec(s) || ['NaN'])[0]));

// ---- driving the page -----------------------------------------------------------------------------------
let clicks = 0;
// a click on the drawn element `html`: a fresh element carrying every data-* attribute it has
async function pressHtml(app, html, within) {
  assert.notEqual(html, '', 'nothing drawn to click');
  const attrs = Object.fromEntries(Object.entries(attrsOf(html)).filter(([k]) => k.startsWith('data-')));
  const dataset = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
  clicks += 1;
  await app.click(`#t-press-${clicks}`, { dataset, attrs, within });
  await app.settle(10);
}
const PANE = ['#docs-section-pane', '#docs-editor'];
const option = (app, id, index) => byTestid(app, 'docs-decision-option').find((h) => attrsOf(h)['data-docs-decision'] === id && attrsOf(h)['data-docs-option'] === String(index)) || '';
async function chooseSection(app, id) {
  clicks += 1;
  await app.click(`#t-section-${clicks}`, { dataset: { docsSection: id, testid: 'docs-section-item' }, attrs: { 'data-docs-section': id, 'data-testid': 'docs-section-item' }, within: ['#docs-section-list', '#docs-editor'] });
  await app.settle(10);
}
const acceptAll = (app) => pressHtml(app, byTestid(app, 'docs-decisions-accept-all')[0] || '', PANE);
const record = (app) => pressHtml(app, nextStep(app).html, ['#docs-next-step-bar', '#docs-editor']);

// ---- the cards ------------------------------------------------------------------------------------------
test('#327 each open decision is a card with its options, the recommended one marked, "Other" on each; the first is current', async () => {
  const app = await withDecisions();
  assert.deepEqual(cards(app).map((c) => c.id), ['D1', 'D2']);
  assert.deepEqual(current(app), ['D1']);
  const options = byTestid(app, 'docs-decision-option').map(attrsOf);
  assert.deepEqual(options.map((a) => `${a['data-docs-decision']}:${a['data-docs-option']}`), ['D1:0', 'D2:0', 'D2:1', 'D2:2']);
  assert.deepEqual(options.filter((a) => a['data-recommended'] === 'true').map((a) => a['data-docs-decision']), ['D1', 'D2']);
  assert.equal(text(option(app, 'D2', 0)).includes('Recommended'), true, text(option(app, 'D2', 0)));
  assert.deepEqual(byTestid(app, 'docs-decision-other').map((h) => [attrsOf(h)['data-docs-decision'], text(h)]), [['D1', 'Other'], ['D2', 'Other']]);
  assert.equal(byTestid(app, 'docs-decisions-accept-all').length, 1);
});

test('#327 in pt-BR: "Recomendado", "Outro", "Gravar N decisões"', async () => {
  const app = await withDecisions({ lang: 'pt-BR' });
  assert.equal(text(option(app, 'D1', 0)).includes('Recomendado'), true, text(option(app, 'D1', 0)));
  assert.deepEqual(byTestid(app, 'docs-decision-other').map((h) => text(h)), ['Outro', 'Outro']);
  await acceptAll(app);
  assert.equal(nextStep(app).text, 'Gravar 2 decisões');
});

test('#327 answering a decision moves the focus to the next unanswered one', async () => {
  const app = await withDecisions();
  await pressHtml(app, option(app, 'D1', 0), PANE);
  assert.equal(attrsOf(option(app, 'D1', 0))['aria-pressed'], 'true', 'the chosen option is not pressed');
  assert.deepEqual(current(app), ['D2']);
});

// ---- the next step ----------------------------------------------------------------------------------------
test('#327 with a decision still unanswered, "Record N decisions" is off and says why', async () => {
  const app = await withDecisions();
  const step = nextStep(app);
  assert.match(step.text, /^Record \d+ decisions?$/, `next step "${step.text}"`);
  assert.equal(step.disabled, true, 'the record button is on without every answer');
  assert.notEqual(step.title, '', 'the disabled button has no title');
  assert.notEqual(liveText(app, 'docs-next-step-status'), '', 'no visible reason');
  await pressHtml(app, option(app, 'D1', 0), PANE);
  assert.equal(nextStep(app).disabled, true, 'on with D2 still unanswered');
});

test('#327 accept all recommendations answers every decision: "Record 2 decisions" is the primary next step, on', async () => {
  const app = await withDecisions();
  await acceptAll(app);
  assert.deepEqual(byTestid(app, 'docs-decision-option').map(attrsOf).filter((a) => a['aria-pressed'] === 'true').map((a) => `${a['data-docs-decision']}:${a['data-docs-option']}`), ['D1:0', 'D2:0']);
  const step = nextStep(app);
  assert.deepEqual([step.text, step.disabled, step.primary], ['Record 2 decisions', false, true]);
});

test('#327 Record sends every answer in ONE writer turn and ONE commit, a chosen option that enters reviewed', async () => {
  const app = await withDecisions();
  await pressHtml(app, option(app, 'D1', 0), PANE);
  await pressHtml(app, option(app, 'D2', 1), PANE);
  await record(app);
  const turns = app.callsTo('requestEdit');
  assert.equal(turns.length, 1, `writer turns: ${turns.length}`);
  assert.deepEqual([turns[0][0], turns[0][1]], ['r1', 'a3']);
  const sent = JSON.stringify(Array.from(turns[0]));
  assert.deepEqual(['D1', 'yes', 'D2', 'A menu entry'].filter((w) => !sent.includes(w)), [], sent);
  const commits = app.callsTo('applyDocRequest');
  assert.equal(commits.length, 1, `commits: ${commits.length}`);
  assert.equal(String(commits[0][4]).startsWith('Record the chosen option for '), true, String(commits[0][4]));
  // the translation's lines replaced: from D1 to the end of "Decisões em aberto" (lines 9-15 of SPEC_PT, its
  // trailing blank line 16 allowed), not only D1's block
  const tr = commits[0][6];
  assert.deepEqual([tr?.lines?.start, tr?.lines?.end >= 15 && tr?.lines?.end <= 16], [9, true], JSON.stringify(tr?.lines ?? null));
  assert.equal(String(tr?.text ?? ''), WRITER_TURN.output.translation_text);
  assert.equal(count(remaining(app)), 0, `remaining "${remaining(app)}"`);
});

test('#327 a document no run is writing: "Record" whose writer fails to start is usable again, not "The writer is working"', async () => {
  const app = await withDecisions({ run: false, api: { startRun: async () => { throw new Error('the run could not start'); } } });
  await acceptAll(app);
  assert.deepEqual([nextStep(app).text, nextStep(app).disabled], ['Record 2 decisions', false]);
  await record(app);
  await app.settle(10);
  assert.equal(app.callsTo('startRun').length, 1, 'Record did not start the writer');
  assert.equal(app.callsTo('requestEdit').length, 0);
  const step = nextStep(app);
  assert.deepEqual([step.text, step.disabled], ['Record 2 decisions', false], `next step "${step.text}" disabled=${step.disabled} title="${step.title}"`);
  assert.equal(liveText(app, 'docs-next-step-status').includes('The writer is working'), false, liveText(app, 'docs-next-step-status'));
  assert.equal(step.title.includes('The writer is working'), false, step.title);
});

test('#327 a document no run is writing: a writer run that ends before its edit gate leaves "Record" usable again', async () => {
  const app = await withDecisions({ run: false, api: { startRun: async () => ({ runId: 'r9' }) } });
  await acceptAll(app);
  await record(app);
  assert.equal(app.callsTo('startRun').length, 1, 'Record did not start the writer');
  await app.run(`DocsActions.follow('r9', ${JSON.stringify([{ type: 'run.failed', run_id: 'r9' }])})`);
  await app.settle(20);
  assert.equal(app.callsTo('requestEdit').length, 0, 'answers sent with no edit gate');
  const step = nextStep(app);
  assert.deepEqual([step.text, step.disabled], ['Record 2 decisions', false], `next step "${step.text}" disabled=${step.disabled} title="${step.title}"`);
  assert.equal(liveText(app, 'docs-next-step-status').includes('The writer is working'), false, liveText(app, 'docs-next-step-status'));
});

test('#327 read in PT, the cards show the translation\'s questions and options; Record still sends the source\'s texts', async () => {
  const app = await withDecisions();
  clicks += 1;
  await app.click(`#t-lang-${clicks}`, { dataset: { docsLang: 'pt', testid: 'doc-lang-pt' }, attrs: { 'data-docs-lang': 'pt', 'data-testid': 'doc-lang-pt' }, within: ['#docs-toolbar-box', '#docs-editor'] });
  await app.settle(10);
  const shown = cards(app).map((c) => c.text).join(' ');
  assert.deepEqual(['Onde fica a exportação', 'um botão na lista', 'Um item de menu', 'Uma tela separada'].filter((w) => !shown.includes(w)), [], shown);
  assert.equal(shown.includes('A menu entry'), false, shown);
  await pressHtml(app, option(app, 'D1', 0), PANE);
  await pressHtml(app, option(app, 'D2', 1), PANE);
  await record(app);
  const turns = app.callsTo('requestEdit');
  assert.equal(turns.length, 1, `writer turns: ${turns.length}`);
  const decisions = JSON.stringify(turns[0][4] ?? null);
  assert.deepEqual(['yes', 'A menu entry'].filter((w) => !decisions.includes(w)), [], decisions);
});
