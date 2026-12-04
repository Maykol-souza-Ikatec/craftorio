// #489 the release candidates in the service (packages/engine/service/areas/releases.js): acceptance tests
// written before the code. Contract for the developer:
//   listReleases({ projectId }) gains `candidates`: the rcs since the last stable release, newest
//     first, each { tag, commit, runId, issues, held } (from the history file's `candidates`, see
//     test/releases-rc-stable-489.test.js); an rc older than the last stable is not listed.
//   holdCandidate({ projectId, tag, held = true }) → listReleases: puts the candidate on Hold (the
//     train never promotes it) or takes it off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const loadArea = () => require('../../service/areas/releases');

const rc = (tag, commit, date, runId, number) => ({ tag, commit, date, runId, issues: [{ number, title: `Issue ${number}`, labels: ['enhancement'] }] });
const HISTORY = {
  releases: [{ version: 'v1.2.0', tag: 'v1.2.0', date: '2026-10-10T10:00:00.000Z', commit: 'c0c0c0c0', issues: [{ number: 12, title: 'Issue 12' }], runs: ['run-a'], status: 'shipped' }],
  candidates: [
    rc('v1.2.0-rc.1', 'c0c0c0c0', '2026-10-09T10:00:00.000Z', 'run-a', 12),
    rc('v1.3.0-rc.1', 'c1c1c1c1', '2026-10-12T10:00:00.000Z', 'run-b', 15),
    rc('v1.3.0-rc.2', 'c2c2c2c2', '2026-10-13T10:00:00.000Z', 'run-c', 16),
  ],
  next: { notes: '' },
};

function setup(t, active = new Map()) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'svc-rel489-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = { releases: path.join(root, 'releases'), backlog: path.join(root, 'backlog'), runs: path.join(root, 'runs'), projects: path.join(root, 'projects'), discovery: path.join(root, 'discovery') };
  for (const d of Object.values(ws)) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(ws.projects, 'p1.json'), JSON.stringify({ name: 'demo', folder: root }));
  fs.writeFileSync(path.join(ws.releases, 'p1.json'), JSON.stringify(HISTORY));
  return loadArea()({ ws, active });
}

test('#489 listReleases lists the candidates since the last stable, newest first, with their run and issues', (t) => {
  const svc = setup(t);
  const list = svc.listReleases({ projectId: 'p1' }).candidates || [];
  assert.deepEqual(list.map((c) => c.tag), ['v1.3.0-rc.2', 'v1.3.0-rc.1']);
  assert.deepEqual(list.map((c) => c.runId), ['run-c', 'run-b']);
  assert.deepEqual(list.map((c) => (c.issues || []).map((i) => i.number).join(',')), ['16', '15']);
  assert.deepEqual(list.map((c) => !!c.held), [false, false]);
});

test('#489 holdCandidate puts a candidate on Hold and takes it off', async (t) => {
  const svc = setup(t);
  await svc.holdCandidate({ projectId: 'p1', tag: 'v1.3.0-rc.2' });
  const heldOf = () => (svc.listReleases({ projectId: 'p1' }).candidates || []).map((c) => [c.tag, !!c.held]);
  assert.deepEqual(heldOf(), [['v1.3.0-rc.2', true], ['v1.3.0-rc.1', false]]);
  await svc.holdCandidate({ projectId: 'p1', tag: 'v1.3.0-rc.2', held: false });
  assert.deepEqual(heldOf(), [['v1.3.0-rc.2', false], ['v1.3.0-rc.1', false]]);
});

// #270: the Releases screen's steps follow the release run: releases:list's run says which gate it waits at
test('#270 listReleases\' run says the gate it waits at (its step id), null while it runs', (t) => {
  const run = { runId: 'run-rel', projectId: 'p1', file: '/x/workflows/release.yaml', approvals: new Map() };
  const svc = setup(t, new Map([['run-rel', run]]));
  const { steps, ...rest } = svc.listReleases({ projectId: 'p1' }).run;
  assert.deepEqual(rest, { runId: 'run-rel', mock: false, waiting: false, gate: null });
  assert.deepEqual(steps, { notes: { state: 'pending' }, unit: { state: 'pending' }, e2e: { state: 'pending' } }, 'a run with no trail yet');
  run.approvals.set('a1', { stepId: 'ship' });
  assert.equal(svc.listReleases({ projectId: 'p1' }).run.gate, 'ship');
});

// #270: and its notes and suites, from its own trail and step outputs ("Ready to ship?" follows them)
test('#270 listReleases\' run gives its notes and suites: the trail\'s state, the output\'s result and counts once done', (t) => {
  const { StepTrail } = require('@craftorio/shared/run-progress-model');
  const trail = new StepTrail();
  for (const ev of [
    { type: 'step.started', step_id: 'notes', step_type: 'release_notes' }, { type: 'step.finished', step_id: 'notes' },
    { type: 'step.started', step_id: 'unit', step_type: 'suite' }, { type: 'step.finished', step_id: 'unit' },
    { type: 'step.started', step_id: 'e2e', step_type: 'suite' },
  ]) trail.apply(ev);
  const ctx = { steps: { notes: { output: { status: 'written' } }, unit: { output: { status: 'pass', passed: 812, failed: 0 } }, e2e: { output: { status: 'fail', passed: 1, failed: 2 } } } };
  const run = { runId: 'run-rel', projectId: 'p1', file: '/x/workflows/release.yaml', approvals: new Map(), trail, ctx };
  const svc = setup(t, new Map([['run-rel', run]]));
  assert.deepEqual(svc.listReleases({ projectId: 'p1' }).run.steps, {
    notes: { state: 'done', result: 'written', passed: null, failed: null },
    unit: { state: 'done', result: 'pass', passed: 812, failed: 0 },
    e2e: { state: 'running' },
  }, 'a suite running again does not show its last round\'s result');
});
