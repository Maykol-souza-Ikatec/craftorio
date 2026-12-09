// #288: whole mock runs of a workflow that carries a breaking change (refactor.yaml, one of feature, fix, refactor,
// deps and ci, which share fragments/breaking-pipeline.yaml): marked breaking, the run writes migration notes and
// stops at the human gate `breaking_gate` with them before it lands, and the run records that it is breaking
// (summary.json `breaking` and workflow.started `breaking`, what the run screens show); not marked, it never visits those steps. The cheaper
// checks are in test/breaking-change-288.test.js. Tests first: the workflow is loaded inside each run.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../../engine/workflow');
const { Recorder } = require('../../../engine/recorder');
process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', '..', 'workflows', 'refactor.yaml');
const LANDING = ['resolve_merge', 'push_main', 'ci', 'pr_open', 'merge'];
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

// a repository on main with one production file and one test, the run's branch checked out with the pinned test
// the mock test writer reports (as refactor-workflow-355.slow.test.js does)
function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breaking-repo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(dir, 'test', 'app.test.js'), "require('node:test');\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'switch', '-q', '-c', 'feat');
  fs.writeFileSync(path.join(dir, '(simulated) tests_added'), "require('node:test');\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'pin the behaviour');
  return dir;
}

// a mock run recorded as the app records it; every gate approved (its first choice), the gate messages kept
async function runRefactor(t, inputs = {}) {
  const repo = makeRepo(t);
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'breaking-runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({
    file: WORKFLOW,
    inputs: { task: 'Rename the public run API', target: 'src/app.js', repo_path: repo, ...inputs },
    mock: true,
    runsDir,
    mockSequences: { verdict: ['approved'], suite: { green_check: ['pass'], suite: ['pass'] } },
  });
  const rec = new Recorder(run.runDir, run.wf.observability?.capture?.redact);
  const events = [];
  const gates = [];
  run.on('event', (ev) => {
    rec.write(ev);
    events.push(ev);
    if (ev.type === 'approval.requested') {
      gates.push({ step: ev.step_id, message: String(ev.message || '') });
      const choices = ev.choices || [];
      setImmediate(() => run.resolveApproval(ev.approval_id, choices.length ? choices[0].id : true, 'user'));
    }
  });
  await run.start();
  const visited = events.filter((e) => e.type === 'step.transition').flatMap((e) => [e.from, e.to]).filter((id, i, a) => id !== a[i - 1]);
  const summaryFile = path.join(run.runDir, 'summary.json');
  const summary = fs.existsSync(summaryFile) ? JSON.parse(fs.readFileSync(summaryFile, 'utf8')) : {};
  return { run, events, gates, visited, summary, finished: events.find((e) => e.type === 'workflow.finished') };
}

test('#288 a breaking refactor run writes migration notes and stops at the breaking gate with them before it lands', { timeout: 120000 }, async (t) => {
  const { run, events, gates, visited, summary, finished } = await runRefactor(t, { breaking: true });
  assert.equal(finished?.status, 'success', finished?.error);
  const notesAt = visited.indexOf('migration_notes');
  const gateAt = visited.indexOf('breaking_gate');
  const landedAt = visited.findIndex((id) => LANDING.includes(id));
  assert.deepEqual([notesAt >= 0, gateAt > notesAt, landedAt < 0 || landedAt > gateAt], [true, true, true], `visited: ${visited.join(' > ')}`);
  const notes = String(run.ctx.steps.migration_notes?.output?.migration_notes || '');
  const gate = gates.find((g) => g.step === 'breaking_gate');
  assert.equal(notes !== '' && Boolean(gate) && gate.message.includes(notes), true, `gate message: ${gate?.message.slice(0, 200)}`);
  assert.equal(summary.breaking, true);
  // workflow.started records it too: the run screen of a live or replayed run reads it there (app.js runInfo)
  assert.equal(events.find((e) => e.type === 'workflow.started')?.breaking, true);
});

test('#288 a refactor run not marked breaking never writes migration notes nor stops at the breaking gate', { timeout: 120000 }, async (t) => {
  const { events, visited, gates, summary, finished } = await runRefactor(t);
  assert.equal(finished?.status, 'success', finished?.error);
  const started = events.find((e) => e.type === 'workflow.started');
  assert.deepEqual(
    [visited.includes('migration_notes'), visited.includes('breaking_gate'), gates.some((g) => g.step === 'breaking_gate'), Boolean(summary.breaking), Boolean(started?.breaking)],
    [false, false, false, false, false],
  );
});
