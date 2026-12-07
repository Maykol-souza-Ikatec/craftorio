// #327 the Documents editor shows each open decision of a document as a card with its options (Plan & Design ›
// Documents, fronts/plan/views/docs/): the recommended option marked, "Other" with a free text, the focus on the next
// unanswered decision, one "accept all recommendations", and one "Record N decisions" that sends every answer to the
// writer in ONE pass. Acceptance tests written before the code, for the pure seams of
// fronts/plan/views/docs/docs-decisions.js (NEW) and the i18n catalogs.
//
// The contract (the developer implements exactly this):
// Export: like docs-changes.js / docs-sections.js, an IIFE over `typeof window !== 'undefined' ? window : globalThis`;
//   module.exports = { parse, nextOpen, acceptAll, recordState, batch, subject } under Node (requiring its siblings
//   itself) and window.DocsDecisions = { parse, nextOpen, acceptAll, recordState, batch, subject, cardsHtml, ... } in
//   the page (cardsHtml uses the page's globals t and esc, like docs-changes.js's page part).
//
// parse(markdown) → [{ id, question, section, line, options: [{ text, recommended }] }] the OPEN decisions, in order:
//   - a decision is a `**D<n>. <question>**` row (DocModel.isDecisionRow) under a `##` heading "Open questions" (or
//     its translation, e.g. "Decisões em aberto"), outside fenced code;
//   - id: the label ('D1'); question: the bold text after the label, trimmed; section: the section's id
//     (DocsSections.split's id); line: the row's 1-based line in the whole markdown (front matter counted);
//   - options, as written: the `**Recommended:**` / `**Recomendado:**` answer (inline on the row or a `- ` line under
//     it) is the option with recommended: true; each alternative (`- Alternative: X` or the `  - X` items under
//     `- Alternatives:` / `- Alternativas:`) one option with recommended: false;
//   - option text: plain text (no `**`/`*`/backticks), trimmed, a trailing period dropped;
//   - a decision already answered (a `**Chosen:**` / `**Escolhido:**` line) is not open: left out.
// answers: { [decision id]: { option: <index in options> } | { other: '<free text>' } } (no entry: unanswered).
//   An answer is valid with an option index, or an `other` text that is not blank.
// nextOpen(decisions, answers, after?) → the id of the first decision after `after` (in order) without a valid answer,
//   else the first such one from the start, else null.
// acceptAll(decisions, answers) → a NEW answers object where every decision WITHOUT a valid answer that has a
//   recommended option is answered { option: <its index> }; valid answers (an option, a typed Other) are kept; the
//   arguments are not modified.
// recordState(decisions, answers) → { count, disabled, why }: count = the number of valid answers; disabled when one
//   decision has no valid answer; why = the i18n key of the reason ('' when enabled):
//   'docs.decisions_why_other_empty' when an "Other" was chosen without a text, else 'docs.decisions_why_unanswered'.
// batch(decisions, answers) → [{ id, question, choice, other }] one entry per validly answered decision, in order:
//   choice the chosen option's text or the free text, other true for a free text. This is what the ONE writer turn
//   receives (api.requestEdit's 5th argument, the engine's requestEdit opts.decisions).
// subject(decisions, answers) → the request's one-line subject for the ONE commit, "Record the chosen option for
//   D1: yes; D2: …" (it starts with "Record the chosen option for ", so DocsChanges.kindOf gives 'option' and the
//   change enters reviewed, #326).
// cardsHtml({ decisions, answers, focus }) → HTML (page only):
//   - one `data-testid="docs-decision-card"` per decision with data-docs-decision="<id>", its question in it, the card
//     of `focus` with aria-current="true" (no other card has it);
//   - one `data-testid="docs-decision-option"` per option with data-docs-decision="<id>" data-docs-option="<index>";
//     the recommended one carries data-recommended="true" and the text t('docs.decision_recommended'); the chosen one
//     aria-pressed="true";
//   - one `data-testid="docs-decision-other"` per card (data-docs-decision="<id>" data-docs-option="other", the text
//     t('docs.decision_other')) and, when "Other" is the answer, a `data-testid="docs-decision-other-text"` field
//     holding the free text (escaped);
//   - one `data-testid="docs-decisions-accept-all"` button (data-docs-decisions-accept-all) with the text
//     t('docs.decisions_accept_all').
// i18n (packages/shared/i18n/en.json and pt-BR.json, flat keys): docs.decision_recommended ("Recommended" /
//   "Recomendado"), docs.decision_other ("Other" / "Outro"), docs.decisions_accept_all, docs.decisions_record
//   ({count}: "Record N decisions" / "Gravar N decisões", a plural object or a text), docs.decisions_why_unanswered,
//   docs.decisions_why_other_empty.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', 'views', 'docs');
const ROOT = path.join(__dirname, '..', '..', '..');
const I18N = path.join(ROOT, 'packages', 'shared', 'i18n');
const load = () => require(path.join(DIR, 'docs-decisions.js'));
const loadChanges = () => require(path.join(DIR, 'docs-changes.js'));

const DOC = [
  '---', //                                                                   1
  'item: demo', //                                                            2
  'stage: design', //                                                         3
  '---', //                                                                   4
  '', //                                                                      5
  '# Spec: demo', //                                                          6
  '', //                                                                      7
  '## Requirements', //                                                       8
  '', //                                                                      9
  '**R1. List.** The screen lists the items.', //                            10
  '', //                                                                     11
  '## Open questions', //                                                    12
  '', //                                                                     13
  '**D1. Offline?** Should the list work offline? **Recommended:** yes.', // 14
  '', //                                                                     15
  '**D2. Where the export lives**', //                                       16
  '- **Recommended:** a button on the list.', //                             17
  '- Alternatives:', //                                                      18
  '  - A menu entry.', //                                                    19
  '  - A separate screen.', //                                               20
  '', //                                                                     21
  '**D3. Export format**', //                                                22
  '- **Recommended:** CSV.', //                                              23
  '- Alternative: `JSON`.', //                                               24
  '', //                                                                     25
  '**D4. Colour**', //                                                       26
  '- **Chosen:** blue.', //                                                  27
  '', //                                                                     28
].join('\n');

const DOC_PT = [
  '# Spec: demo',
  '',
  '## Decisões em aberto',
  '',
  '**D1. Offline?** A lista deve funcionar offline? **Recomendado:** sim.',
  '',
].join('\n');

const optionText = (o) => String(o?.text ?? '').trim().replace(/\.$/, '');
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
const ALL = { D1: { option: 0 }, D2: { other: 'A toolbar icon' }, D3: { option: 1 } };

// ---- parse --------------------------------------------------------------------------------------------
test('#327 parse: the open decisions under "Open questions", in order, with their question, section and line; an answered one is left out', () => {
  const { parse } = load();
  const list = parse(DOC);
  assert.deepEqual(list.map((d) => d.id), ['D1', 'D2', 'D3']);
  assert.deepEqual(list.map((d) => d.section), ['open-questions', 'open-questions', 'open-questions']);
  assert.deepEqual(list.map((d) => d.line), [14, 16, 22]);
  assert.deepEqual(list.map((d) => String(d.question).trim()), ['Offline?', 'Where the export lives', 'Export format']);
});

test('#327 parse: each decision\'s options as written, the Recommended one marked, alternatives as plain text', () => {
  const { parse } = load();
  const list = parse(DOC);
  assert.deepEqual(list.map((d) => d.options.map((o) => [optionText(o), o.recommended === true])), [
    [['yes', true]],
    [['a button on the list', true], ['A menu entry', false], ['A separate screen', false]],
    [['CSV', true], ['JSON', false]],
  ]);
});

test('#327 parse: a translated document ("Decisões em aberto", **Recomendado:**) gives its decisions too; none without an open-questions section', () => {
  const { parse } = load();
  const pt = parse(DOC_PT);
  assert.deepEqual(pt.map((d) => [d.id, d.section, d.options.map((o) => [optionText(o), o.recommended === true])]), [
    ['D1', 'decisoes-em-aberto', [['sim', true]]],
  ]);
  for (const md of ['', undefined, '# T\n\n## Design\n\nNo decision here.\n']) assert.deepEqual(plain(parse(md)), [], JSON.stringify(md));
});

test('#327 parse: the sections with open decisions are the ones the section list marks', () => {
  const { parse } = load();
  const { split } = require(path.join(DIR, 'docs-sections.js'));
  const ids = split(DOC).map((s) => s.id);
  const marked = new Set(parse(DOC).map((d) => d.section));
  assert.deepEqual(ids.filter((id) => marked.has(id)), ['open-questions']);
});

// ---- the answers --------------------------------------------------------------------------------------
test('#327 nextOpen: after an answer, the focus goes to the next unanswered decision, then back to an earlier one, then nothing', () => {
  const { parse, nextOpen } = load();
  const list = parse(DOC);
  assert.equal(nextOpen(list, {}), 'D1');
  assert.equal(nextOpen(list, { D1: { option: 0 } }, 'D1'), 'D2');
  assert.equal(nextOpen(list, { D1: { option: 0 }, D2: { option: 1 } }, 'D2'), 'D3');
  assert.equal(nextOpen(list, { D3: { option: 0 } }, 'D3'), 'D1', 'it does not go back to an earlier unanswered decision');
  assert.equal(nextOpen(list, { D1: { option: 0 }, D2: { other: '   ' }, D3: { option: 0 } }, 'D3'), 'D2', 'an "Other" without text counts as answered');
  assert.equal(nextOpen(list, ALL, 'D3'), null);
});

test('#327 acceptAll answers every open decision with its recommended option, without modifying the answers given', () => {
  const { parse, acceptAll } = load();
  const list = parse(DOC);
  const given = {};
  const out = acceptAll(list, given);
  assert.deepEqual(plain(given), {});
  assert.deepEqual(list.map((d) => plain(out[d.id])), list.map((d) => ({ option: d.options.findIndex((o) => o.recommended) })));
});

test('#327 acceptAll keeps the answers already given: a typed Other and a chosen option stay', () => {
  const { parse, acceptAll } = load();
  const list = parse(DOC);
  const [a, b] = list;
  const given = { [a.id]: { other: 'my own answer' }, [b.id]: { option: b.options.length - 1 } };
  const out = acceptAll(list, given);
  assert.deepEqual(plain(out[a.id]), { other: 'my own answer' });
  assert.deepEqual(plain(out[b.id]), { option: b.options.length - 1 });
  for (const d of list.slice(2)) assert.deepEqual(plain(out[d.id]), { option: d.options.findIndex((o) => o.recommended) });
});

test('#327 acceptAll: a blank Other is not an answer, so it takes the recommendation', () => {
  const { parse, acceptAll } = load();
  const list = parse(DOC);
  const out = acceptAll(list, { [list[0].id]: { other: '  ' } });
  assert.deepEqual(plain(out[list[0].id]), { option: list[0].options.findIndex((o) => o.recommended) });
});

test('#327 recordState: every decision answered → "Record N decisions" enabled with N the answers', () => {
  const { parse, recordState, acceptAll } = load();
  const list = parse(DOC);
  assert.deepEqual(plain(recordState(list, ALL)), { count: 3, disabled: false, why: '' });
  assert.deepEqual(plain(recordState(list, acceptAll(list, {}))), { count: 3, disabled: false, why: '' });
});

test('#327 recordState: a decision with no answer yet disables the button, with the reason', () => {
  const { parse, recordState } = load();
  const list = parse(DOC);
  assert.deepEqual(plain(recordState(list, {})), { count: 0, disabled: true, why: 'docs.decisions_why_unanswered' });
  assert.deepEqual(plain(recordState(list, { D1: { option: 0 }, D3: { option: 0 } })), { count: 2, disabled: true, why: 'docs.decisions_why_unanswered' });
});

test('#327 recordState: "Other" chosen without a text disables the button, with its own reason', () => {
  const { parse, recordState } = load();
  const list = parse(DOC);
  assert.deepEqual(plain(recordState(list, { D1: { option: 0 }, D2: { other: '  ' }, D3: { option: 0 } })), { count: 2, disabled: true, why: 'docs.decisions_why_other_empty' });
});

// ---- the one pass -------------------------------------------------------------------------------------
test('#327 batch: one entry per answered decision, the chosen option\'s text or the free text, for ONE writer turn', () => {
  const { parse, batch } = load();
  const list = parse(DOC);
  const out = plain(batch(list, ALL)).map((b) => ({ id: b.id, question: String(b.question).trim(), choice: optionText({ text: b.choice }), other: b.other === true }));
  assert.deepEqual(out, [
    { id: 'D1', question: 'Offline?', choice: 'yes', other: false },
    { id: 'D2', question: 'Where the export lives', choice: 'A toolbar icon', other: true },
    { id: 'D3', question: 'Export format', choice: 'JSON', other: false },
  ]);
});

test('#327 subject: one line naming every chosen option; the change it commits is a chosen option and enters reviewed (#326)', () => {
  const { parse, subject } = load();
  const { kindOf, items } = loadChanges();
  const list = parse(DOC);
  const s = subject(list, ALL);
  assert.equal(typeof s, 'string');
  assert.equal(s.includes('\n'), false, s);
  assert.equal(s.startsWith('Record the chosen option for '), true, s);
  assert.deepEqual(['D1', 'yes', 'D2', 'A toolbar icon', 'D3', 'JSON'].filter((w) => !s.includes(w)), [], s);
  assert.equal(kindOf({ subject: s }), 'option');
  const after = DOC.replace('Should the list work offline? **Recommended:** yes.', '**Chosen:** yes.');
  const change = { commit: 'c5eeeeeeee', messageId: 'req-5', subject: s, files: ['docs/work/demo/spec.md'], undone: false };
  const list2 = items({ changes: [change], unreviewed: ['c5eeeeeeee'], reads: { c5eeeeeeee: { before: DOC, after } } });
  assert.deepEqual(Array.from(list2, (i) => [i.kind, i.reviewed]), [['option', true]]);
});

test('#327 lintDoc: a recorded decision (its **Chosen:** / **Escolhido:** answer, no **Recommended:** line left) is no "recommended" problem', () => {
  const { lintDoc } = require('@craftorio/shared/doc-model');
  const recorded = (rows) => ['---', 'item: demo', 'stage: design', 'translation: spec.pt-BR.md', '---', '', '# Spec: demo', '', '## Open questions', '', ...rows, ''].join('\n');
  const flagged = (md) => lintDoc({ kind: 'spec', markdown: md }).problems.filter((p) => p.rule === 'recommended').map((p) => p.line);
  assert.deepEqual(flagged(recorded(['**D1. Offline?** **Chosen:** yes.'])), [], 'inline **Chosen:**');
  assert.deepEqual(flagged(recorded(['**D1. Offline?**', '- **Escolhido:** sim.'])), [], 'a "- **Escolhido:**" line under the row');
  assert.deepEqual(flagged(recorded(['**D1. Offline?** Should the list work offline?'])), [11], 'an open decision with no recommendation is still flagged');
});

test('#327 the reader marks only the open decisions\' blocks (.dec), not an answered one', () => {
  const sandbox = { console, esc: escHtml, t: (k) => k };
  sandbox.window = sandbox;
  for (const f of [path.join(ROOT, 'packages', 'shared', 'doc-model.js'), path.join(DIR, 'docs-page.js')]) {
    vm.runInNewContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) });
  }
  const html = String(sandbox.DocsPage.html(DOC, { doc: 'spec' }));
  const marked = [...html.matchAll(/<[a-zA-Z][^>]*class="([^"]*)"[^>]*data-src="(\d+)-\d+"|<[a-zA-Z][^>]*data-src="(\d+)-\d+"[^>]*class="([^"]*)"/g)]
    .map((m) => ({ cls: m[1] ?? m[4], start: Number(m[2] ?? m[3]) }))
    .filter((b) => b.cls.split(/\s+/).includes('dec'))
    .map((b) => b.start);
  assert.deepEqual(marked, [14, 16, 22], html.slice(html.indexOf('Open questions'), html.indexOf('Open questions') + 1500));
});

// ---- the cards (the page part) --------------------------------------------------------------------------
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function page() {
  const I18n = require('@craftorio/shared/i18n');
  const sandbox = { t: (k, p) => I18n.t(k, p, 'en'), esc: escHtml, console };
  sandbox.window = sandbox;
  const files = [path.join(ROOT, 'packages', 'shared', 'doc-model.js'), path.join(DIR, 'docs-sections.js'), path.join(DIR, 'docs-diff.js'), path.join(DIR, 'docs-changes.js'), path.join(DIR, 'docs-decisions.js')];
  for (const f of files) {
    try { vm.runInNewContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) }); } catch (e) {
      if (f.endsWith('docs-decisions.js')) throw e; // a sibling that needs more of the page is not this test's
    }
  }
  return sandbox.DocsDecisions || {};
}
// each element's opening tag carrying `mark`
const tags = (html, mark) => [...String(html).matchAll(/<[a-zA-Z][^>]*>/g)].map((m) => m[0]).filter((t) => t.includes(mark));
const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag) || [])[1];
const textOf = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('#327 in the page the module is window.DocsDecisions with the pure functions and cardsHtml', () => {
  const api = page();
  assert.deepEqual(['parse', 'nextOpen', 'acceptAll', 'recordState', 'batch', 'subject', 'cardsHtml'].map((k) => typeof api[k]), Array(7).fill('function'));
});

test('#327 cardsHtml: one card per open decision with its question, the focused one current', () => {
  const api = page();
  const decisions = api.parse(DOC);
  const html = String(api.cardsHtml({ decisions, answers: {}, focus: 'D2' }));
  const cards = tags(html, 'data-testid="docs-decision-card"');
  assert.deepEqual(cards.map((t) => attr(t, 'data-docs-decision')), ['D1', 'D2', 'D3']);
  assert.deepEqual(cards.filter((t) => attr(t, 'aria-current') === 'true').map((t) => attr(t, 'data-docs-decision')), ['D2']);
  assert.deepEqual(['Offline?', 'Where the export lives', 'Export format'].filter((q) => !textOf(html).includes(q)), []);
});

test('#327 cardsHtml: each option a control, the recommended one marked "Recommended", "Other" on every card', () => {
  const api = page();
  const decisions = api.parse(DOC);
  const html = String(api.cardsHtml({ decisions, answers: {}, focus: 'D1' }));
  const options = tags(html, 'data-testid="docs-decision-option"');
  assert.deepEqual(options.map((t) => `${attr(t, 'data-docs-decision')}:${attr(t, 'data-docs-option')}`), ['D1:0', 'D2:0', 'D2:1', 'D2:2', 'D3:0', 'D3:1']);
  assert.deepEqual(options.filter((t) => attr(t, 'data-recommended') === 'true').map((t) => `${attr(t, 'data-docs-decision')}:${attr(t, 'data-docs-option')}`), ['D1:0', 'D2:0', 'D3:0']);
  assert.equal(textOf(html).includes('Recommended'), true, 'no "Recommended" label (docs.decision_recommended)');
  const others = tags(html, 'data-testid="docs-decision-other"');
  assert.deepEqual(others.map((t) => [attr(t, 'data-docs-decision'), attr(t, 'data-docs-option')]), [['D1', 'other'], ['D2', 'other'], ['D3', 'other']]);
  assert.equal(/\bOther\b/.test(textOf(html)), true, 'no "Other" label (docs.decision_other)');
  const all = tags(html, 'data-testid="docs-decisions-accept-all"');
  assert.equal(all.length, 1, 'no single accept-all control');
  assert.equal(/recommend/i.test(textOf(html.slice(html.indexOf('data-testid="docs-decisions-accept-all"')))), true, 'the accept-all control does not say it takes the recommendations');
});

test('#327 cardsHtml: the chosen option is pressed; "Other" chosen shows its free-text field with the text, escaped', () => {
  const api = page();
  const decisions = api.parse(DOC);
  const html = String(api.cardsHtml({ decisions, answers: { D1: { option: 0 }, D2: { other: 'A <b>toolbar</b> icon' } }, focus: 'D3' }));
  const pressed = tags(html, 'data-testid="docs-decision-option"').filter((t) => attr(t, 'aria-pressed') === 'true').map((t) => `${attr(t, 'data-docs-decision')}:${attr(t, 'data-docs-option')}`);
  assert.deepEqual(pressed, ['D1:0']);
  const fields = tags(html, 'data-testid="docs-decision-other-text"');
  assert.equal(fields.length >= 1, true, 'no free-text field for the "Other" answer');
  assert.equal(html.includes('<b>toolbar</b>'), false, 'the free text is not escaped');
  assert.equal(html.includes('A &lt;b&gt;toolbar&lt;/b&gt; icon'), true, 'the free text is not in its field');
});

// ---- i18n ---------------------------------------------------------------------------------------------
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(I18N, `${lang}.json`), 'utf8'));
const KEYS = ['docs.decision_recommended', 'docs.decision_other', 'docs.decisions_accept_all', 'docs.decisions_record', 'docs.decisions_why_unanswered', 'docs.decisions_why_other_empty'];
const textFor = (value, count) => (value && typeof value === 'object' ? String(value.other ?? Object.values(value)[0] ?? '') : String(value ?? '')).replace('{count}', String(count));

test('#327 i18n: every language catalog has the decision cards\' texts', () => {
  const langs = fs.readdirSync(I18N).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
  assert.deepEqual(['en', 'pt-BR'].filter((l) => !langs.includes(l)), []);
  for (const lang of langs) {
    const cat = catalog(lang);
    assert.deepEqual(KEYS.filter((k) => !textFor(cat[k], 2).trim()), [], `missing in ${lang}.json`);
  }
});

test('#327 i18n: "Recommended" / "Recomendado", "Other" / "Outro", "Record N decisions" / "Gravar N decisões"', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  assert.deepEqual([textFor(en['docs.decision_recommended']), textFor(pt['docs.decision_recommended'])], ['Recommended', 'Recomendado']);
  assert.deepEqual([textFor(en['docs.decision_other']), textFor(pt['docs.decision_other'])], ['Other', 'Outro']);
  assert.match(textFor(en['docs.decisions_record'], 3), /^Record 3 decisions$/);
  assert.match(textFor(pt['docs.decisions_record'], 3), /^Gravar 3 decisões$/);
  assert.match(textFor(en['docs.decisions_accept_all']), /recommend/i);
  assert.match(textFor(pt['docs.decisions_accept_all']), /recomend/i);
});
