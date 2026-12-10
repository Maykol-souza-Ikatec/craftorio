// #548: a refactor run checks the issue's task list before it says success. Checked without a whole run of
// refactor.yaml (the whole mock runs are test/slow/run/refactor-task-check-548.slow.test.js).
// Acceptance tests written before the code: every workflow and module is loaded inside each test.
// Contract assumed by these tests (chosen here, the developer implements it):
// - the engine: a transition `goto: end` may carry `status: partial` (besides success, failed, cancelled); the
//   run then finishes with status `partial` and its `message:` as the error text.
// - packages/engine/engine/task-list.js `openTasks(text)`: the text of each open `- [ ]` item of a Markdown task
//   list (trimmed, in order); checked `- [x]` items are left out; [] for a text without one (or no text).
// - workflows/refactor.yaml: an agent step `task_check` before the final review (no path from build or
//   build_failed reaches `review` without it); its output `tasks` lists each task with `task`, `status`
//   (done | not_done | out_of_scope), `evidence` and `contradicts_pin` (boolean); every transition that ends the
//   run as partial keeps the issue open (`set: { issue_stays_open: ... }`, #467); the header explains the check.
// - packages/engine/domains/roadmap/roadmap-status.js withStatus: a partial run gives its item the status
//   `partial`, the run's error and its missing tasks as data (`missingTasks`).
require('../../domains/run').useRunComposition();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = process.env.CRAFTORIO_MOCK_DELAY_SCALE || '0.05';
process.env.CRAFTORIO_SIMULATION_ONLY = '1';

const root = path.join(__dirname, '..', '..', '..', '..');
const engine = () => require('../../engine/workflow');
const loadRefactor = () => engine().loadWorkflow(path.join(root, 'workflows', 'refactor.yaml'));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function writeTmp(t, yaml) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-check-548-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, yaml);
  return { dir, file };
}

// A one-step workflow that ends as partial when its agent reports missing tasks
const PARTIAL_WF = `
apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-partial-548 }
agents:
  a: { provider: claude, model: m }
steps:
  - id: check
    agent: a
    prompt: "check the tasks"
    output_schema:
      type: object
      required: [missing]
      properties:
        missing: { type: array, items: { type: string } }
    transitions:
      - when: "output.missing | length"
        goto: end
        status: partial
        message: "Tasks not done: {{ output.missing | join('; ') }}"
      - { when: "true", goto: end }
`;

async function runPartialWf(t, missing) {
  const { dir, file } = writeTmp(t, PARTIAL_WF);
  const run = new (engine().WorkflowRun)({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs') });
  run.sendToAgent = async () => ({ text: '```json\n' + JSON.stringify({ missing }) + '\n```' });
  const events = [];
  run.on('event', (e) => events.push(e));
  await run.start();
  return events.find((e) => e.type === 'workflow.finished');
}

// ---- the engine: a run may end as partial ----------------------------------------------------------

test('#548 loadWorkflow accepts `status: partial` on a transition that ends the run', (t) => {
  assert.doesNotThrow(() => engine().loadWorkflow(writeTmp(t, PARTIAL_WF).file));
});

test('#548 a run that takes a `status: partial` end finishes as partial, its message naming the missing task', async (t) => {
  const finished = await runPartialWf(t, ['Split the layer scan']);
  assert.equal(finished.status, 'partial', finished.error);
  assert.match(String(finished.error || ''), /Tasks not done: Split the layer scan/);
});

// ---- the task list of an issue body ------------------------------------------------------------------

test('#548 openTasks lists the open `- [ ]` items of a task list, in order, and leaves the checked ones out', () => {
  const { openTasks } = require('../../engine/task-list');
  const body = [
    'A refactor of the scan.',
    '',
    '## Tasks',
    '',
    '- [ ] **Rule**: layers.js reads the globals',
    '- [x] Pin the current behaviour',
    '- [ ] Split the scan   ',
    '- a plain bullet',
  ].join('\n');
  assert.deepEqual(openTasks(body), ['**Rule**: layers.js reads the globals', 'Split the scan']);
});

test('#548 openTasks gives no task for a body without a task list, or no body', () => {
  const { openTasks } = require('../../engine/task-list');
  assert.deepEqual(openTasks('Move app into its module.\n\n- a bullet\n- another'), []);
  assert.deepEqual(openTasks(''), []);
  assert.deepEqual(openTasks(undefined), []);
});

// ---- workflows/refactor.yaml ---------------------------------------------------------------------------

const targets = (step) => [
  ...(step.transitions || []).flatMap((tr) => [tr.goto, tr.on_error, tr.on_exhausted, tr.loop?.on_exhausted]),
  step.on_error, step.on_exhausted,
].filter((id) => typeof id === 'string');
// the steps reachable from `from`, never walking through `avoid`
function reachable(wf, from, avoid) {
  const byId = new Map(wf.steps.map((s) => [s.id, s]));
  const seen = new Set();
  const todo = [...targets(byId.get(from) || {})];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id) || !byId.has(id) || id === avoid) continue;
    seen.add(id);
    todo.push(...targets(byId.get(id)));
  }
  return seen;
}

test('#548 refactor.yaml: a task_check agent step reports each task as done, not done or out of scope, with its evidence', () => {
  const step = loadRefactor().steps.find((s) => s.id === 'task_check');
  assert.ok(step, 'a step task_check');
  assert.equal(typeof step.agent, 'string', 'task_check is an agent step');
  const item = step.output_schema?.properties?.tasks?.items?.properties || {};
  assert.deepEqual(
    [...(item.status?.enum || [])].sort(),
    ['done', 'not_done', 'out_of_scope'],
  );
  assert.deepEqual(
    ['task', 'evidence', 'contradicts_pin'].map((k) => k in item),
    [true, true, true],
  );
  assert.equal(item.contradicts_pin.type, 'boolean');
});

test('#548 refactor.yaml: the final review is reached only through task_check (from build and from build_failed)', () => {
  const wf = loadRefactor();
  assert.ok(wf.steps.some((s) => s.id === 'task_check'), 'a step task_check');
  assert.equal(reachable(wf, 'build').has('task_check'), true, 'build reaches task_check');
  assert.equal(reachable(wf, 'build', 'task_check').has('review'), false, 'build reaches review without task_check');
  assert.equal(reachable(wf, 'build_failed', 'task_check').has('review'), false, 'build_failed reaches review without task_check');
});

test('#548 refactor.yaml: a run can end as partial, and every partial end keeps the issue open', () => {
  const wf = loadRefactor();
  const partial = wf.steps.flatMap((s) => (s.transitions || []).filter((tr) => tr.status === 'partial').map((tr) => ({ step: s.id, tr })));
  assert.notEqual(partial.length, 0, 'a transition with status: partial');
  assert.deepEqual(
    partial.filter(({ tr }) => !tr.set?.issue_stays_open).map(({ step }) => step),
    [],
    'partial ends without set: { issue_stays_open }',
  );
});

test('#548 refactor.yaml: the header explains the task check and the partial outcome', () => {
  const text = read('workflows/refactor.yaml');
  const header = text.slice(0, text.indexOf('\napiVersion:'));
  assert.deepEqual(
    [/task_check/.test(header), /task list/i.test(header), /partial/i.test(header), /contract: change/.test(header), /feature\.yaml/.test(header)],
    [true, true, true, true, true],
  );
});

// ---- the roadmap item keeps the result and the missing tasks ----------------------------------------------

test('#548 a roadmap item whose run ended partial is partial, with the run\'s message and its missing tasks', () => {
  const { withStatus } = require('../../domains/roadmap/roadmap-status');
  const item = { id: 'item-240', workflow: 'refactor.yaml', number: 240, runId: 'r-240', status: 'planned' };
  const run = { status: 'partial', error: 'Tasks not done: Split the layer scan', missingTasks: ['Split the layer scan'] };
  const s = withStatus({ stages: [{ id: 's1', name: 'Refactor', items: [item] }] }, () => run).stages[0].items[0];
  assert.deepEqual(
    { status: s.status, error: s.error, missingTasks: s.missingTasks },
    { status: 'partial', error: 'Tasks not done: Split the layer scan', missingTasks: ['Split the layer scan'] },
  );
});
