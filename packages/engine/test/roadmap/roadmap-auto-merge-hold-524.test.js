// #524 a stage whose item's auto-merge is about to land holds the next stage: with the run's auto-merge on and its
// PR only waiting for the merge (the monitor's card `auto_merge` requested: the platform merges when the pipeline
// passes, or merged: Craftorio merged it and the next read sees it), the next stage's runs would branch from a base
// without that change, two green PRs then break the base together. #423 (a waiting merge does not hold the roadmap)
// stays for a PR a person merges. Regression test, written before the fix.
//
// Seam: the domain's pure advance(roadmap, { runOf }) (packages/engine/domains/roadmap/roadmap.js), as
// roadmap-waiting-merge-423.test.js drives it. runOf gives a live run in its PR monitor as the service's roadmapRun
// does (#809: status running, atMergeGate, its open PR with the monitor's card), the card's auto-merge state on the
// PR as `autoMerge` (service/areas/roadmap.js monitorCardOf).
const test = require('node:test');
const assert = require('node:assert/strict');

const roadmaps = () => require('../../domains/roadmap/roadmap');

const PR = (number, extra = {}) => ({ number, url: `https://gitlab.com/o/r/-/merge_requests/${number}`, state: 'open', ...extra });
const item = (id, number, extra = {}) => ({ id, workflow: 'feature.yaml', inputs: { mode: 'remote' }, mock: false, number, status: 'planned', runId: null, runs: [], error: null, ...extra });
const started = (id, number) => item(id, number, { runId: `run-${id}`, runs: [`run-${id}`] });
const stage = (id, items) => ({ id, name: '', note: '', items });
const plan = (stages) => ({ state: 'running', simulated: false, error: null, pausedBy: null, scope: null, stages, updatedAt: null });
const inMonitor = (pr) => (runId) => (runId === 'run-a' ? { status: 'running', atMergeGate: true, pr } : null);

const stagesAB = () => plan([stage('s3', [started('a', 1)]), stage('s4', [item('b', 2)])]);
const advanced = (pr) => {
  const step = roadmaps().advance(stagesAB(), { runOf: inMonitor(pr) });
  return [step.roadmap.stages[0].items[0].status, step.start.map((x) => x.id).join(), step.roadmap.state];
};

for (const state of ['requested', 'merged']) {
  test(`#524 advance: an item whose auto-merge is ${state} holds the next stage until its merge lands`, () => {
    const pr = PR(7, { ci: { state: 'passed' }, autoMerge: { state } });
    assert.deepEqual(advanced(pr), ['waiting_merge', '', 'running']);
  });
}

test('#524 advance: an item waiting for a person\'s merge (no auto-merge) still lets the next stage start (#423)', () => {
  assert.deepEqual(advanced(PR(7, { ci: { state: 'passed' } })), ['waiting_merge', 'b', 'running']);
});
