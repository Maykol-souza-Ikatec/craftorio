// #366 Write doc: the draft comes out already reviewed. Whole simulated runs of workflows/write-doc.yaml
// (mock provider, no worktree): after the writer's draft (one writer, and the Arena mode's `compete`
// then `draft`) the `review` step runs at once, BEFORE the human_edit gate `edit`, so the first pause
// of the run is the edit gate with the reviewer's verdict already in the run. At the edit gate the
// person may still request edits (requestEdit), then:
// - `review_again` (assumed choice id, "Review again" / "Revisar de novo") runs the reviewer once more
//   and comes back to the edit gate;
// - `accept` (assumed choice id, the sign-off: Accept intent / Sign off spec / Accept plan) goes on to the
//   sign-off / merge path WITHOUT running the reviewer again (an `approval` gate after it is allowed, and
//   answered accept here).
// The runs are driven by hand (gates answered from the events), each stopped at the end of its test.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
const { root, until } = require('../../engine-helpers');

const FILE = path.join(root, 'workflows', 'write-doc.yaml');

function startRun(t, inputs = {}) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'proj-366-'));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-366-'));
  t.after(() => {
    fs.rmSync(project, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
  });
  const run = new WorkflowRun({
    file: FILE,
    inputs: { project_path: project, item: '2026-12-06-export-csv', document: 'intent', ...inputs },
    mock: true, runsDir,
  });
  const events = [];
  run.on('event', (ev) => events.push(ev));
  let done = false;
  const started = run.start().finally(() => { done = true; });
  t.after(async () => { if (!done) { run.stop(); await started.catch(() => {}); } });
  return { run, events, started, isDone: () => done };
}

const gates = (events, stepId) => events.filter((e) => e.type === 'approval.requested' && (!stepId || e.step_id === stepId));
const visits = (events, stepId) => events.filter((e) => e.type === 'step.started' && e.step_id === stepId).length;
const transitions = (events) => events.filter((e) => e.type === 'step.transition').map((e) => `${e.from}>${e.to}`);
const choiceIds = (gate) => (gate?.choices || []).map((c) => (typeof c === 'string' ? c : c.id));
const reviewOutputs = (events) => events.filter((e) => e.type === 'step.finished' && e.step_id === 'review' && e.output);

// waits for the n-th gate of the run (any step) and returns it, or fails naming where the run is
async function nthGate(events, n, isDone) {
  await until(() => gates(events).length >= n || isDone(), 30000);
  const g = gates(events)[n - 1];
  assert.ok(g, `no gate #${n}; the run ended: ${transitions(events).join(', ')}`);
  return g;
}

test.describe('#366 write-doc: the draft reaches the editor reviewed', { concurrency: true }, () => {
  test('#366 one writer: the review runs right after the draft, and the first gate is the edit gate with the verdict', async (t) => {
    const { events, isDone } = startRun(t);
    const first = await nthGate(events, 1, isDone);
    assert.equal(first.step_id, 'edit', `first gate at ${first.step_id}`);
    const walk = transitions(events);
    assert.equal(walk.includes('draft>review'), true, walk.join(', '));
    assert.equal(walk.includes('review>edit'), true, walk.join(', '));
    assert.equal(walk.includes('draft>edit'), false, walk.join(', '));
    const [review] = reviewOutputs(events);
    assert.ok(review, `no review output before the edit gate: ${walk.join(', ')}`);
    assert.equal(typeof review.output.score, 'number');
    assert.equal(typeof review.output.summary, 'string');
    assert.equal(Array.isArray(review.output.notes), true);
    assert.equal(visits(events, 'review'), 1);
  });

  test('#366 Arena mode (two writers): compete, then draft, then the review, before the edit gate', async (t) => {
    const { events, isDone } = startRun(t, { writers: '2' });
    const first = await nthGate(events, 1, isDone);
    assert.equal(first.step_id, 'edit', `first gate at ${first.step_id}`);
    const walk = transitions(events);
    assert.deepEqual(['compete>draft', 'draft>review', 'review>edit'].filter((x) => !walk.includes(x)), [], walk.join(', '));
    assert.equal(reviewOutputs(events).length, 1, walk.join(', '));
  });

  test('#366 at the edit gate a request still works, and review_again runs the reviewer once more then comes back to the edit gate', async (t) => {
    const { run, events, isDone } = startRun(t);
    const first = await nthGate(events, 1, isDone);
    assert.equal(first.step_id, 'edit', `first gate at ${first.step_id}`);
    assert.equal(choiceIds(first).includes('review_again'), true, `edit gate choices: ${choiceIds(first).join(', ')}`);

    await run.requestEdit(first.approval_id, 'Shorten the problem to one sentence.');
    assert.deepEqual(run.pendingGates().map((g) => g.step_id), ['edit']);

    assert.equal(run.resolveApproval(first.approval_id, 'review_again', 'user'), true);
    const second = await nthGate(events, 2, isDone);
    assert.equal(second.step_id, 'edit', `second gate at ${second.step_id}`);
    assert.equal(visits(events, 'review'), 2);
    assert.equal(reviewOutputs(events).length, 2);
    const walk = transitions(events);
    assert.equal(walk.filter((x) => x === 'edit>review').length, 1, walk.join(', '));
    assert.equal(walk.filter((x) => x === 'review>edit').length, 2, walk.join(', '));
  });

  test('#366 accept at the edit gate after a request signs off without running the reviewer again', async (t) => {
    const { run, events, started, isDone } = startRun(t);
    const first = await nthGate(events, 1, isDone);
    assert.equal(first.step_id, 'edit', `first gate at ${first.step_id}`);
    assert.equal(choiceIds(first).includes('accept'), true, `edit gate choices: ${choiceIds(first).join(', ')}`);

    await run.requestEdit(first.approval_id, 'Add an open question about the file encoding.');
    assert.equal(run.resolveApproval(first.approval_id, 'accept', 'user'), true);
    // an approval (sign-off) gate after the edit is allowed: answered accept
    const onGate = (ev) => {
      if (ev.type === 'approval.requested' && ev.step_id === 'approval') setImmediate(() => run.resolveApproval(ev.approval_id, 'accept', 'user'));
    };
    run.on('event', onGate);
    const later = gates(events).slice(1).find((g) => g.step_id === 'approval');
    if (later) run.resolveApproval(later.approval_id, 'accept', 'user');
    await started;

    const finished = events.find((e) => e.type === 'workflow.finished');
    assert.equal(finished?.status, 'success', transitions(events).join(', '));
    assert.equal(visits(events, 'review'), 1, transitions(events).join(', '));
    assert.equal(transitions(events).includes('edit>review'), false, transitions(events).join(', '));
    assert.deepEqual(gates(events).map((g) => g.step_id).filter((s) => s === 'edit'), ['edit']);
  });
});
