// #423 the roadmap keeps going while items wait for their merge: an item whose run waits in its PR monitor
// (waiting_merge) no longer holds its stage, so the next stage's items start; only an item that depends on the
// waiting one (`dependsOn`, #738) waits for that merge. Acceptance test, written before the code.
//
// Seam: the domain's pure advance(roadmap, { runOf }) (packages/engine/domains/roadmap/roadmap.js), as
// roadmap-stack-807.test.js drives it. runOf gives a live run waiting in its PR monitor as the service's
// roadmapRun does (#809: status running, atMergeGate, its open PR).
//
// The interface this test assumes: advance lists the next stage's planned items to start while every unfinished
// item of the stage before only waits for its merge; an item with `dependsOn` naming a waiting item is not listed.
const test = require('node:test');
const assert = require('node:assert/strict');

const roadmaps = () => require('../../domains/roadmap/roadmap');

const PR = (number) => ({ number, url: `https://github.com/o/r/pull/${number}`, state: 'open' });
const item = (id, number, extra = {}) => ({ id, workflow: 'feature.yaml', inputs: { mode: 'remote' }, mock: false, number, status: 'planned', runId: null, runs: [], error: null, ...extra });
const started = (id, number) => item(id, number, { runId: `run-${id}`, runs: [`run-${id}`] });
const stage = (id, items) => ({ id, name: '', note: '', items });
const plan = (stages) => ({ state: 'running', simulated: false, error: null, pausedBy: null, scope: null, stages, updatedAt: null });

// every started item's run is live and waits in its PR monitor for a person's merge
const inMonitor = (numbers) => (runId) => (numbers[runId] ? { status: 'running', atMergeGate: true, pr: PR(numbers[runId]) } : null);

test('#423 advance: items waiting for their merge do not hold the next stage, except the item that depends on one of them', () => {
  const r = plan([
    stage('s1', [started('a', 1), started('d', 4)]),
    stage('s2', [item('b', 2), item('c', 3, { dependsOn: 'a' })]),
  ]);
  const step = roadmaps().advance(r, { runOf: inMonitor({ 'run-a': 7, 'run-d': 8 }) });
  assert.deepEqual(
    [step.roadmap.stages[0].items.map((x) => x.status).join(), step.start.map((x) => x.id).join(), step.roadmap.state],
    ['waiting_merge,waiting_merge', 'b', 'running'],
  );
});
