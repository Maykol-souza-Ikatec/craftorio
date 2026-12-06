// #288: whether an issue is breaking, read by the Backlog, the roadmap, the runs and the commits. Contract
// (chosen here): packages/shared/issue-types.js exports isBreakingIssue(issue) and BREAKING_LABEL ('breaking');
// an issue is breaking when a label is `breaking` (the spellings release-version.js isBreaking accepts:
// breaking, breaking change, breaking-change, any case, a string or { name }) or its title has the `!` of a
// conventional prefix (`feat!:`, `refactor(api)!:`). Loaded inside each test (tests first).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../issue-types');

test('#288 the breaking label is `breaking`', () => {
  assert.equal(load().BREAKING_LABEL, 'breaking');
});

test('#288 an issue labelled breaking (any accepted spelling) is breaking', () => {
  const { isBreakingIssue } = load();
  assert.deepEqual(
    [
      isBreakingIssue({ labels: ['type:feat', 'breaking'] }),
      isBreakingIssue({ labels: [{ name: 'Breaking change' }] }),
      isBreakingIssue({ labels: ['breaking-change'] }),
    ],
    [true, true, true],
  );
});

test('#288 an issue titled with a conventional `!` is breaking', () => {
  const { isBreakingIssue } = load();
  assert.deepEqual(
    [isBreakingIssue({ title: 'feat!: drop the v1 API', labels: [] }), isBreakingIssue({ title: 'refactor(api)!: rename runs', labels: [] })],
    [true, true],
  );
});

test('#288 an issue with no breaking label nor `!` is not breaking (nor is a missing issue)', () => {
  const { isBreakingIssue } = load();
  assert.deepEqual(
    [
      isBreakingIssue({ title: 'feat: add a filter', labels: ['type:feat', 'breaking-news-feed'] }),
      isBreakingIssue({ title: 'Fix: it breaks when empty', labels: [] }),
      isBreakingIssue(null),
      isBreakingIssue({}),
    ],
    [false, false, false, false],
  );
});
