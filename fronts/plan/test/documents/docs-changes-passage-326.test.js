// #326 the developer's own test of docs-changes.js: an item's before / after is the changed passage of its section
// (the paragraphs that differ, without the heading and the paragraphs both sides share around it).
const test = require('node:test');
const assert = require('node:assert/strict');
const { items } = require('../../views/docs/docs-changes.js');

const BASE = ['# T', '', '## Requirements', '', 'First paragraph.', '', 'Second paragraph.', '', 'Third paragraph.', ''].join('\n');
const change = (subject) => [{ commit: 'c1', subject, files: [], undone: false }];

test('#326 an item keeps only the paragraphs that changed, not the heading nor the shared ones', () => {
  const after = BASE.replace('Second paragraph.', 'Second paragraph, longer.');
  const [i] = items({ changes: change('Longer'), unreviewed: ['c1'], reads: { c1: { before: BASE, after } } });
  assert.deepEqual([i.before, i.after], ['Second paragraph.', 'Second paragraph, longer.']);
});

test('#326 a new section gives an item with an empty before', () => {
  const after = `${BASE}\n## Design\n\nOne pane.\n`;
  const list = items({ changes: change('Add the design'), unreviewed: ['c1'], reads: { c1: { before: BASE, after } } });
  assert.deepEqual(list.map((i) => [i.section, i.before, i.after]), [['design', '', 'One pane.']]);
});

test('#326 a change not read yet gives no item (nothing guessed)', () => {
  assert.deepEqual(items({ changes: change('Later'), unreviewed: ['c1'], reads: { c1: { loading: true } } }), []);
});
