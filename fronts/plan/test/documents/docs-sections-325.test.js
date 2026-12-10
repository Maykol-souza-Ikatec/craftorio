// #325 the Documents editor's section list (Plan & Design › Documents, fronts/plan/views/docs/): the sections of a
// document (its `##` headings) and the review state of each, from real data only. Acceptance tests written before
// the code, for the pure module fronts/plan/views/docs/docs-sections.js.
//
// The contract (the developer implements exactly this):
// Export: like docs-diff.js, an IIFE over `typeof window !== 'undefined' ? window : globalThis` that sets
//   module.exports = { split, states } under Node and window.DocsSections = { split, states, ... } in the page.
//
// split(markdown) → [{ id, index, title, level, start, end, text, decisions }]
// - a section starts at each `## ` heading (level 2) outside fenced code blocks (``` or ~~~); `###` and deeper
//   headings stay inside their `##` section; the `# ` title and the front matter are not sections;
// - the intro: the non-empty lines after the front matter and the `# ` title, before the first `##`, are one
//   section { id: 'intro', title: '', level: 0 } only when there is such a line; none otherwise;
// - id: DocModel's slug of the title (accents dropped, lowercase, a-z0-9 runs joined by '-': the anchor scheme of
//   DocModel.selectionPayload), a repeated one gets -2, -3…; a title with no a-z0-9 letter (e.g. Chinese) still
//   gets a non-empty id, unique in the document;
// - index: 0-based order in the returned array; title: the heading's text, trimmed (no '#', no '\r');
//   level: 2 for a `##` section;
// - start / end: 1-based line numbers in the whole markdown (front matter counted, as DocModel.blocks and the page's
//   data-src), start the heading's line, end the section's last non-empty line before the next `##` (or the end);
// - text: the lines start..end joined by '\n' (the heading line included);
// - decisions: the number of open decision rows in the section (a line starting with **D<n>. outside fenced code,
//   as DocModel's decisionCount reads them);
// - no section at all (empty, blank, undefined, only a `# ` title) → [].
// CRLF line endings give the same sections as LF.
//
// states(sections, facts) → a plain object { [section id]: 'changes' | 'decisions' | 'reviewed' | 'to-read' | null }
// - facts.changes: [{ start, end }] the 1-based line ranges of the current source that changes still to review
//   touched (the view reads them from the unreviewed changes, e.g. DocsDiff.compare's touched sections); a range
//   touches every section whose start..end it overlaps; undefined = not known;
// - facts.reviewed: [section id] the sections the person marked reviewed; undefined = not known;
// - precedence: 'changes' (a change touching the section) > 'decisions' (decisions > 0) > 'reviewed' > 'to-read';
//   a change after a section was reviewed puts it back to 'changes';
// - only real data: a state that cannot be told is null, never guessed. 'reviewed' and 'to-read' say there is
//   nothing new to review, so they need facts.changes known; 'to-read' needs facts.reviewed known too. facts
//   undefined → every section null except 'decisions' (read from the text itself); facts.changes unknown → only
//   'decisions' or null.
// states does not modify its arguments.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', '..', 'views', 'docs', 'docs-sections.js');
const load = () => require(FILE);

const DOC = [
  '---', //                                          1
  'item: demo', //                                   2
  'stage: design', //                                3
  '---', //                                          4
  '', //                                             5
  '# Spec: demo', //                                 6
  '', //                                             7
  '## Requirements', //                              8
  '', //                                             9
  '**R1. List.** The screen lists the items.', //   10
  '', //                                            11
  '### Edge cases', //                              12
  '', //                                            13
  'An empty list says so.', //                      14
  '', //                                            15
  '## Design', //                                   16
  '', //                                            17
  'The editor draws one section at a time.', //     18
  '', //                                            19
  '## Open questions', //                           20
  '', //                                            21
  '**D1. Offline?** Should the list work offline?', // 22
  '', //                                            23
  '**Recommended:** yes.', //                       24
  '', //                                            25
  '**D2. Export?** Should the list export CSV?', // 26
  '', //                                            27
].join('\n');

// the fields of each section the tests compare (plain values, whatever else the module adds)
const shape = (list) => list.map((s) => ({ id: s.id, title: s.title, start: s.start, end: s.end }));
const plain = (o) => ({ ...o });

test('#325 split: one section per ## heading, in order, with its id, title, level 2 and lines; the # title and the front matter are not sections', () => {
  const { split } = load();
  const list = split(DOC);
  assert.deepEqual(shape(list), [
    { id: 'requirements', title: 'Requirements', start: 8, end: 14 },
    { id: 'design', title: 'Design', start: 16, end: 18 },
    { id: 'open-questions', title: 'Open questions', start: 20, end: 26 },
  ]);
  assert.deepEqual(list.map((s) => s.level), [2, 2, 2]);
  assert.deepEqual(list.map((s) => s.index), [0, 1, 2]);
});

test('#325 split: a ### heading stays inside its ## section, whose text runs from its heading to its last line', () => {
  const { split } = load();
  const [req] = split(DOC);
  assert.equal(req.text, DOC.split('\n').slice(7, 14).join('\n'));
  assert.equal(req.text.includes('### Edge cases'), true);
  assert.equal(req.text.includes('An empty list says so.'), true);
  assert.equal(req.text.includes('## Design'), false);
});

test('#325 split: a ## line inside a fenced code block (``` or ~~~) is not a heading, nor a **D row a decision', () => {
  const { split } = load();
  const md = ['# T', '', '## Setup', '', '```md', '## Not a heading', '**D9. Not a decision.**', '```', '', '~~~', '## Nor this', '~~~', '', '## Usage', '', 'Run it.'].join('\n');
  const list = split(md);
  assert.deepEqual(list.map((s) => s.title), ['Setup', 'Usage']);
  assert.equal(list[0].text.includes('## Not a heading'), true);
  assert.equal(list[0].text.includes('## Nor this'), true);
  assert.equal(list[0].decisions, 0);
  assert.deepEqual([list[1].start, list[1].end], [14, 16]);
});

test('#325 split: the text before the first ## is an intro section only when it is not blank', () => {
  const { split } = load();
  const withIntro = split(['# Plan', '', 'Why this plan exists.', '', '## Steps', '', 'One.'].join('\n'));
  assert.deepEqual(withIntro.map((s) => [s.id, s.title, s.start, s.end]), [['intro', '', 3, 3], ['steps', 'Steps', 5, 7]]);
  assert.equal(withIntro[0].text, 'Why this plan exists.');
  const blank = split(['# Plan', '', '   ', '', '## Steps', '', 'One.'].join('\n'));
  assert.deepEqual(blank.map((s) => s.id), ['steps']);
});

test('#325 split: repeated titles get unique stable ids (-2, -3), accents are dropped, a title without a-z0-9 still gets an id', () => {
  const { split } = load();
  const md = ['# T', '## Notes', 'a', '## Notes', 'b', '## Notes', 'c', '## Decisões em aberto', 'd', '## 设计', 'e', '## 实现', 'f'].join('\n');
  const list = split(md);
  assert.deepEqual(list.map((s) => s.title), ['Notes', 'Notes', 'Notes', 'Decisões em aberto', '设计', '实现']);
  assert.deepEqual(list.slice(0, 4).map((s) => s.id), ['notes', 'notes-2', 'notes-3', 'decisoes-em-aberto']);
  const ids = list.map((s) => String(s.id || ''));
  assert.equal(ids.every((id) => id.length > 0), true, `empty id: ${JSON.stringify(ids)}`);
  assert.equal(new Set(ids).size, ids.length, `ids repeat: ${JSON.stringify(ids)}`);
  assert.deepEqual(split(md).map((s) => s.id), ids, 'the ids change between two calls');
});

test('#325 split: no section in an empty, blank or title-only document; CRLF gives the same sections as LF', () => {
  const { split } = load();
  for (const md of ['', '   \n\n', undefined, null, '# Only a title\n']) {
    assert.deepEqual(Array.from(split(md)), [], `sections of ${JSON.stringify(md)}`);
  }
  const crlf = split(DOC.replace(/\n/g, '\r\n'));
  assert.deepEqual(shape(crlf), shape(split(DOC)));
  assert.equal(crlf.some((s) => /\r/.test(s.title)), false);
});

test('#325 split: each section counts its open decision rows (**D<n>. at the line start)', () => {
  const { split } = load();
  assert.deepEqual(split(DOC).map((s) => [s.id, s.decisions]), [['requirements', 0], ['design', 0], ['open-questions', 2]]);
});

test('#325 states: a change to review outranks open decisions, which outrank reviewed; the rest is to read', () => {
  const { split, states } = load();
  const list = split(DOC);
  assert.deepEqual(plain(states(list, { changes: [{ start: 17, end: 18 }], reviewed: ['requirements', 'design'] })), {
    requirements: 'reviewed', design: 'changes', 'open-questions': 'decisions',
  });
  assert.deepEqual(plain(states(list, { changes: [{ start: 22, end: 22 }], reviewed: [] })), {
    requirements: 'to-read', design: 'to-read', 'open-questions': 'changes',
  });
  // a section marked reviewed that still has open decisions keeps them
  assert.deepEqual(plain(states(list, { changes: [], reviewed: ['open-questions'] }))['open-questions'], 'decisions');
});

test('#325 states: a change touches every section its lines overlap, and none when it is in the front matter or the title', () => {
  const { split, states } = load();
  const list = split(DOC);
  assert.deepEqual(plain(states(list, { changes: [{ start: 14, end: 16 }], reviewed: [] })), {
    requirements: 'changes', design: 'changes', 'open-questions': 'decisions',
  });
  assert.deepEqual(plain(states(list, { changes: [{ start: 2, end: 6 }], reviewed: ['design'] })), {
    requirements: 'to-read', design: 'reviewed', 'open-questions': 'decisions',
  });
});

test('#325 states: only real data, a state that cannot be told is null (no facts, changes unknown, reviewed unknown)', () => {
  const { split, states } = load();
  const list = split(DOC);
  assert.deepEqual(plain(states(list, undefined)), { requirements: null, design: null, 'open-questions': 'decisions' });
  assert.deepEqual(plain(states(list, { reviewed: ['requirements'] })), { requirements: null, design: null, 'open-questions': 'decisions' });
  assert.deepEqual(plain(states(list, { changes: [{ start: 18, end: 18 }] })), { requirements: null, design: 'changes', 'open-questions': 'decisions' });
  assert.deepEqual(plain(states([], { changes: [], reviewed: [] })), {});
});

test('#325 states does not modify the sections or the facts it is given', () => {
  const { split, states } = load();
  const list = split(DOC);
  const facts = { changes: [{ start: 17, end: 18 }], reviewed: ['requirements'] };
  const before = JSON.stringify([list, facts]);
  states(list, facts);
  assert.equal(JSON.stringify([list, facts]), before);
});

test('#325 in the page the module is window.DocsSections with split and states', () => {
  const code = fs.readFileSync(FILE, 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox, { filename: 'docs-sections.js' });
  const api = sandbox.DocsSections || {};
  assert.deepEqual([typeof api.split, typeof api.states], ['function', 'function']);
  assert.deepEqual(Array.from(api.split(DOC), (s) => s.id), ['requirements', 'design', 'open-questions']);
});
