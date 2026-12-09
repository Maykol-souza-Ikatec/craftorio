// #279 internals: the issues a run records and starts from keep their `type:*` and `area:*` labels besides
// `complexity:n` (domains/backlog/backlog.js recordedIssues, withComplexityLabels), so the run's commit prefix
// (engine/conventional-commits.js commitPrefix) reads the issue's type and scope, not only the workflow's.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const backlog = require('../../domains/backlog/backlog');
const { commitPrefix } = require('../../engine/conventional-commits');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-labels-279-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('#279 recordedIssues keeps type:* and area:* labels with the complexity one', () => {
  const [recorded] = backlog.recordedIssues([
    { number: 1, url: 'u1', title: 't1', labels: [{ name: 'type:bug' }, { name: 'bug' }, { name: 'area:releases' }, { name: 'complexity:3' }] },
  ]);
  assert.deepEqual(recorded.labels, ['complexity:3', 'type:bug', 'area:releases']);
  assert.equal(commitPrefix({ issues: [recorded], workflow: 'feature' }), 'fix(releases)');
});

test('#279 withComplexityLabels adds the synced issue\'s type:* and area:* labels a ref lacks', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'p1.json'), JSON.stringify({ issues: [
    { number: 1, url: 'https://x/1', title: 'a', labels: [{ name: 'type:bug' }, { name: 'area:releases' }, { name: 'complexity:2' }] },
    { number: 2, url: 'https://x/2', title: 'b', labels: [{ name: 'type:feature' }] },
  ] }));
  const refs = [
    { number: 1, url: 'https://x/1', title: 'a' },
    { number: 2, url: 'https://x/2', title: 'b', labels: ['type:docs', 'complexity:1'] },
  ];
  const out = backlog.withComplexityLabels(dir, 'p1', refs);
  assert.deepEqual(out[0].labels, ['complexity:2', 'type:bug', 'area:releases']);
  assert.equal(out[1], refs[1], 'a ref with its own type and complexity stays as it is');
  assert.equal(commitPrefix({ issues: [out[0]], workflow: 'feature' }), 'fix(releases)');
});
