// #422: the manifest's `auto_merge:` option (.craftorio/project.yaml), off by default. Acceptance tests, written
// before the code.
//
// Seam (the interface these tests assume):
//   const { parseManifest } = require('../../domains/project/project-manifest');
//   parseManifest(text) -> { ...as today, auto_merge }
//     auto_merge: { enabled, method, require_review_score? }, normalised:
//       no `auto_merge:` key            -> { enabled: false, method: 'squash' }
//       method squash | merge | rebase  -> kept; anything else -> 'squash'
//       require_review_score a number   -> kept; not a number -> left out
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/project/project-manifest');

const WORKFLOWS = `version: 1
workflows:
  - name: software-development
    category: team
`;
const am = (text) => load().parseManifest(text).auto_merge || {};

test('#422 a manifest without auto_merge reads it off, with squash', () => {
  const a = am(WORKFLOWS);
  assert.deepEqual([a.enabled, a.method, a.require_review_score ?? null], [false, 'squash', null]);
});

test('#422 auto_merge enabled with rebase and a review score of 80 is kept as written', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  enabled: true
  method: rebase
  require_review_score: 80
`);
  assert.deepEqual([a.enabled, a.method, a.require_review_score], [true, 'rebase', 80]);
});

test('#422 auto_merge with method merge keeps merge', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  enabled: true
  method: merge
`);
  assert.deepEqual([a.enabled, a.method], [true, 'merge']);
});

test('#422 auto_merge with an unknown method reads squash', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  enabled: true
  method: fast-forward
`);
  assert.deepEqual([a.enabled, a.method], [true, 'squash']);
});

test('#422 auto_merge enabled without a method reads squash', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  enabled: true
`);
  assert.deepEqual([a.enabled, a.method], [true, 'squash']);
});

test('#422 auto_merge with a non-numeric review score drops the score', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  enabled: true
  method: squash
  require_review_score: high
`);
  assert.deepEqual([a.enabled, a.method, 'require_review_score' in a], [true, 'squash', false]);
});

test('#422 auto_merge without enabled is off', () => {
  const a = am(`${WORKFLOWS}auto_merge:
  method: rebase
`);
  assert.equal(a.enabled, false);
});

test('#422 auto_merge does not void the manifest: its workflows are still read and no error is added', () => {
  const out = load().parseManifest(`${WORKFLOWS}auto_merge:
  enabled: true
  method: rebase
`);
  assert.deepEqual([(out.workflows || []).map((w) => w.name).join(','), (out.errors || []).length], ['software-development', 0]);
});
