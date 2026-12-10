// @ts-check
// #548 internals of the Refactor workflow's task check (the developer's own tests, beside the acceptance tests):
// - task-list.js tasksNotDone / tasksUnreported (an omitted task is never settled);
// - refactor.yaml's task_check transitions over a report: partial with or without the contract: change advice,
//   one more turn when the report leaves tasks out, then the task_check_incomplete gate;
// - roadmap-status.js withStatus and roadmap.js persisted: a derived item's missingTasks come from its current run only.
require('../../domains/run').useRunComposition();
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const TASKS = '## Tasks\n\n- [ ] Rule: layers.js reads the globals\n- [ ] Split the scan\n- [x] Old one';

test('#548 tasksNotDone keeps the not_done entries; tasksUnreported the open tasks not reported done or out of scope', () => {
  const { tasksNotDone, tasksUnreported } = require('../../engine/task-list');
  const report = [
    { task: 'Rule: layers.js reads the globals', status: 'not_done', evidence: 'pinned', contradicts_pin: true },
    { task: 'Split the scan', status: 'done', evidence: 'abc123', contradicts_pin: false },
  ];
  assert.deepEqual(tasksNotDone(report).map((t) => t.task), ['Rule: layers.js reads the globals']);
  assert.deepEqual(tasksNotDone(null), []);
  assert.deepEqual(tasksUnreported(report, TASKS), ['Rule: layers.js reads the globals']);
  assert.deepEqual(tasksUnreported([report[1]], TASKS), ['Rule: layers.js reads the globals']);
  assert.deepEqual(tasksUnreported([], TASKS), ['Rule: layers.js reads the globals', 'Split the scan']);
  assert.deepEqual(tasksUnreported(undefined, 'no list'), []);
});

function taskCheckRoute(tasks) {
  const { loadWorkflow } = require('../../engine/workflow');
  const { evalExpr, transitionEnd } = require('../../engine/run/templates');
  const wf = loadWorkflow(path.join(root, 'workflows', 'refactor.yaml'));
  const step = wf.steps.find((s) => s.id === 'task_check');
  const scope = { inputs: { task: TASKS }, output: { tasks }, steps: {}, vars: {} };
  const t = step.transitions.find((x) => evalExpr(x.when, scope));
  return { t, end: transitionEnd(t, 'task_check', t.goto, scope).endStatus };
}

test('#548 task_check: a not_done task the pin forbids ends partial with the advice; one it does not, without it', () => {
  const against = taskCheckRoute([{ task: 'Rule: layers.js reads the globals', status: 'not_done', evidence: 'pinned gap', contradicts_pin: true }, { task: 'Split the scan', status: 'done', evidence: 'x', contradicts_pin: false }]);
  assert.equal(against.end?.status, 'partial');
  assert.deepEqual(against.end?.missing_tasks, ['Rule: layers.js reads the globals']);
  assert.match(against.end?.message || '', /contract: change/);
  const plain = taskCheckRoute([{ task: 'Split the scan', status: 'not_done', evidence: 'missing', contradicts_pin: false }]);
  assert.equal(plain.end?.status, 'partial');
  assert.equal(/contract: change/.test(plain.end?.message || ''), false, plain.end?.message);
});

test('#548 task_check: a report that leaves a task out asks again, then the owner decides at task_check_incomplete', () => {
  const short = taskCheckRoute([{ task: 'Split the scan', status: 'done', evidence: 'x', contradicts_pin: false }]);
  assert.equal(short.t.goto, 'task_check');
  assert.equal(short.t.on_exhausted, 'task_check_incomplete');
  assert.equal(short.end, null);
  const full = taskCheckRoute([
    { task: 'Rule: layers.js reads the globals', status: 'out_of_scope', evidence: 'x', contradicts_pin: false },
    { task: 'Split the scan', status: 'done', evidence: 'x', contradicts_pin: false },
  ]);
  assert.equal(full.t.goto, 'review');
});

test('#548 a derived item drops a missingTasks its current run no longer gives; persisted never stores them on an open item', () => {
  const { withStatus } = require('../../domains/roadmap/roadmap-status');
  const { persisted } = require('../../domains/roadmap/roadmap');
  const item = { id: 'i1', issues: [240], status: 'planned', runId: 'r2', missingTasks: ['Old task'] };
  const merged = withStatus({ stages: [{ id: 's1', name: 'S', items: [item] }] }, () => ({ status: 'success', merged: true })).stages[0].items[0];
  assert.equal(merged.status, 'done');
  assert.equal('missingTasks' in merged, false);
  const partial = withStatus({ stages: [{ id: 's1', name: 'S', items: [item] }] }, () => ({ status: 'partial', error: 'e', missingTasks: ['New task'] })).stages[0].items[0];
  assert.deepEqual(partial.missingTasks, ['New task']);
  const stored = persisted({ stages: [{ id: 's1', name: 'S', items: [{ ...item, status: 'partial' }] }] }).stages[0].items[0];
  assert.equal('missingTasks' in stored, false);
  const parked = { ...item, status: 'partial', parked: { at: null, gate: null } };
  assert.deepEqual(persisted({ stages: [{ id: 's1', name: 'S', items: [parked] }] }).stages[0].items[0].missingTasks, ['Old task']);
});

test('#548 a partial run\'s notice says so in the interface language', () => {
  const { runNotice } = require('../../domains/workspace/notifications');
  const n = runNotice({ type: 'workflow.finished', status: 'partial', run_id: 'r1', error: 'Tasks not done: x' }, { workflow: 'refactor' });
  assert.equal(n?.event, 'partial');
  assert.match(n?.title || '', /tasks not done/);
});
