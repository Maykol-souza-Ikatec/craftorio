// #208 a run never waits for a pull/merge request that does not exist (fragments/pr-pipeline.yaml `pr_open` and
// `pr_monitor`, packages/engine/engine/run/transitions.js). Acceptance tests written before the code, on the engine's
// methods with a fake run (as pr-monitor-809.test.js): the PR is read through the fake `probe`.
//
// The interface these tests assume:
// - pr_open's output with an empty pr_url (the platform refused it: "No commits between main and <branch>", or any
//   other reason) never leads to pr_monitor: its transitions end the run ('end': "nothing to merge" when the branch
//   has nothing ahead of the base) or the step fails with its reason (a rejected promise whose message says why).
// - methods.pollPrMonitor(step, st) with no PR URL (neither ci's nor pr_open's) never answers null (wait and read
//   again): it ends ('end', with this.endStatus saying why) or fails with the reason, at once, reading nothing.
// - methods.runPrMonitor(step, st, t0) with no PR URL settles at once instead of sleeping between reads forever.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const transitions = () => require('../../engine/run/transitions');
const FRAGMENT = path.join(__dirname, '..', '..', '..', '..', 'fragments', 'pr-pipeline.yaml');
const stepOf = (id) => ({ ...(yaml.load(fs.readFileSync(FRAGMENT, 'utf8')).steps?.[id] || {}), id });

const REFUSED = { pr_url: '', pr_number: 0, conflict: false, detail: 'pull request create failed: GraphQL: No commits between main and security/cookie-0.7.0 (createPullRequest)' };
const NO_URL = { pr_url: '', pr_number: 0, conflict: false, detail: '' };
const OPENED = { pr_url: 'https://github.com/acme/widgets/pull/9', pr_number: 9, conflict: false, detail: '' };

// steps: the run's step outputs (ctx.steps), e.g. { pr_open: { output } }
function fakeRun({ steps = {}, inputs = {} } = {}) {
  const seen = { probes: [], events: [], agents: 0, gates: 0, actions: [] };
  const run = {
    ...transitions().methods,
    runId: 'run-208',
    wf: { steps: [stepOf('pr_open'), stepOf('stack_follow'), stepOf('pr_monitor')] },
    ctx: { inputs: { mode: 'remote', base_branch: 'main', ci: 'none', ...inputs }, steps, vars: {}, worktree_dir: '' },
    inputs: {},
    probeStats: {},
    abort: new AbortController(),
    machine: { transitionFault: () => {}, simulated: false },
    orchestrator: {},
    setStatus: () => {},
    emitEvent: (type, data) => seen.events.push({ type, ...data }),
    probe: async (args) => { seen.probes.push(args.target); return { state: 'open', detail: 'open' }; },
    sendToAgent: async () => { seen.agents++; return { text: '' }; },
    requestApproval: async () => { seen.gates++; return { answer: 'stop' }; },
    runAction: async (cmd) => { seen.actions.push(cmd); },
    loopWait: async (s) => s.id,
    notePreexistingFailures: () => {},
    recordEvidence: () => {},
    saveScenarios: () => {},
    logDecisions: () => {},
  };
  return { run, seen };
}

// a promise's outcome as a string: 'next:<id>' or 'error:<message>'
const outcome = (p) => p.then((n) => `next:${n}`, (e) => `error:${e?.message || e}`);

// what the run said about why it stopped: its end message, its errors and its events
const said = (run, seen, r) => `${r} ${run.endStatus?.message || ''} ${JSON.stringify(seen.events)}`;

test('#208 pr_open refused with "No commits between" (the branch equals the base) never goes to pr_monitor', async () => {
  const { run, seen } = fakeRun({ steps: { pr_open: { output: REFUSED } } });
  const step = stepOf('pr_open');
  const r = await outcome(run.finishStep(step, { visits: 1, iteration: 0, outputs: [] }, REFUSED, { ...run.ctx, output: REFUSED }, Date.now()));
  assert.notEqual(r, 'next:pr_monitor', said(run, seen, r));
  assert.notEqual(r, 'next:stack_follow', said(run, seen, r));
  assert.equal(r === 'next:end' || r.startsWith('error:'), true, `the run ends or the step fails: ${r}`);
});

test('#208 pr_open with an empty URL for any other reason fails or ends, never waits in pr_monitor', async () => {
  const { run, seen } = fakeRun({ steps: { pr_open: { output: NO_URL } } });
  const step = stepOf('pr_open');
  const r = await outcome(run.finishStep(step, { visits: 1, iteration: 0, outputs: [] }, NO_URL, { ...run.ctx, output: NO_URL }, Date.now()));
  assert.notEqual(r, 'next:pr_monitor', said(run, seen, r));
  assert.equal(r === 'next:end' || r.startsWith('error:'), true, `the run ends or the step fails: ${r}`);
  if (r === 'next:end') assert.equal(run.endStatus?.status, 'failed', `an empty URL with no reason is not a success: ${said(run, seen, r)}`);
});

test('#208 pr_open with a PR URL still goes on to pr_monitor', async () => {
  const { run } = fakeRun({ steps: { pr_open: { output: OPENED } } });
  const step = stepOf('pr_open');
  const r = await outcome(run.finishStep(step, { visits: 1, iteration: 0, outputs: [] }, OPENED, { ...run.ctx, output: OPENED }, Date.now()));
  assert.equal(r, 'next:pr_monitor');
});

test('#208 pr_monitor with no PR URL ends or fails at once with the reason, reading nothing and calling no agent', async () => {
  const { run, seen } = fakeRun({ steps: { pr_open: { output: NO_URL } } });
  const r = await outcome(run.pollPrMonitor(stepOf('pr_monitor'), {}));
  assert.notEqual(r, 'next:null', `no wait for a PR that does not exist: ${said(run, seen, r)}`);
  assert.deepEqual([seen.probes.length, seen.agents, seen.gates, seen.actions.length], [0, 0, 0, 0]);
  if (r === 'next:end') assert.match(String(run.endStatus?.message || ''), /\S/, 'the run says why it ended');
  else assert.match(r, /^error:.*\S/, 'the step fails with its reason');
});

test('#208 runPrMonitor with no PR URL settles within a second instead of sleeping between reads', async () => {
  const { run, seen } = fakeRun({ steps: { pr_open: { output: NO_URL } } });
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve('still waiting'), 1000); });
  const r = await Promise.race([outcome(run.runPrMonitor(stepOf('pr_monitor'), {}, Date.now())), late]);
  clearTimeout(timer);
  // the run stops waiting (cleanup when the wait was endless)
  run.abort.abort();
  if (run.prMonitorWake) run.prMonitorWake.abort();
  assert.notEqual(r, 'still waiting', said(run, seen, r));
  assert.notEqual(r, 'next:null');
});
