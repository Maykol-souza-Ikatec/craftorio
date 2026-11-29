// #162 internals of domains/po/po-labels.js: the estimates read from the roadmap items, and a platform issue
// labelled with the injected exec (never a real CLI), skipped when it already has a complexity label or no exec.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const poLabels = require('../../domains/po/po-labels');

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-labels-162-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('#162 estimatesOfStages: one estimate per issue (the first wins), invalid entries ignored', () => {
  const stages = [{ items: [{ estimated: [{ issue: 3, complexity: 1 }, { issue: 'x', complexity: 2 }] }, { estimated: [{ issue: 3, complexity: 4 }, { issue: 5, complexity: 0 }] }] }, { items: [{}] }];
  assert.deepEqual(poLabels.estimatesOfStages(stages), [{ issue: 3, complexity: 1 }]);
});

test('#162 labelEstimates: a platform issue gets complexity:n through exec; a labelled one and a run without exec are skipped', async (t) => {
  const dir = tmp(t);
  const calls = [];
  const exec = async (cli, args) => { calls.push([cli, ...args]); return ''; };
  const issues = [{ number: 7, labels: [] }, { number: 8, labels: [{ name: 'complexity:2' }] }];
  const stages = [{ items: [{ estimated: [{ issue: 7, complexity: 1 }, { issue: 8, complexity: 1 }] }] }];
  const repo = 'https://github.com/o/r';
  const done = await poLabels.labelEstimates({ dir, projectId: 'p', stages, issues, platform: 'github', repo, exec });
  const none = await poLabels.labelEstimates({ dir, projectId: 'p', stages, issues, platform: 'github', repo, exec: null });
  assert.deepEqual([done, calls.length, calls[0].includes('complexity:1'), none], [[7], 1, true, []]);
});
