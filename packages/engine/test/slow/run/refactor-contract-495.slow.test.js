// #495: whole mock runs of the Refactor workflow, one per contract kind (`contract` input): keep (a moved test is
// refused, as before), move (a real move of a test file passes; an assertion change is refused with a message that
// says what `move` allows), change (a test-writer step migrates the callers' tests after the developer, and the
// developer still may not edit tests). The cheaper checks are in test/refactor-contract-495.test.js.
// Acceptance tests written before the code: the workflow is loaded inside each run.
// Assumed: the developer's step keeps the id `refactor`; the migration is a step of agent test_writer other than
// pin_behaviour.
require('../../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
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
const APP_TEST = "const assert = require('node:assert/strict');\nconst app = require('../src/app');\nrequire('node:test')('app', () => assert.equal(app, 1));\n";

function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refactor-contract-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(dir, 'test', 'app.test.js'), APP_TEST);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'switch', '-q', '-c', 'feat');
  fs.writeFileSync(path.join(dir, PINNED), "require('node:test');\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'pin the behaviour');
  return dir;
}

// the developer's move: src/app.js → src/app/index.js, its test next to it with the require path updated
function moveApp(repo) {
  fs.mkdirSync(path.join(repo, 'src', 'app'));
  git(repo, 'mv', 'src/app.js', 'src/app/index.js');
  git(repo, 'mv', 'test/app.test.js', 'src/app/app.test.js');
  fs.writeFileSync(path.join(repo, 'src', 'app', 'app.test.js'), APP_TEST.replace("'../src/app'", "'./index'"));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'refactor: move app into its module');
}
function editAssertion(repo) {
  fs.writeFileSync(path.join(repo, 'test', 'app.test.js'), APP_TEST.replace('assert.equal(app, 1)', 'assert.ok(app)'));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'refactor: loosen the test');
}
function undoLast(repo) {
  git(repo, 'revert', '--no-edit', 'HEAD');
}

async function runRefactor(t, { contract, onTurn }) {
  const { WorkflowRun, loadWorkflow } = require('../../../engine/workflow');
  const { Recorder } = require('../../../engine/recorder');
  const repo = makeRepo(t);
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'refactor-contract-runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({
    file: WORKFLOW,
    inputs: { task: 'Move app into its module', target: 'src/app.js', repo_path: repo, ...(contract ? { contract } : {}) },
    mock: true,
    runsDir,
    mockSequences: { verdict: ['approved'], suite: { green_check: ['pass'], suite: ['pass'] } },
  });
  const rec = new Recorder(run.runDir, run.wf.observability?.capture?.redact);
  const events = [];
  let turn = 0;
  run.on('event', (ev) => {
    rec.write(ev);
    events.push(ev);
    if (ev.type === 'approval.requested') {
      const choices = ev.choices || [];
      setImmediate(() => run.resolveApproval(ev.approval_id, choices.length ? choices[0].id : true, 'user'));
    }
    if (ev.type === 'session.message_sent' && ev.step_id === 'refactor' && onTurn) onTurn(repo, ++turn);
  });
  await run.start();
  const transitions = events.filter((e) => e.type === 'step.transition').map((e) => `${e.from}>${e.to}`);
  const visited = transitions.map((x) => x.split('>')[0]);
  const migration = loadWorkflow(WORKFLOW).steps.filter((s) => s.agent === 'test_writer' && s.id !== 'pin_behaviour').map((s) => s.id);
  return {
    events,
    transitions,
    visited,
    migrated: visited.filter((id) => migration.includes(id)),
    refused: events.filter((e) => e.type === 'tests.refused' && e.step_id === 'refactor'),
    prompts: events.filter((e) => e.type === 'session.message_sent' && e.step_id === 'refactor').map((e) => String(e.prompt || '')),
    finished: events.find((e) => e.type === 'workflow.finished'),
  };
}

test('#495 keep (the default): a refactor turn that moves a test file is refused, as before', { timeout: 120000 }, async (t) => {
  const { refused, migrated, finished } = await runRefactor(t, {
    onTurn(repo, n) {
      if (n === 1) moveApp(repo);
      if (n === 2) undoLast(repo);
    },
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(refused.map((e) => e.files.length > 0), [true]);
  assert.deepEqual(migrated, []);
});

test('#495 move: a refactor turn that moves a test file next to its module (require path updated) passes', { timeout: 120000 }, async (t) => {
  const { refused, migrated, finished } = await runRefactor(t, {
    contract: 'move',
    onTurn(repo, n) {
      if (n === 1) moveApp(repo);
    },
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(refused.map((e) => e.files), []);
  assert.deepEqual(migrated, []);
});

test('#495 move: a turn that changes an assertion is refused, and the message says what move allows', { timeout: 120000 }, async (t) => {
  const { refused, prompts, finished } = await runRefactor(t, {
    contract: 'move',
    onTurn(repo, n) {
      if (n === 1) editAssertion(repo);
      if (n === 2) undoLast(repo);
    },
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(refused.map((e) => e.files), [['test/app.test.js']]);
  // the refusal part of the second prompt (the task itself already says "Move")
  const full = prompts[1] || '';
  const second = full.slice(Math.max(0, full.indexOf('refused your last turn')));
  assert.deepEqual(
    [/\bmove\b/i.test(second), /require/.test(second), /import/.test(second)],
    [true, true, true],
    second.slice(-1200),
  );
});

test('#495 change: the test writer migrates the callers\' tests after the developer, who still may not edit tests', { timeout: 120000 }, async (t) => {
  const { refused, migrated, visited, transitions, finished } = await runRefactor(t, {
    contract: 'change',
    onTurn(repo, n) {
      if (n === 1) editAssertion(repo);
      if (n === 2) undoLast(repo);
    },
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(refused.length, 1, 'the developer\'s test edit is refused in change too');
  assert.notDeepEqual(migrated, [], `a migration step in ${transitions.join(', ')}`);
  const at = visited.indexOf(migrated[0]);
  assert.deepEqual(
    [visited.lastIndexOf('refactor', at) >= 0, visited.indexOf('suite', at) > at],
    [true, true],
    transitions.join(', '),
  );
});
