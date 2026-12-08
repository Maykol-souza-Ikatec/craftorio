// #425: `.craftorio/project.yaml` can set squash-merge as the PR's merge method (with #422's auto-merge).
// Acceptance tests, written before the code.
//
// Seam (the interface these tests assume):
//   const { parseManifest } = require('../../domains/project/project-manifest');
//   parseManifest(text) -> { ...as today, merge_method, auto_merge }
//     merge_method: 'squash' | 'merge' | 'rebase' as written; absent or anything else -> null
//     auto_merge.method: its own `method:` when written, else merge_method when set, else 'squash' (#422)
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/project/project-manifest');

const WORKFLOWS = `version: 1
workflows:
  - name: feature
    category: feature
`;
const parse = (text) => load().parseManifest(text);

test('#425 a manifest without merge_method reads it as null', () => {
  assert.equal(parse(WORKFLOWS).merge_method ?? null, null);
});

test('#425 merge_method squash is kept', () => {
  assert.equal(parse(`${WORKFLOWS}merge_method: squash\n`).merge_method, 'squash');
});

test('#425 merge_method rebase is kept and an unknown one reads null', () => {
  assert.equal(parse(`${WORKFLOWS}merge_method: rebase\n`).merge_method, 'rebase');
  assert.equal(parse(`${WORKFLOWS}merge_method: octopus\n`).merge_method ?? null, null);
});

test('#425 auto_merge with no method of its own follows merge_method', () => {
  const m = parse(`${WORKFLOWS}merge_method: merge
auto_merge:
  enabled: true
`);
  assert.deepEqual([m.auto_merge.enabled, m.auto_merge.method], [true, 'merge']);
});

test('#425 auto_merge\'s own method wins over merge_method', () => {
  const m = parse(`${WORKFLOWS}merge_method: merge
auto_merge:
  enabled: true
  method: squash
`);
  assert.equal(m.auto_merge.method, 'squash');
});
