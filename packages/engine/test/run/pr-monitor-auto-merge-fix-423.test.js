// #423 with the project's auto-merge on (#422), a check that turns red while the run waits for its merge gets one
// fix round, the auto-merge's (its prompt names the failed checks), never a second one from the monitor's own news
// fix (run/pr-fix.js prNewsFix) on the same read.
//
// Seams: the engine's methods (packages/engine/engine/run/transitions.js, run/pr-fix.js, run/pr-auto-merge.js) on a
// fake run, as pr-monitor-requeue-423.test.js; the PR is read through the fake `probe`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { methods } = require('../../engine/run/transitions');

const FRAGMENT = path.join(__dirname, '..', '..', '..', '..', 'fragments', 'pr-pipeline.yaml');
const monitorStep = () => ({ ...(yaml.load(fs.readFileSync(FRAGMENT, 'utf8')).steps?.pr_monitor || {}), id: 'pr_monitor' });

const PR = { url: 'https://github.com/acme/widgets/pull/9', number: 9 };
const RUNNING = { state: 'pending', detail: 'CI running', ci: { status: 'running', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: false, blockers: ['CI running'] }, requests: [] };
const FAILING = { ...RUNNING, state: 'failing', detail: 'CI failed (lint)', ci: { status: 'failed', failed: ['lint'] }, result: { ready: false, blockers: ['CI failed (lint)'] } };

function fakeRun(reads) {
  const step = monitorStep();
  const events = [];
  const queue = reads.slice();
  const output = { pr_url: PR.url, pr_number: PR.number, conflict: false, ci_status: 'success' };
  const run = {
    ...methods,
    runId: 'run-423',
    wf: { steps: [step], agents: { developer: {} } },
    ctx: { inputs: { mode: 'remote', base_branch: 'main' }, auto_merge: { enabled: true, method: 'squash' }, steps: { develop: { output: { branch: 'feat/423' } }, ci: { output }, pr_open: { output } }, vars: {}, worktree_dir: '' },
    worktree: null,
    inputs: {},
    probeStats: {},
    counters: {},
    loops: {},
    abort: new AbortController(),
    machine: { transitionFault: () => {}, simulated: false, prCommand: async () => ({ exit_code: 0, output: '' }) },
    orchestrator: {},
    setStatus: () => {},
    emitEvent: (type, data) => events.push({ type, ...data }),
    probe: async () => ({ ...(queue.length > 1 ? queue.shift() : queue[0]), head: 'h1' }),
    waitForSlot: async () => {},
    requestApproval: async () => ({ answer: 'stop' }),
  };
  return { run, step, events };
}

test('#423 auto-merge on: a check that turns red while waiting gets a single fix round, the auto-merge\'s', async () => {
  const f = fakeRun([RUNNING, FAILING]);
  const st = {};
  await f.run.pollPrMonitor(f.step, st);
  await f.run.pollPrMonitor(f.step, st);
  const fixes = f.events.filter((e) => e.type === 'pr.fix' && e.status === 'requested');
  assert.deepEqual([fixes.length, fixes[0]?.by, f.run.prFix?.phase, f.run.endStatus ?? null], [1, 'auto-merge', 'requested', null]);
});
