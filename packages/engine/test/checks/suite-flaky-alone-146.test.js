// #146: a test that failed only under the full suite's load reruns alone once before the round is
// counted red (packages/engine/engine/suite-step.js runSuite; the e2e step is a `type: suite` step
// that goes through the same runSuite, workflows/feature.yaml `id: e2e`).
// - After a round, each file that failed (not timed out: that is #396) reruns alone once.
// - A file that passes alone is "flaky under load": it leaves `failures` (so no test_failed gate by
//   itself) and is listed in `out.flaky`, one entry per file, with both results:
//   `{ file, failures: [the round's failures of that file], alone: { status: 'pass', ... } }`.
//   suiteMessage(out) (what the gate message and the Supervisor read) names it "flaky under load".
// - A file that fails alone too stays a failure, as today.
// - E2E: a failed scenario reruns alone once with `--grep` its tag (not the round's whole grep).
// runSuite runs with a stubbed `run` (the child-process boundary): no real process is spawned. No
// `base` is given, so every extra command after the round is a rerun alone on the branch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { runSuite, suiteMessage } = require('../../engine/suite-step');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const FILES = {
  'src/a.js': 'module.exports = 1;\n',
  'test/a.test.js': "require('node:test');\nrequire('../src/a.js');\n",
  'test/load.test.js': "require('node:test');\n",
  'test/broken.test.js': "require('node:test');\n",
  'features/backlog.feature': 'Feature: Backlog\n',
};

function setup(t) {
  const cwd = tmp(t, 'suite-146-branch-');
  git(cwd, 'init', '-q');
  for (const [f, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.join(cwd, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(cwd, f), text);
  }
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'branch');
  return { cwd, runDir: tmp(t, 'suite-146-run-') };
}

const failureText = (file, name) => `✖ failing tests:\n\ntest at ${file}:3:1\n✖ ${name} (1ms)\n  Error: ${name} broke\n\n`;
const TEST_FILE = /test\/[\w.-]+\.test\.js/g;

// The unit suite: the round (a command naming no test file) fails `failing`; a command naming test
// files is a rerun alone, each named file passing or failing as `alone[file]` says.
function fakeUnitRun({ failing, alone }) {
  const calls = [];
  const run = async ({ command, logFile }) => {
    const files = String(command).match(TEST_FILE) || [];
    calls.push({ command, files });
    if (!files.length) {
      fs.appendFileSync(logFile, `${failing.map((f) => failureText(f, `${path.basename(f)} test`)).join('')}ℹ pass 3\nℹ fail ${failing.length}\n`);
      return { code: 1, timedOut: false, error: null };
    }
    const red = files.filter((f) => alone[f] === 'fail');
    fs.appendFileSync(logFile, `${red.map((f) => failureText(f, `${path.basename(f)} test`)).join('')}ℹ pass ${files.length - red.length}\nℹ fail ${red.length}\n`);
    return { code: red.length ? 1 : 0, timedOut: false, error: null };
  };
  return { run, calls };
}

async function unitSuite(t, { failing, alone }) {
  const s = setup(t);
  const { run, calls } = fakeUnitRun({ failing, alone });
  const out = await runSuite({
    command: 'npm test', cwd: s.cwd, runDir: s.runDir, round: 1, run,
    timeoutMs: 30e3, changedFiles: () => ['src/a.js'],
  });
  return { out, calls };
}

const rerunsOf = (calls, file) => calls.filter((c) => c.files.length === 1 && c.files[0] === file);
const flakyFiles = (out) => (Array.isArray(out.flaky) ? out.flaky.map((f) => f.file) : []);
const json = (v) => JSON.stringify(v);

// ---------------------------------------------------------------------------
// Unit suite
// ---------------------------------------------------------------------------

test('#146 a file that fails in the round and passes alone is reported flaky under load, not a failure: the round is not red', async (t) => {
  const { out, calls } = await unitSuite(t, { failing: ['test/load.test.js'], alone: { 'test/load.test.js': 'pass' } });
  assert.equal(rerunsOf(calls, 'test/load.test.js').length, 1, `the failed file reruns alone once: ${json(calls.map((c) => c.command))}`);
  assert.equal(out.failures.some((f) => f.file === 'test/load.test.js'), false, `the flaky file is not a failure of the change: ${json(out.failures)}`);
  assert.equal(out.status, 'pass', 'a round whose only failures pass alone opens no test_failed gate by itself');
  assert.deepEqual(flakyFiles(out), ['test/load.test.js']);
  const entry = out.flaky[0];
  assert.ok(Array.isArray(entry.failures) && entry.failures.some((f) => f.test === 'load.test.js test'), `the entry keeps the round's failure: ${json(entry)}`);
  assert.equal(entry.alone && entry.alone.status, 'pass', `the entry keeps the result alone: ${json(entry)}`);
  assert.match(suiteMessage(out), /flaky under load/i, `the suite message (gate message, Supervisor) names it: ${suiteMessage(out)}`);
  assert.match(suiteMessage(out), /test\/load\.test\.js/);
});

test('#146 a file that fails in the round and fails alone too is still a failure, as today, and is not flaky', async (t) => {
  const { out, calls } = await unitSuite(t, { failing: ['test/broken.test.js'], alone: { 'test/broken.test.js': 'fail' } });
  assert.equal(rerunsOf(calls, 'test/broken.test.js').length, 1, `the failed file reruns alone exactly once: ${json(calls.map((c) => c.command))}`);
  assert.equal(out.status, 'fail');
  assert.ok(out.failures.some((f) => f.file === 'test/broken.test.js' && f.test === 'broken.test.js test'), `the failure is kept: ${json(out.failures)}`);
  assert.deepEqual(flakyFiles(out), []);
});

test('#146 a round with one flaky file and one real failure stays red on the real one and still reports the flaky one', async (t) => {
  const { out, calls } = await unitSuite(t, {
    failing: ['test/load.test.js', 'test/broken.test.js'],
    alone: { 'test/load.test.js': 'pass', 'test/broken.test.js': 'fail' },
  });
  assert.equal(rerunsOf(calls, 'test/load.test.js').length, 1);
  assert.equal(rerunsOf(calls, 'test/broken.test.js').length, 1);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.failures.map((f) => f.file).filter((f) => f !== '(unrecognized failure)'), ['test/broken.test.js']);
  assert.deepEqual(flakyFiles(out), ['test/load.test.js']);
  const message = suiteMessage(out);
  assert.match(message, /flaky under load/i, `the gate message shows the flaky file next to the real failure: ${message}`);
  assert.match(message, /test\/load\.test\.js/);
  assert.match(message, /test\/broken\.test\.js/);
});

test('#146 a green round reruns nothing and reports no flaky file', async (t) => {
  const s = setup(t);
  const calls = [];
  const run = async ({ command, logFile }) => {
    calls.push(command);
    fs.appendFileSync(logFile, 'ℹ pass 3\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null };
  };
  const out = await runSuite({ command: 'npm test', cwd: s.cwd, runDir: s.runDir, round: 1, run, timeoutMs: 30e3, changedFiles: () => ['src/a.js'] });
  assert.equal(out.status, 'pass');
  assert.equal(calls.length, 1);
  assert.deepEqual(flakyFiles(out), []);
});

// ---------------------------------------------------------------------------
// E2E (Playwright through playwright-bdd): a failed scenario reruns alone with --grep its tag
// ---------------------------------------------------------------------------

const E2E_COMMAND = 'npm run test:e2e -- --grep "@issue-146(?![0-9])|@smoke"';
const scenarioFailure = [
  '  1) [chromium] › .features-gen/features/backlog.feature.spec.js:7:7 › Backlog › Kanban board @issue-223 ',
  '',
  '    Error: Test timeout of 180000ms exceeded.',
  '',
  '  1 failed',
  '  3 passed',
  '',
].join('\n');

// The first command is the round; every later one is a rerun alone, which passes or fails as `alone` says.
function fakeE2eRun({ alone }) {
  const calls = [];
  const run = async ({ command, logFile }) => {
    calls.push(String(command));
    if (calls.length === 1 || alone === 'fail') {
      fs.appendFileSync(logFile, scenarioFailure);
      return { code: 1, timedOut: false, error: null };
    }
    fs.appendFileSync(logFile, '  1 passed (15.0s)\n');
    return { code: 0, timedOut: false, error: null };
  };
  return { run, calls };
}

async function e2eSuite(t, { alone }) {
  const s = setup(t);
  const { run, calls } = fakeE2eRun({ alone });
  const out = await runSuite({
    command: E2E_COMMAND, cwd: s.cwd, runDir: s.runDir, round: 1, run, logName: 'e2e-1', stepId: 'e2e',
    timeoutMs: 30 * 60e3, changedFiles: () => ['src/a.js'],
  });
  return { out, calls };
}

test('#146 E2E: a scenario that fails in the round reruns alone once with --grep its tag; passing alone it is flaky under load, not a failure', async (t) => {
  const { out, calls } = await e2eSuite(t, { alone: 'pass' });
  const reruns = calls.slice(1);
  assert.equal(reruns.length, 1, `one rerun alone: ${json(calls)}`);
  assert.match(reruns[0], /--grep/, `the rerun selects the scenario with --grep: ${reruns[0]}`);
  assert.match(reruns[0], /@issue-223/, `the rerun greps the scenario's tag: ${reruns[0]}`);
  assert.doesNotMatch(reruns[0], /@smoke/, `the rerun runs that scenario alone, not the round's whole selection: ${reruns[0]}`);
  assert.equal(out.status, 'pass', `no test_failed gate by itself: ${json(out.failures)}`);
  assert.equal(out.failures.some((f) => f.file === 'features/backlog.feature'), false);
  assert.deepEqual(flakyFiles(out), ['features/backlog.feature']);
  assert.equal(out.flaky[0].alone && out.flaky[0].alone.status, 'pass', `both results are kept: ${json(out.flaky[0])}`);
  assert.ok(Array.isArray(out.flaky[0].failures) && out.flaky[0].failures.length >= 1, `the round's failure is kept: ${json(out.flaky[0])}`);
  assert.match(suiteMessage(out), /flaky under load/i);
});

test('#146 E2E: a scenario that fails alone too is still a failure, as today', async (t) => {
  const { out, calls } = await e2eSuite(t, { alone: 'fail' });
  assert.equal(calls.length, 2, `the scenario reruns alone exactly once: ${json(calls)}`);
  assert.equal(out.status, 'fail');
  assert.ok(out.failures.some((f) => f.file === 'features/backlog.feature'), `the failure is kept: ${json(out.failures)}`);
  assert.deepEqual(flakyFiles(out), []);
});
