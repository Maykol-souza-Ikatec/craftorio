// #381 issue dependency links (depends on / blocks): the pure helpers. Acceptance test, written before the code.
// Seam: packages/shared/issue-links.js, pure functions over the issue body and the plan's order of work.
// The interface this test assumes: parseIssueLinks(body) -> { dependsOn, blocks }; withIssueLinks(body, links) -> body;
// issueLinksLabel(links) -> 'depends on #328 · blocks #364'; planIssueLinks(steps, numbers) -> { [n]: links }.
const test = require('node:test');
const assert = require('node:assert/strict');

const links = () => require('../issue-links');

const BODY = [
  'Some intro. Related: #379. Part of #373.',
  '',
  '## Depends on',
  '- #328',
  '#329',
  '- #330 (same editor files)',
  '- #328',
  '',
  '## Blocks',
  '- #364',
  '',
  '## Notes',
  'See #400.',
].join('\n');

test('#381 parseIssueLinks reads the Depends on and Blocks sections, in order, without duplicates', () => {
  assert.deepEqual(links().parseIssueLinks(BODY), { dependsOn: [328, 329, 330], blocks: [364] });
});

test('#381 parseIssueLinks ignores #n outside the link sections', () => {
  assert.deepEqual(links().parseIssueLinks('Related: #379\nPart of #373\n\n## Notes\n- #12'), { dependsOn: [], blocks: [] });
});

test('#381 parseIssueLinks of an empty or null body gives empty lists', () => {
  const { parseIssueLinks } = links();
  assert.deepEqual([parseIssueLinks(null), parseIssueLinks('')], [{ dependsOn: [], blocks: [] }, { dependsOn: [], blocks: [] }]);
});

test('#381 parseIssueLinks matches the headings case-insensitively', () => {
  assert.deepEqual(links().parseIssueLinks('## depends ON\n- #5\n\n## BLOCKS\n- #6'), { dependsOn: [5], blocks: [6] });
});

test('#381 withIssueLinks writes both sections as "- #n" lines and keeps the rest of the body', () => {
  const out = links().withIssueLinks('Intro text.', { dependsOn: [328], blocks: [364, 365] });
  assert.deepEqual([out.includes('Intro text.'), out.includes('## Depends on\n- #328'), out.includes('## Blocks\n- #364\n- #365')], [true, true, true]);
});

test('#381 withIssueLinks replaces existing sections: one of each, the rest of the body kept', () => {
  const out = links().withIssueLinks(BODY, { dependsOn: [1], blocks: [2] });
  assert.deepEqual([out.match(/## Depends on/gi).length, out.match(/## Blocks/gi).length, out.includes('#330'), out.includes('See #400.'), out.includes('Related: #379')],
    [1, 1, false, true, true]);
});

test('#381 withIssueLinks is idempotent', () => {
  const { withIssueLinks } = links();
  const l = { dependsOn: [328], blocks: [364] };
  const once = withIssueLinks('Intro.', l);
  assert.equal(withIssueLinks(once, l), once);
});

test('#381 withIssueLinks with an empty list omits that section', () => {
  const out = links().withIssueLinks(BODY, { dependsOn: [328], blocks: [] });
  assert.deepEqual([/## Blocks/i.test(out), out.includes('#364')], [false, false]);
});

test('#381 parseIssueLinks(withIssueLinks(body, links)) gives the links back', () => {
  const { parseIssueLinks, withIssueLinks } = links();
  assert.deepEqual(parseIssueLinks(withIssueLinks(BODY, { dependsOn: [7, 8], blocks: [9] })), { dependsOn: [7, 8], blocks: [9] });
});

test('#381 issueLinksLabel joins both sides with a middle dot', () => {
  assert.equal(links().issueLinksLabel({ dependsOn: [328], blocks: [364] }), 'depends on #328 · blocks #364');
});

test('#381 issueLinksLabel with one side only, several numbers, or none', () => {
  const { issueLinksLabel } = links();
  assert.deepEqual([
    issueLinksLabel({ dependsOn: [328], blocks: [] }),
    issueLinksLabel({ dependsOn: [], blocks: [364] }),
    issueLinksLabel({ dependsOn: [328, 329], blocks: [] }),
    issueLinksLabel({ dependsOn: [], blocks: [] }),
  ], ['depends on #328', 'blocks #364', 'depends on #328, #329', '']);
});

test('#381 planIssueLinks links steps that say "after step n" / "depends on step n" and leaves parallel steps unlinked', () => {
  const steps = ['Add the model', 'After step 1, wire the engine', 'In parallel with step 2, write docs', 'After steps 1 and 2, add the card', 'Depends on step 1: the summary'];
  assert.deepEqual(links().planIssueLinks(steps, [10, 11, 12, 13, 14]), {
    10: { dependsOn: [], blocks: [11, 13, 14] },
    11: { dependsOn: [10], blocks: [13] },
    12: { dependsOn: [], blocks: [] },
    13: { dependsOn: [10, 11], blocks: [] },
    14: { dependsOn: [10], blocks: [] },
  });
});

test('#381 planIssueLinks reads "after 1, 2" and ignores a step that does not exist', () => {
  const steps = ['One', 'Two', 'after 1, 2 and after step 9'];
  assert.deepEqual(links().planIssueLinks(steps, [20, 21, 22]), {
    20: { dependsOn: [], blocks: [22] },
    21: { dependsOn: [], blocks: [22] },
    22: { dependsOn: [20, 21], blocks: [] },
  });
});
