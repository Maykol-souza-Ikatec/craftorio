// #326 the Documents editor reviews the writer's changes one at a time, before and after as text (Plan & Design ›
// Documents, fronts/plan/views/docs/). Acceptance tests written before the code, for the pure seams:
// fronts/plan/views/docs/docs-changes.js (NEW) and docs-diff.js's textDiff.
//
// The contract (the developer implements exactly this):
// Export: like docs-diff.js / docs-sections.js, an IIFE over `typeof window !== 'undefined' ? window : globalThis`;
//   docs-changes.js sets module.exports = { items, pending, kindOf } under Node (requiring its siblings
//   docs-sections.js / docs-diff.js and packages/shared/doc-model.js itself) and window.DocsChanges = { items,
//   pending, kindOf, ... } in the page; docs-diff.js adds textDiff to both its module.exports and window.DocsDiff.
//
// kindOf(change) → 'note' | 'option' | 'request', read from the change's subject (the request's text, the commit's
//   first line as listChanges gives it):
//   - 'note': a review note applied ("Apply the review note on #<anchor>: <text>", docs.js's noteRequest);
//   - 'option': a change that only records the option the person chose (#327's decision cards commit it with the
//     subject "Record the chosen option for <D-label>: <option>");
//   - 'request': anything else (a request the person typed).
//
// items({ changes, unreviewed, reads }) → [{ commit, kind, section, sectionTitle, reviewed, ... }]
//   - changes: listChanges' [{ commit, messageId, subject, files, undone }] oldest first; unreviewed: [commit];
//     reads: { [commit]: { before, after } } the source markdown before the change and at it (docs:read-at);
//   - one item per change and per `##` section it touched (DocsSections.split of `after`; a section whose text
//     differs between before and after), oldest change first, its sections in document order;
//   - section: the section's id (DocsSections.split's id); sectionTitle: its title;
//   - an undone change gives no item;
//   - reviewed: true when the commit is not in unreviewed, or when kindOf is 'option' (it enters reviewed);
//   - the arguments are not modified.
// pending(items) → { [section id]: n } the number of items not reviewed per section; a section with none is left
//   out (or 0).
//
// textDiff(beforeMd, afterMd) → { before: [{ text, changed }], after: [{ text, changed }] }
//   - the two markdown passages as rendered text: no markdown markers (`**`, `*`, `_` emphasis, leading `#`,
//     inline code backticks, links' `[text](url)` kept as the text);
//   - joined, before's texts give the before text and after's the after text; `changed` (boolean) only on the
//     words removed (before) or added (after), never on an unchanged word.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', '..', 'views', 'docs');
const load = () => require(path.join(DIR, 'docs-changes.js'));
const loadDiff = () => require(path.join(DIR, 'docs-diff.js'));

const BASE = [
  '# Spec: demo', //                                                   1
  '', //                                                               2
  '## Requirements', //                                                3
  '', //                                                               4
  '**R1. List.** The screen lists the items.', //                      5
  '', //                                                               6
  '**R2. Edit.** The person edits a section.', //                      7
  '', //                                                               8
  '## Design', //                                                      9
  '', //                                                              10
  'The editor draws one section at a time.', //                       11
  '', //                                                              12
  '## Open questions', //                                             13
  '', //                                                              14
  '**D1. Offline?** Should the list work offline? **Recommended:** yes.', // 15
  '', //                                                              16
].join('\n');
const S1 = BASE.replace('lists the items.', 'lists the open items.');
const S2 = S1.replace('The person edits a section.', 'The writer edits a section.');
const S3 = S2.replace('Should the list work offline? **Recommended:** yes.', 'The list works offline. **Chosen:** yes.');
const S4 = S3.replace('one section at a time.', 'one section at a time, with its title.');

const CHANGES = [
  { commit: 'c1aaaaaaaa', messageId: 'req-1', subject: 'Apply the review note on #r1: Say which items.', files: ['docs/work/demo/spec.md'], undone: false },
  { commit: 'c2bbbbbbbb', messageId: 'req-2', subject: 'Say who edits', files: ['docs/work/demo/spec.md'], undone: false },
  { commit: 'c3cccccccc', messageId: 'req-3', subject: 'Record the chosen option for D1: yes', files: ['docs/work/demo/spec.md'], undone: false },
  { commit: 'c4dddddddd', messageId: 'req-4', subject: 'Name the title', files: ['docs/work/demo/spec.md'], undone: false },
];
const READS = {
  c1aaaaaaaa: { before: BASE, after: S1 },
  c2bbbbbbbb: { before: S1, after: S2 },
  c3cccccccc: { before: S2, after: S3 },
  c4dddddddd: { before: S3, after: S4 },
};
const ALL = CHANGES.map((c) => c.commit);
const shape = (list) => Array.from(list, (i) => ({ commit: i.commit, section: i.section, sectionTitle: i.sectionTitle }));
const count = (map, id) => Number((map || {})[id] || 0);

// ---- docs-changes.js -------------------------------------------------------------------------------
test('#326 kindOf names a change after its request: a review note, a chosen option, a typed request', () => {
  const { kindOf } = load();
  assert.deepEqual(CHANGES.map((c) => kindOf(c)), ['note', 'request', 'option', 'request']);
});

test('#326 items: one item per change and per ## section it touched, oldest first, with the section id and title', () => {
  const { items } = load();
  assert.deepEqual(shape(items({ changes: CHANGES, unreviewed: ALL, reads: READS })), [
    { commit: 'c1aaaaaaaa', section: 'requirements', sectionTitle: 'Requirements' },
    { commit: 'c2bbbbbbbb', section: 'requirements', sectionTitle: 'Requirements' },
    { commit: 'c3cccccccc', section: 'open-questions', sectionTitle: 'Open questions' },
    { commit: 'c4dddddddd', section: 'design', sectionTitle: 'Design' },
  ]);
});

test('#326 items: a change touching two sections gives one item for each, in document order', () => {
  const { items } = load();
  const after = BASE.replace('lists the items.', 'lists the open items.').replace('one section at a time.', 'one section at a time, with its title.');
  const changes = [{ commit: 'c9eeeeeeee', messageId: 'req-9', subject: 'Two places', files: [], undone: false }];
  const list = items({ changes, unreviewed: ['c9eeeeeeee'], reads: { c9eeeeeeee: { before: BASE, after } } });
  assert.deepEqual(shape(list).map((i) => i.section), ['requirements', 'design']);
  assert.deepEqual(Array.from(list, (i) => i.kind), ['request', 'request']);
});

test('#326 items: an undone change gives no item', () => {
  const { items } = load();
  const changes = CHANGES.map((c) => (c.commit === 'c2bbbbbbbb' ? { ...c, undone: true } : c));
  assert.deepEqual(shape(items({ changes, unreviewed: ALL, reads: READS })).map((i) => i.commit), ['c1aaaaaaaa', 'c3cccccccc', 'c4dddddddd']);
});

test('#326 items: a change still in the unreviewed queue is to review, a marked one is reviewed, a chosen option enters reviewed', () => {
  const { items } = load();
  const list = items({ changes: CHANGES, unreviewed: ['c1aaaaaaaa', 'c3cccccccc', 'c4dddddddd'], reads: READS });
  assert.deepEqual(Array.from(list, (i) => [i.commit, i.kind, i.reviewed]), [
    ['c1aaaaaaaa', 'note', false],
    ['c2bbbbbbbb', 'request', true],
    ['c3cccccccc', 'option', true],
    ['c4dddddddd', 'request', false],
  ]);
});

test('#326 pending: how many changes each section still has to review (a chosen option not counted)', () => {
  const { items, pending } = load();
  const all = pending(items({ changes: CHANGES, unreviewed: ALL, reads: READS }));
  assert.deepEqual(['requirements', 'design', 'open-questions'].map((id) => count(all, id)), [2, 1, 0]);
  const some = pending(items({ changes: CHANGES, unreviewed: ['c2bbbbbbbb'], reads: READS }));
  assert.deepEqual(['requirements', 'design', 'open-questions'].map((id) => count(some, id)), [1, 0, 0]);
  assert.deepEqual(Object.values(pending([])).filter(Boolean), []);
});

test('#326 items does not modify the changes, the queue or the reads it is given', () => {
  const { items } = load();
  const args = { changes: CHANGES, unreviewed: [...ALL], reads: READS };
  const before = JSON.stringify(args);
  items(args);
  assert.equal(JSON.stringify(args), before);
});

test('#326 in the page the module is window.DocsChanges with items, pending and kindOf', () => {
  const sandbox = {};
  sandbox.window = sandbox;
  const files = [path.join(__dirname, '..', '..', '..', '..', 'packages', 'shared', 'doc-model.js'), path.join(DIR, 'docs-sections.js'), path.join(DIR, 'docs-diff.js'), path.join(DIR, 'docs-changes.js')];
  for (const f of files) {
    try { vm.runInNewContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: path.basename(f) }); } catch (e) {
      if (f.endsWith('docs-changes.js')) throw e; // a sibling that needs more of the page is not this test's
    }
  }
  const api = sandbox.DocsChanges || {};
  assert.deepEqual([typeof api.items, typeof api.pending, typeof api.kindOf], ['function', 'function', 'function']);
  assert.equal(typeof (sandbox.DocsDiff || {}).textDiff, 'function');
});

// ---- docs-diff.js textDiff ---------------------------------------------------------------------------
const joined = (parts) => Array.from(parts || [], (p) => p.text).join('');
const marked = (parts) => Array.from(parts || [], (p) => p).filter((p) => p.changed).map((p) => p.text.trim()).filter(Boolean);

test('#326 textDiff gives before and after as rendered text, no markdown markers', () => {
  const { textDiff } = loadDiff();
  assert.equal(typeof textDiff, 'function', 'docs-diff.js exports no textDiff');
  const d = textDiff('**R1. List.** The screen lists the items.', '**R1. List.** The screen lists the open items.');
  assert.equal(joined(d.before), 'R1. List. The screen lists the items.');
  assert.equal(joined(d.after), 'R1. List. The screen lists the open items.');
  const md = textDiff('## Design\n\nThe *editor* draws `one` section, see [the mock](mock-3.png).', '## Design\n\nThe _editor_ draws `two` sections, see [the mock](mock-3.png).');
  for (const side of [joined(md.before), joined(md.after)]) {
    assert.equal(/\*|`|^#|\n#|\]\(|_editor_/.test(side), false, `markdown left in "${side}"`);
    assert.equal(side.includes('Design') && side.includes('editor') && side.includes('the mock'), true, side);
  }
});

test('#326 textDiff marks only the words that changed: the added ones after, the removed ones before', () => {
  const { textDiff } = loadDiff();
  const added = textDiff('**R1. List.** The screen lists the items.', '**R1. List.** The screen lists the open items.');
  assert.deepEqual([marked(added.before), marked(added.after)], [[], ['open']]);
  const swapped = textDiff('**R2. Edit.** The person edits a section.', '**R2. Edit.** The person rewrites a section.');
  assert.deepEqual([marked(swapped.before), marked(swapped.after)], [['edits'], ['rewrites']]);
  const same = textDiff('Nothing moves here.', 'Nothing moves here.');
  assert.deepEqual([marked(same.before), marked(same.after)], [[], []]);
});

test('#326 textDiff does not mark a word whose markdown only changed (bold to plain is the same text)', () => {
  const { textDiff } = loadDiff();
  const d = textDiff('The **screen** lists the items.', 'The screen lists the items.');
  assert.deepEqual([marked(d.before), marked(d.after)], [[], []]);
});

test('#326 textDiff on a fenced code block: the code as text, no fence, only the changed token marked', () => {
  const { textDiff } = loadDiff();
  const d = textDiff('Run it:\n\n```bash\nnpm run build\n```', 'Run it:\n\n```bash\nnpm run package\n```');
  for (const side of [joined(d.before), joined(d.after)]) {
    assert.equal(side.includes('```'), false, `fence left in "${side}"`);
    assert.equal(side.includes('npm run'), true, `the code is gone: "${side}"`);
  }
  assert.deepEqual([marked(d.before), marked(d.after)], [['build'], ['package']]);
});

test('#326 textDiff on a table: the cells as text, no pipes or separator row, only the changed cell word marked', () => {
  const { textDiff } = loadDiff();
  const table = (v) => `| Screen | State |\n| --- | --- |\n| Documents | ${v} |\n| Runs | done |`;
  const d = textDiff(table('draft'), table('accepted'));
  for (const side of [joined(d.before), joined(d.after)]) {
    assert.equal(/\||---/.test(side), false, `table markup left in "${side}"`);
    assert.equal(['Screen', 'State', 'Documents', 'Runs', 'done'].every((w) => side.includes(w)), true, `a cell is gone: "${side}"`);
  }
  assert.deepEqual([marked(d.before), marked(d.after)], [['draft'], ['accepted']]);
});

test('#326 textDiff on a table cell with an escaped pipe: the pipe is the cell\'s text, not a column', () => {
  const { textDiff } = loadDiff();
  const table = (v) => `| Command | Note |\n| --- | --- |\n| a \\| b | ${v} |`;
  const d = textDiff(table('old'), table('new'));
  for (const side of [joined(d.before), joined(d.after)]) {
    assert.equal(side.includes('a | b'), true, `the escaped pipe is lost: "${side}"`);
    assert.equal(side.includes('\\'), false, `the escape is left: "${side}"`);
  }
  assert.deepEqual([marked(d.before), marked(d.after)], [['old'], ['new']]);
});
