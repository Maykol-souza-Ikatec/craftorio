// #423 a run at a human gate holds no run slot while a person decides; the answer that sends it back to work waits
// for a free slot before the run goes on, an answer that only ends the run waits for none, a gate of the PR monitor
// keeps the run waiting for its merge (no slot), and a gate withdrawn by its merge check (another run merged) waits
// for a slot before its recovery route.
//
// Seams: requestApproval / resolveApproval / openGate / withdrawApproval (packages/engine/engine/run/gates.js) on a
// fake run; the service's slot is the fake `waitForSlot` (its call and its grant recorded), the recovery route the
// fake `recoverFromActionError` (another module's).
const test = require('node:test');
const assert = require('node:assert/strict');
const { methods: gates } = require('../../engine/run/gates');

function fakeRun(extra = {}) {
  const order = [];
  let grant;
  const granted = new Promise((resolve) => { grant = resolve; });
  const run = {
    ...gates,
    runId: 'run-423',
    ctx: { inputs: {}, vars: {}, steps: {}, feedback: [] },
    inputs: {},
    orchestrator: {},
    approvals: new Map(),
    nApproval: 0,
    gateWaits: {},
    issues: [],
    emitEvent: () => {},
    setStatus: () => {},
    syncGateClock: () => {},
    checkLimits: () => {},
    copyAttachments: () => [],
    worktreeHead: () => null,
    allowApprovedInstallScripts: () => {},
    waitForSlot: async () => { order.push('slot'); await granted; order.push('granted'); },
    ...extra,
  };
  return { run, order, grant };
}

const tick = () => new Promise((resolve) => { setTimeout(resolve, 20); });

const REVIEW = {
  id: 'review', type: 'human_approval', message: 'Approve the change?',
  transitions: [{ when: 'approved', goto: 'build' }, { when: 'rejected', goto: 'end' }],
};

// answers the gate, then records whether the run went on before the slot was granted
async function answer(f, step, value) {
  const pending = f.run.requestApproval(step).then((v) => { f.order.push(`answer:${v.answer}`); return v; });
  await tick();
  f.run.resolveApproval('a1', value);
  await tick();
  const beforeGrant = f.order.join(' ');
  f.grant();
  await pending;
  return { beforeGrant, after: f.order.join(' ') };
}

test('#423 a person approving a gate sends the run back to work only once a run slot is free', async () => {
  const f = fakeRun();
  const { beforeGrant, after } = await answer(f, REVIEW, true);
  assert.deepEqual([beforeGrant, after], ['slot', 'slot granted answer:true']);
});

test('#423 a reject that only ends the run goes on without waiting for a slot', async () => {
  const f = fakeRun();
  const { beforeGrant } = await answer(f, REVIEW, false);
  assert.equal(beforeGrant, 'answer:false');
});

test("#423 the answer to a gate of the PR monitor keeps the run waiting for its merge: no slot asked", async () => {
  const f = fakeRun({ prMonitor: 'pr_monitor' });
  const { beforeGrant } = await answer(f, { ...REVIEW, id: 'pr_monitor:fix_limit', raw: true, choices: [{ id: 'allow', label: 'Send' }, { id: 'stop', label: 'No more fixes' }] }, 'allow');
  assert.equal(beforeGrant, 'answer:allow');
});

test('#423 a gate withdrawn by its merge check waits for a free slot before its recovery route', async () => {
  const step = { ...REVIEW, id: 'approve_merge', check: { probe: 'pr_mergeable', on_fail: 'develop' } };
  const f = fakeRun({
    runCheck: async () => ({ state: 'passed', target: 'PR #9', detail: 'mergeable' }),
    mergeKey: () => 'acme/widgets',
    recoverFromActionError: async () => { f.order.push('recover'); return 'develop'; },
  });
  f.run.ctx.steps.approve_merge = { visits: 1, iteration: 0 };
  const pending = f.run.openGate(step, Date.now());
  await tick();
  f.run.withdrawApproval('a1', { state: 'conflict', target: 'PR #9', detail: 'conflicts with main' });
  await tick();
  const beforeGrant = f.order.join(' ');
  f.grant();
  const res = await pending;
  assert.deepEqual([beforeGrant, f.order.join(' '), res.recover], ['slot', 'slot granted recover', 'develop']);
});
