// #548: whole mock runs of the Refactor workflow (Local mode) and its task check: a run with a task the developer
// left undone ends partial and names it (and, when the task contradicts what pin_behaviour pinned, suggests
// `contract: change` or feature.yaml with the task's text); a run whose tasks are all done ends
// success as today; a task without a task list skips the check and says so. The cheaper checks are in
// test/run-kernel/refactor-task-check-548.test.js.
// Acceptance tests written before the code: the workflow is loaded inside each run.
// Assumed: the task list is read from the run's task (inputs.task, the issue's body); the check is the agent
// step `task_check`, its output `tasks: [{ task, status: done | not_done | out_of_scope, evidence, contradicts_pin }]`
// (the mock reports one entry per open task its prompt lists, packages/engine/engine/mock-tasks.js, their `status`
// and `contradicts_pin` from mockSequences); the finished event carries `missing_tasks` (the text of
// each task not done) and the end message names them. The issue left open is checked on the workflow
// (test/run-kernel/refactor-task-check-548.test.js): the mock commits nothing, so no closing line shows here.
require('../../../domains/run').useRunComposition();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', '..', 'workflows', 'refactor.yaml');
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const PINNED = '(simulated) tests_added';
const ISSUE ='https://github.com/o/r/issues/240';

const WITH_TASKS = [
  'Check the front layers.',
  '',
  '## Tasks',
  '',
  '- [ ] **Rule**: layers.js reads the globals',
  '- [ ] Split the scan',
].join('\n');
const WITHOUT_TASKS = 'Move app into its module.';

function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-check-548-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  git(dir, 'remote', 'add', 'origin', 'https://github.com/o/r.git');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'module.exports = 1;\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  // the simulated test writer's pinned test (its mock `tests_added`), so green_check finds it
  fs.writeFileSync(path.join(dir, PINNED), "require('node:test');\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'pin the behaviour');
  return dir;
}

async function runRefactor(t, { task, sequences = {} }) {
  const { WorkflowRun } = require('../../../engine/workflow');
  const repo = makeRepo(t);
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-check-548-runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({
    file: WORKFLOW,
    inputs: { task, issue: ISSUE, target: 'src/app.js', repo_path: repo, mode: 'local' },
    mock: true,
    runsDir,
    mockSequences: { verdict: ['approved'], suite: { green_check: ['pass'], suite: ['pass'] }, ...sequences },
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') {
      const choices = ev.choices || [];
      setImmediate(() => run.resolveApproval(ev.approval_id, choices.length ? choices[0].id : true, 'user'));
    }
  });
  await run.start();
  const checked = events.filter((e) => e.type === 'step.finished' && e.step_id === 'task_check' && e.output);
  return {
    events,
    transitions: events.filter((e) => e.type === 'step.transition').map((e) => `${e.from}>${e.to}`),
    started: events.filter((e) => e.type === 'step.started').map((e) => e.step_id),
    check: checked.length ? checked[checked.length - 1].output : null,
    finished: events.find((e) => e.type === 'workflow.finished'),
  };
}

test('#548 a task the developer left undone (against the pinned behaviour) ends the run partial, naming it and suggesting contract: change or feature.yaml', { timeout: 180000 }, async (t) => {
  const { check, finished, transitions } = await runRefactor(t, { task: WITH_TASKS, sequences: { status: ['not_done'], contradicts_pin: [true] } });
  assert.ok(check, `task_check ran: ${transitions.slice(-12).join(', ')}`);
  const missing = check.tasks.filter((x) => x.status === 'not_done').map((x) => x.task);
  assert.notDeepEqual(missing, []);
  assert.equal(finished.status, 'partial', finished.error);
  const message = String(finished.error || '');
  assert.deepEqual(
    [missing.every((m) => message.includes(m)), message.includes('contract: change'), message.includes('feature.yaml')],
    [true, true, true],
    message,
  );
  assert.deepEqual(finished.missing_tasks, missing);
});

test('#548 a task left undone that the pin does not forbid ends partial without suggesting another workflow', { timeout: 180000 }, async (t) => {
  const { finished, check, transitions } = await runRefactor(t, { task: WITH_TASKS, sequences: { status: ['not_done'], contradicts_pin: [false] } });
  assert.ok(check, `task_check ran: ${transitions.slice(-12).join(', ')}`);
  assert.equal(finished.status, 'partial', finished.error);
  assert.equal(String(finished.error || '').includes('contract: change'), false, String(finished.error));
});

test('#548 a run whose tasks are all done ends success, as today', { timeout: 180000 }, async (t) => {
  const { finished, check, transitions, started } = await runRefactor(t, { task: WITH_TASKS, sequences: { status: ['done'], contradicts_pin: [false] } });
  assert.ok(check, `task_check ran: ${transitions.slice(-12).join(', ')}`);
  // the harness answers any gate with its first choice: a complete check never asks again nor stops at a gate
  assert.deepEqual(
    { checks: started.filter((id) => id === 'task_check').length, gate: started.includes('task_check_incomplete') },
    { checks: 1, gate: false },
    transitions.join(', '),
  );
  assert.deepEqual(check.tasks.map((x) => x.task), ['**Rule**: layers.js reads the globals', 'Split the scan']);
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(finished.missing_tasks || [], []);
});

test('#548 a task without a task list skips the check, says so, and ends success', { timeout: 180000 }, async (t) => {
  const { finished, started, events } = await runRefactor(t, { task: WITHOUT_TASKS, sequences: { status: ['not_done'] } });
  assert.equal(started.includes('task_check'), false, 'task_check never starts');
  assert.equal(finished.status, 'success', finished.error);
  const said = events.filter((e) => e.type !== 'session.message_sent' && /no task list/i.test(JSON.stringify(e)));
  assert.notEqual(said.length, 0, 'an event says the task list is missing');
});
