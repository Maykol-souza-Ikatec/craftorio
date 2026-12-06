// #341 a remote run's merged PR keeps its merge commit, so the post-flow (sdlc-record) starts by itself:
// - run/transitions.js endPrMonitor: a merged PR/MR ends `pr_monitor` with `output.commit` (the app's merge:
//   the `pr.merge` event's commit; on the platform: its merge commit); a closed one has none;
// - domains/run/run-pr.js fetchPrMonitor: the read of a merged PR/MR gives its merge commit (`mergedCommit`,
//   as fetchPrState: GitHub `mergeCommit.oid`, GitLab `merge_commit_sha`);
// - workflows/feature.yaml, fix.yaml (and the other development workflows with a pr_monitor) `merged_commit`: the
//   local merge's commit, else the PR's merge commit, else empty; shared/chain-model.js blockedReason then lets the
//   chain go on and sdlc-record gets merged_commit and pr_url (a closed PR still pauses it).
// The fake run is pr-monitor-actions-810.test.js's (the PR is read through the fake `probe`).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { blockedReason, defaultThen, nextInputs } = require('@craftorio/shared/chain-model');
const { loadWorkflow } = require('../../engine/run/load');
const outputs = require('../../engine/run/outputs');
const runPr = require('../../domains/run/run-pr');

const transitions = () => require('../../engine/run/transitions');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FRAGMENT = path.join(ROOT, 'fragments', 'pr-pipeline.yaml');
const WORKFLOWS = path.join(ROOT, 'workflows');
const monitorStep = () => ({ ...(yaml.load(fs.readFileSync(FRAGMENT, 'utf8')).steps?.pr_monitor || {}), id: 'pr_monitor' });

const PR = { url: 'https://github.com/acme/widgets/pull/13', number: 13 };
const APP_COMMIT = '0b13b9acd49e31ec60f0d590347aabb8fd7c38b5';
const PLATFORM_COMMIT = '1c24cab0e5a5b1f2d3c4b5a6978877665544332';
const OPEN = { state: 'open', detail: 'open', ci: { status: 'success', failed: [] }, review: { status: 'approved', by: [] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] } };

function fakeRun({ reads = [], onRead = () => {} } = {}) {
  const step = monitorStep();
  const seen = { probes: 0, events: [] };
  const output = { pr_url: PR.url, pr_number: PR.number, conflict: false, ci_status: 'success' };
  const run = {
    ...transitions().methods,
    runId: 'run-341',
    wf: { steps: [step] },
    ctx: { inputs: { mode: 'remote', base_branch: 'main' }, steps: { ci: { output }, pr_open: { output } }, vars: {}, worktree_dir: '' },
    inputs: {},
    probeStats: {},
    abort: new AbortController(),
    machine: { transitionFault: () => {}, simulated: false },
    orchestrator: {},
    setStatus: () => {},
    emitEvent: (type, data) => seen.events.push({ type, ...data }),
    probe: async () => {
      seen.probes++;
      onRead(run, seen.probes);
      return reads.length ? reads.shift() : OPEN;
    },
    sendToAgent: async () => ({ text: '' }),
    requestApproval: async () => ({ answer: 'stop' }),
    runAction: async () => {},
    loopWait: async (s) => s.id,
    notePreexistingFailures: () => {},
    recordEvidence: () => {},
    saveScenarios: () => {},
    logDecisions: () => {},
  };
  return { run, step, seen };
}

// one monitor read per reads' entry (pollPrMonitor, no wait between them) until it ends → the step's output
async function monitorOutput(opts) {
  const { run, step } = fakeRun(opts);
  const st = {};
  let next = null;
  for (let i = 0; i < 5 && !next; i++) next = await run.pollPrMonitor(step, st, Date.now());
  return { next, output: st.output, status: run.endStatus?.status ?? 'success' };
}

// the development workflows that declare merged_commit and have a pr_monitor
const DEV_WORKFLOWS = ['chore', 'deps', 'feature', 'fix', 'perf', 'refactor', 'revert', 'security'];

// the workflow's declared outputs of a run whose pr_monitor ended with `monitor` (null: no monitor), with
// `localMerge` (ctx.local_merge) when it merged locally
function remoteOutputs(name, monitor, localMerge = null) {
  const wf = loadWorkflow(path.join(WORKFLOWS, `${name}.yaml`));
  const pr = { pr_url: PR.url, pr_number: PR.number, ci_status: 'success' };
  const steps = { develop: { output: { branch: 'fix/341-x' } }, ci: { output: pr }, pr_open: { output: pr }, ...(monitor ? { pr_monitor: { output: monitor } } : {}) };
  const run = {
    ...outputs.methods,
    wf,
    issues: [{ number: 341, url: 'https://github.com/acme/widgets/issues/341', title: 'x' }],
    ctx: { inputs: { mode: 'remote', base_branch: 'main' }, vars: {}, steps, ...(localMerge ? { local_merge: localMerge } : {}) },
    emitEvent: () => {},
  };
  return { out: run.computeOutputs(), outputDefs: wf.outputs };
}

test('#341 a PR merged from the app ends pr_monitor with the commit of the pr.merge event', async () => {
  const r = await monitorOutput({
    reads: [OPEN, { state: 'merged', detail: 'merged' }],
    onRead: (run, n) => { if (n === 1) run.prActedFromApp({ action: 'merge', merged: true, commit: APP_COMMIT, by: 'owner' }); },
  });
  assert.deepEqual([r.next, r.status, r.output?.state, r.output?.commit ?? null], ['end', 'success', 'merged', APP_COMMIT]);
});

test('#341 a PR merged on the platform ends pr_monitor with the platform\'s merge commit', async () => {
  const r = await monitorOutput({ reads: [OPEN, { state: 'merged', detail: 'merged', mergedCommit: PLATFORM_COMMIT }] });
  assert.deepEqual([r.next, r.status, r.output?.state, r.output?.commit ?? null], ['end', 'success', 'merged', PLATFORM_COMMIT]);
});

test('#341 a PR closed without merging ends pr_monitor with no commit', async () => {
  const r = await monitorOutput({ reads: [OPEN, { state: 'closed', detail: 'closed' }] });
  assert.deepEqual([r.next, r.status, r.output?.state, 'commit' in (r.output || {})], ['end', 'failed', 'closed', false]);
});

test('#341 fetchPrMonitor: a merged GitHub PR and a merged GitLab MR give their merge commit', async () => {
  const gh = { state: 'MERGED', isDraft: false, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN', statusCheckRollup: [], mergeCommit: { oid: PLATFORM_COMMIT } };
  const ghRead = await runPr.fetchPrMonitor({ url: PR.url }, { reader: async () => gh });
  const gl = { iid: 13, project_id: 7, state: 'merged', draft: false, merge_commit_sha: PLATFORM_COMMIT };
  const glRead = await runPr.fetchPrMonitor({ url: 'https://gitlab.com/acme/widgets/-/merge_requests/13' }, { reader: async () => gl });
  assert.deepEqual([ghRead.state, ghRead.mergedCommit ?? null, glRead.state, glRead.mergedCommit ?? null], ['merged', PLATFORM_COMMIT, 'merged', PLATFORM_COMMIT]);
});

test('#341 a remote feature/fix run whose PR merged: merged_commit is the PR\'s merge commit and sdlc-record starts with it and pr_url', () => {
  const sdlcInputs = loadWorkflow(path.join(WORKFLOWS, 'sdlc-record.yaml')).inputs;
  const then = defaultThen({ status: 'success', task: 'Plan: `docs/work/write-doc/plan.md`, step 2.', issues: [] });
  for (const name of ['feature', 'fix']) {
    const { out, outputDefs } = remoteOutputs(name, { state: 'merged', detail: 'merged', url: PR.url, commit: APP_COMMIT });
    assert.equal(out.merged_commit, APP_COMMIT, name);
    assert.equal(blockedReason({ status: 'success', outputs: out, outputDefs, mock: false }), '', name);
    const inputs = nextInputs(then, { outputs: out, inputs: {}, runId: 'run-341' }, sdlcInputs);
    assert.deepEqual([inputs.merged_commit, inputs.pr_url], [APP_COMMIT, PR.url], name);
  }
});

test('#341 merged_commit: the local merge\'s commit first, else the PR\'s merge commit, in every development workflow with a pr_monitor', () => {
  for (const name of DEV_WORKFLOWS) {
    assert.equal(remoteOutputs(name, { state: 'merged', detail: 'merged', url: PR.url, commit: PLATFORM_COMMIT }).out.merged_commit, PLATFORM_COMMIT, name);
    assert.equal(remoteOutputs(name, null, { commit: 'abc1234' }).out.merged_commit, 'abc1234', `${name}: local merge`);
    assert.equal(remoteOutputs(name, { state: 'merged', detail: 'merged', url: PR.url }).out.merged_commit || '', '', `${name}: no commit`);
  }
});

test('#341 a remote feature/fix run whose PR closed: merged_commit stays empty and the chain starts nothing', () => {
  for (const name of ['feature', 'fix']) {
    const { out, outputDefs } = remoteOutputs(name, { state: 'closed', detail: 'closed', url: PR.url });
    assert.equal(out.merged_commit || '', '', name);
    assert.notEqual(blockedReason({ status: 'failed', outputs: out, outputDefs, mock: false }), '', name);
    assert.notEqual(blockedReason({ status: 'success', outputs: out, outputDefs, mock: false }), '', name);
  }
});
