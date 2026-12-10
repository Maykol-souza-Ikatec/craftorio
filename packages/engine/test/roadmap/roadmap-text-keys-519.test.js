// #519: the roadmap's paused banner and item lines the engine writes ("Stage 1: #9 failed. Resume its run…",
// "Skipped by the owner.", "Every issue is closed.", "Already fixed on the base…") were English in a pt-BR
// interface. packages/engine/domains/roadmap/roadmap.js keeps writing the English `error` (logs, tests, older
// screens) and names its catalog key (`errorKey`, `errorParams`): the key's English is the error word for word, and
// pt-BR has its own text (the screen, backlog-roadmap.js, shows it while `error` is still that English).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const roadmaps = require('../../domains/roadmap/roadmap');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-519-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const mkItem = (id, number, over = {}) => ({
  id, workflow: 'w.yaml', workflowName: 'w', inputs: {}, mock: false,
  number, url: `https://x/${number}`, title: `#${number}`, body: '', knownPullRequests: [],
  status: 'planned', runId: null, runs: [], error: null, ...over,
});
const mkRoadmap = (stages, over = {}) => ({ state: 'running', simulated: false, error: null, pausedBy: null, updatedAt: null, stages, ...over });

// the error's key: its English is the error, its pt-BR text another one
function assertKeyed(holder) {
  assert.ok(holder.errorKey, `a key for "${holder.error}"`);
  assert.equal(I18n.t(holder.errorKey, holder.errorParams, 'en'), holder.error);
  const pt = I18n.t(holder.errorKey, holder.errorParams, 'pt-BR');
  assert.notEqual(pt, holder.error, `pt-BR: ${pt}`);
  return pt;
}

test('#519 a failed run pauses the roadmap with a keyed banner, with and without the run\'s error', () => {
  for (const error of ['boom', null]) {
    const roadmap = mkRoadmap([{ id: 's1', items: [mkItem('i1', 9, { status: 'running', runId: 'r1' })] }]);
    const { roadmap: after } = roadmaps.advance(roadmap, { runOf: () => ({ status: 'failed', error }) });
    assert.equal(after.state, 'paused');
    const pt = assertKeyed(after);
    assert.match(pt, /#9 falhou\. Retome a execução/);
  }
});

test('#519 the owner\'s skip, a closed issue and a fixed security finding name their keys', (t) => {
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([
    { id: 's1', items: [mkItem('i1', 1, { status: 'failed', runId: 'r1', runs: ['r1'], error: 'boom' }), mkItem('i2', 2), mkItem('i3', 3)] },
  ], { state: 'paused', pausedBy: 'i1', error: 'Stage 1: #1 failed.' }));
  const skipped = roadmaps.itemAction(dir, 'proj', 'i1', 'skip', { alive: () => false });
  assert.equal(assertKeyed(skipped.stages[0].items[0]), 'Pulado por você.');
  const closed = roadmaps.skipClosed(dir, 'proj', 'i2');
  assert.equal(assertKeyed(closed.stages[0].items[1]), 'Todas as issues estão fechadas.');
  const fixed = roadmaps.skipItem(dir, 'proj', 'i3', 'Already fixed on the base: no tool reports its findings any more.', 'already_fixed_on_the_base');
  assertKeyed(fixed.stages[0].items[2]);
});

test('#519 a skip with a reason of its own and no key stays as it is', (t) => {
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([{ id: 's1', items: [mkItem('i1', 1)] }]));
  const r = roadmaps.skipItem(dir, 'proj', 'i1', 'A live run has the issue.');
  assert.deepEqual([r.stages[0].items[0].error, r.stages[0].items[0].errorKey], ['A live run has the issue.', undefined]);
});
