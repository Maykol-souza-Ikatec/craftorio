// #212 (acceptance tests, written before the code): one context-limit gate per run. A WorkflowRun
// built and never started; contextGate(stepId) is called the way a run calls it before each agent
// turn (the developer's step id, the on-call supervisor's `<step>:supervisor`, another agent's), and the
// owner answers through resolveApproval, as the gate card does.
// What these tests pin down:
//   - a run past max_total_context shows exactly one `:context_limit` gate, however many agent turns
//     start while it waits: a later caller waits on the same answer (one approval.requested);
//   - Continue on it releases every waiter; Stop cancels the run (every waiter rejects with Cancelled);
//   - an old run already holding two open context gates is released by Continue on either one;
//   - nothing else is answered for the owner: another gate stays open.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');

const FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-context-gate-212 }
providers:
  claude: { type: claude-code, command: claude, args: ["-p", "--model", "{{ model }}"] }
orchestrator:
  limits:
    max_total_context: 60M
agents:
  dev: { provider: claude, model: claude-opus-5-5, session: ephemeral }
steps:
  - id: develop
    agent: dev
    prompt: "Implement it."
`;

function newRun(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-context-gate-212-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, FIXTURE);
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [] });
  run.orchestrator = { id: 'orchestrator' };
  run.startedAt = Date.now();
  const events = [];
  run.on('event', (ev) => events.push(ev));
  // what the run's agents read so far: 60.4M of its 60M limit (the owner's run of the issue)
  // (an id the run never gives a session it opens: s1, s2, …)
  run.sessions.set('earlier', { id: 'earlier', agent: 'dev', costUsd: 0, tokens: { input: 0, output: 0, cache_read: 60400000, cache_write: 0 } });
  return { run, events };
}

const tick = () => new Promise((r) => setTimeout(r, 20));

// a caller's promise → { state: 'pending' | 'resolved' | 'rejected', error }
function watch(p) {
  const w = { state: 'pending', error: '', value: null };
  w.done = p.then((v) => { w.state = 'resolved'; w.value = v; }, (e) => { w.state = 'rejected'; w.error = String(e?.message || e); });
  return w;
}

// waits for the callers to settle, at most `ms` (a caller still waiting stays 'pending' for the assertions)
function settle(waiters, ms = 2000) {
  let timer;
  const deadline = new Promise((r) => { timer = setTimeout(r, ms); });
  return Promise.race([Promise.all(waiters.map((w) => w.done)), deadline]).finally(() => clearTimeout(timer));
}

// waits until `cond()` holds, at most `ms` (the assertions that follow say what did not happen)
async function until(cond, ms = 5000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
}

// the steps whose agent turn got its model's answer
const received = (events) => events.filter((e) => e.type === 'session.message_received').map((e) => e.step_id);

const contextGates = (run) => run.pendingGates().filter((g) => /:context_limit$/.test(g.step_id));
const asked = (events) => events.filter((e) => e.type === 'approval.requested' && /:context_limit$/.test(e.step_id || '')).map((e) => e.step_id);

// leaves nothing waiting when a test fails half way
function cleanup(run, waiters) {
  for (const g of run.pendingGates()) run.resolveApproval(g.approval_id, 'continue');
  return settle(waiters);
}

test('#212 the supervisor\'s turn starting while the developer\'s context gate waits opens no second gate, and Continue resumes the developer', async (t) => {
  const { run, events } = newRun(t);
  const dev = watch(run.contextGate('develop'));
  await tick();
  const sup = watch(run.contextGate('develop:supervisor'));
  await tick();
  try {
    assert.equal(contextGates(run).length, 1, 'one context-limit question');
    assert.deepEqual(asked(events), ['develop:context_limit'], 'one approval.requested');
    assert.equal(dev.state, 'pending');
    assert.equal(sup.state, 'pending', 'the supervisor waits on the same answer (or is not gated)');

    run.resolveApproval(contextGates(run)[0].approval_id, 'continue');
    await settle([dev, sup]);
    assert.equal(dev.state, 'resolved', `the developer's turn goes on (${dev.error})`);
    assert.equal(sup.state, 'resolved', `the supervisor's turn goes on (${sup.error})`);
    assert.equal(run.pendingGates().length, 0, 'no gate left open: the run is not waiting for the owner');
    assert.equal(run.abort.signal.aborted, false);
  } finally {
    await cleanup(run, [dev, sup]);
  }
});

test('#212 any number of agent turns (developer, supervisor, oracle) share one context gate, and one Continue releases them all', async (t) => {
  const { run, events } = newRun(t);
  const waiters = [];
  try {
    for (const id of ['develop', 'develop:supervisor', 'oracle', 'develop:supervisor']) {
      waiters.push(watch(run.contextGate(id)));
      await tick();
    }
    assert.equal(contextGates(run).length, 1);
    assert.equal(asked(events).length, 1);
    run.resolveApproval(contextGates(run)[0].approval_id, 'continue');
    await settle(waiters);
    assert.deepEqual(waiters.map((w) => w.state), ['resolved', 'resolved', 'resolved', 'resolved']);
    assert.equal(run.pendingGates().length, 0);
    // the allowance went up by one block: the next turn at the same usage is not paused again
    const next = watch(run.contextGate('develop'));
    await tick();
    assert.equal(contextGates(run).length, 0, 'no new gate under the raised allowance');
    await settle([next]);
    assert.equal(next.state, 'resolved');
    assert.equal(asked(events).length, 1);
    waiters.push(next);
  } finally {
    await cleanup(run, waiters);
  }
});

test('#212 Stop on the shared context gate cancels the run: every waiting turn ends with Cancelled', async (t) => {
  const { run, events } = newRun(t);
  const dev = watch(run.contextGate('develop'));
  await tick();
  const sup = watch(run.contextGate('develop:supervisor'));
  await tick();
  try {
    assert.equal(contextGates(run).length, 1);
    run.resolveApproval(contextGates(run)[0].approval_id, 'stop');
    await settle([dev, sup]);
    assert.equal(dev.state, 'rejected');
    assert.match(dev.error, /Cancelled/);
    assert.equal(sup.state, 'rejected');
    assert.match(sup.error, /Cancelled/);
    assert.equal(run.abort.signal.aborted, true, 'the run is stopped (cancelled)');
    assert.equal(run.pendingGates().length, 0);
    assert.equal(asked(events).length, 1);
  } finally {
    await cleanup(run, [dev, sup]);
  }
});

// An old run: its developer's gate (a1, from contextGate) and a second context gate the supervisor's
// turn opened before the fix (a2), both open, plus a review gate that is not a context gate.
async function oldRun(t) {
  const { run, events } = newRun(t);
  const dev = watch(run.contextGate('develop'));
  await tick();
  // the supervisor's copy as the code before the fix handled it: Stop (or no Continue) stops the run
  const sup = watch(run.requestApproval({
    id: 'develop:supervisor:context_limit', raw: true, message: 'Paused: past its context limit.',
    choices: [{ id: 'continue', label: 'Continue' }, { id: 'stop', label: 'Stop the run' }],
  }).then((r) => {
    if (r.answer !== 'continue') { run.stop(); throw new Error('Cancelled'); }
    return r;
  }));
  const review = watch(run.requestApproval({ id: 'review', raw: true, message: 'Approve the change?' }));
  await tick();
  const ids = Object.fromEntries(run.pendingGates().map((g) => [g.step_id, g.approval_id]));
  assert.ok(ids['develop:context_limit'] && ids['develop:supervisor:context_limit'] && ids.review, `three gates open: ${Object.keys(ids)}`);
  return { run, events, dev, sup, review, ids };
}

test('#212 an old run holding two open context gates: Continue on the supervisor\'s copy releases the developer, and the review gate stays open', async (t) => {
  const { run, dev, sup, review, ids } = await oldRun(t);
  try {
    run.resolveApproval(ids['develop:supervisor:context_limit'], 'continue');
    await settle([dev, sup]);
    assert.equal(dev.state, 'resolved', `the developer's turn goes on (${dev.error})`);
    assert.equal(sup.state, 'resolved');
    assert.deepEqual(contextGates(run).map((g) => g.step_id), [], 'no context gate left open');
    await tick();
    assert.equal(review.state, 'pending', 'a gate that is not a context gate is never answered for the owner');
    assert.deepEqual(run.pendingGates().map((g) => g.step_id), ['review']);
  } finally {
    await cleanup(run, [dev, sup, review]);
  }
});

test('#212 an old run holding two open context gates: Continue on the developer\'s gate releases the supervisor\'s copy too', async (t) => {
  const { run, dev, sup, review, ids } = await oldRun(t);
  try {
    run.resolveApproval(ids['develop:context_limit'], 'continue');
    await settle([dev, sup]);
    assert.equal(dev.state, 'resolved', `the developer's turn goes on (${dev.error})`);
    assert.equal(sup.state, 'resolved', `the duplicate is covered by the owner's Continue (${sup.error})`);
    assert.equal(sup.value?.answer, 'continue');
    assert.deepEqual(contextGates(run).map((g) => g.step_id), []);
    await tick();
    assert.equal(review.state, 'pending');
    assert.deepEqual(run.pendingGates().map((g) => g.step_id), ['review']);
  } finally {
    await cleanup(run, [dev, sup, review]);
  }
});

test('#212 the closed copy is recorded as a duplicate covered by the owner\'s answer: one resolution by the owner, one by the duplicate rule', async (t) => {
  const { run, events, dev, sup, review, ids } = await oldRun(t);
  try {
    run.resolveApproval(ids['develop:supervisor:context_limit'], 'continue');
    await settle([dev, sup]);
    const resolved = events.filter((e) => e.type === 'approval.resolved')
      .map((e) => ({ step_id: e.step_id, by: e.by, choice: e.choice, covered_by: e.covered_by || null }));
    assert.deepEqual(resolved, [
      { step_id: 'develop:supervisor:context_limit', by: 'user', choice: 'continue', covered_by: null },
      { step_id: 'develop:context_limit', by: 'duplicate', choice: 'continue', covered_by: ids['develop:supervisor:context_limit'] },
    ]);
  } finally {
    await cleanup(run, [dev, sup, review]);
  }
});

test('#212 an old run holding two open context gates: Stop on either copy cancels the run, the other copy is never taken as Continue', async (t) => {
  for (const answered of ['develop:context_limit', 'develop:supervisor:context_limit']) {
    const { run, events, dev, sup, review, ids } = await oldRun(t);
    try {
      run.resolveApproval(ids[answered], 'stop');
      await settle([dev, sup]);
      assert.equal(dev.state, 'rejected', `${answered}: the developer's turn ends`);
      assert.match(dev.error, /Cancelled/);
      assert.notEqual(sup.value?.answer, 'continue', `${answered}: the supervisor's copy is not answered Continue`);
      assert.equal(run.abort.signal.aborted, true, `${answered}: the run is stopped`);
      assert.equal(events.some((e) => e.type === 'approval.resolved' && e.by === 'duplicate'), false, `${answered}: no copy closed as a duplicate`);
    } finally {
      await cleanup(run, [dev, sup, review]);
    }
  }
});

// The real path: two agent turns through sendToAgent (the developer's, then the on-call supervisor's
// `<step>:supervisor` turn) with the mock provider; the gate opens before the first turn's model call.
test('#212 through real agent turns: the supervisor\'s turn while the developer waits opens no second gate, and Continue lets both turns run', async (t) => {
  const { run, events } = newRun(t);
  const turn = (stepId, prompt) => watch(run.sendToAgent('dev', prompt, { stepId, hint: { stepId, visit: 1 } }));
  const dev = turn('develop', 'Implement it.');
  await until(() => contextGates(run).length === 1);
  const sup = turn('develop:supervisor', 'Explain why the run waits.');
  await until(() => events.some((e) => e.type === 'session.message_sent' && e.step_id === 'develop:supervisor'));
  await tick();
  try {
    assert.deepEqual(asked(events), ['develop:context_limit'], 'one approval.requested');
    assert.equal(received(events).length, 0, 'no turn ran past the gate');
    run.resolveApproval(contextGates(run)[0].approval_id, 'continue');
    await settle([dev, sup], 20000);
    assert.equal(dev.state, 'resolved', `the developer's turn ran (${dev.error})`);
    assert.equal(sup.state, 'resolved', `the supervisor's turn ran (${sup.error})`);
    assert.deepEqual(received(events).sort(), ['develop', 'develop:supervisor']);
    assert.equal(run.pendingGates().length, 0);
    assert.equal(asked(events).length, 1);
  } finally {
    await cleanup(run, [dev, sup]);
  }
});
