// #234 (acceptance tests written before the code): after ANY red `scope: affected` suite round (a round of
// the affected files, not only a whole-suite round as #553 had it), the next round selects only the files
// that failed plus the files the commits since that round reach; its selection's log names both lists.
// #521: a green selection is the run's gate (no pre-merge whole suite after it); a red round that has no file
// list (the runner crashed: "(unrecognized failure)") reruns as today (the changes since the run's base);
// a fix commit that touches a hub widens the selection by the hub's own reach only.
// Seams (as test/suite-one-whole-per-run-553.test.js): WorkflowRun.prototype.suiteRound on a small run
// state whose machine is the real one (machine-actions.js: the real affected-tests selection over a real
// git repository) and runs the real runSuite with a stubbed child-process boundary (`run`): nothing spawned.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const suiteStep = require('../../engine/suite-step');
const machineActions = require('../../engine/machine-actions');
const { WorkflowRun } = require('../../engine/workflow');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-234-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const tmp = (t, prefix = 'suite-234-') => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

// the machine-wide locks folder in a temp folder (a whole-suite round takes the suite slot of #455 there)
function machineFolder(t) {
  const root = tmp(t, 'suite-234-machine-');
  const saved = {};
  for (const k of ['TEMP', 'TMP', 'TMPDIR', 'CRAFTORIO_LOCKS_DIR']) saved[k] = process.env[k];
  process.env.TEMP = root;
  process.env.TMP = root;
  process.env.TMPDIR = root;
  process.env.CRAFTORIO_LOCKS_DIR = path.join(root, 'craftorio', 'locks');
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
}

// A project with two modules (src/x.js, src/z.js), each with its test, a test of its own
// (test/c.test.js) and a hub (src/hub.js) four tests import. The run's branch changes src/x.js and
// src/z.js, so its first round selects test/x.test.js and test/z.test.js. #521: eight unrelated test files
// (test/f/) keep the selections below "most of the suite" (more than half: the whole suite).
function repo(t) {
  const dir = tmp(t, 'suite-234-repo-');
  const write = (f, text) => { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  write('package.json', JSON.stringify({ name: 'p', scripts: { test: 'node --test' } }));
  write('src/x.js', 'module.exports = 1;\n');
  write('src/z.js', 'module.exports = 1;\n');
  write('src/hub.js', 'module.exports = 1;\n');
  write('test/x.test.js', "require('../src/x');\n");
  write('test/z.test.js', "require('../src/z');\n");
  write('test/c.test.js', "require('node:test');\n");
  for (const n of [1, 2, 3, 4]) write(`test/h${n}.test.js`, "require('../src/hub');\n");
  for (let i = 0; i < 8; i++) write(`test/f/f${i}.test.js`, "require('node:test');\n");
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'run-branch');
  const commit = (f, text, msg = `change ${f}`) => { write(f, text); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', msg); };
  commit('src/x.js', 'module.exports = 2;\n');
  commit('src/z.js', 'module.exports = 2;\n');
  const remove = (f, msg = `remove ${f}`) => { git(dir, 'rm', '-q', f); git(dir, 'commit', '-q', '-m', msg); };
  return { dir, commit, remove, write };
}

const TEST_PATH = /test\/[\w./-]+\.js/g;

// The stubbed suite command. `failing`: the test files that fail now; a whole run (no file on the
// command, no list) runs them all (WHOLE_TESTS tests), a focused run only those it selects (one test
// per file). `opts.crashNext`: the next run (focused or whole) exits 1 with no failing test in its log
// (a runner crash: no file list). `opts.timeoutNext`: the next run times out. `failingVia`: a failing
// test declared in a helper (helper file → the test file that loads it): it fails, named at the
// helper, whenever its loader runs. Each call is recorded with the files it ran (null: the whole suite).
const WHOLE_TESTS = 1000;
function fakeSuite() {
  const failing = new Set();
  const failingVia = new Map();
  const calls = [];
  const opts = { crashNext: false, timeoutNext: false };
  const run = async ({ command, env, logFile }) => {
    const listFile = env?.CRAFTORIO_TEST_FILES;
    const listed = listFile ? fs.readFileSync(path.resolve(listFile), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    const named = String(command).match(TEST_PATH) || [];
    const files = listed.length || named.length ? [...new Set([...listed, ...named])].sort() : null;
    calls.push({ command, files });
    if (opts.crashNext) {
      opts.crashNext = false;
      if (logFile) fs.appendFileSync(logFile, 'Error: the worker crashed\n');
      return { code: 1, timedOut: false, error: null };
    }
    if (opts.timeoutNext) {
      opts.timeoutNext = false;
      if (logFile) fs.appendFileSync(logFile, 'ℹ tests 1\nℹ pass 1\nℹ fail 0\n');
      return { code: null, timedOut: true, error: null };
    }
    const red = [...failing].filter((f) => !files || files.includes(f));
    for (const [helper, loader] of failingVia) if (!files || files.includes(loader) || files.includes(helper)) red.push(helper);
    const blocks = red.map((f) => `test at ${f}:3:1\n✖ ${path.basename(f)} breaks (1ms)\n  Error: it broke\n`).join('\n');
    const total = files ? files.length : WHOLE_TESTS;
    if (logFile) fs.appendFileSync(logFile, `${red.length ? `✖ failing tests:\n\n${blocks}\n` : ''}ℹ tests ${total}\nℹ pass ${total - red.length}\nℹ fail ${red.length}\n`);
    return { code: red.length ? 1 : 0, timedOut: false, error: null };
  };
  return { run, calls, failing, failingVia, opts, wholeRuns: () => calls.filter((c) => c.files === null).length };
}

// the suite step of the local workflows; the base check is off (its failures stay this run's)
const STEP = { id: 'suite', type: 'suite', command: 'npm test', scope: 'affected', base_check: false };

function engineRun(t, worktree) {
  const runDir = path.join(tmp(t, 'suite-234-run-'), 'runs', 'run-234');
  fs.mkdirSync(runDir, { recursive: true });
  const events = [];
  const suite = fakeSuite();
  const state = Object.create(WorkflowRun.prototype);
  Object.assign(state, {
    mock: false,
    mockSequences: {},
    machine: {
      ...machineActions.real(),
      simulated: false,
      runSuite: (opts) => suiteStep.runSuite({ ...opts, run: suite.run }),
      noteFailingOnMain: () => {},
      confirmedOnMain: () => [],
    },
    runDir,
    runId: 'run-234',
    worktree: { repo: worktree, base: 'main' },
    ctx: { worktree_dir: worktree, steps: {} },
    abort: new AbortController(),
    preexisting: [],
    suiteRuns: { engine: 0 },
    suiteFailedFiles: [],
    fullSuitePassed: false,
    watchMemory: () => ({ stop() {} }),
    emitEvent: (type, data) => events.push({ type, ...data }),
  });
  const outputs = [];
  // one round of the step; its output is kept for the next round, as the engine does
  const round = async () => {
    const visits = outputs.length + 1;
    const before = events.length;
    const out = await state.suiteRound(STEP, { visits, outputs: [...outputs] }, { execution: visits, reruns: 0, stopped: [] });
    outputs.push(out);
    // the round's log lines (strings only)
    out.logLines = events.slice(before).filter((e) => e.type === 'log').map((e) => String(e.message || ''));
    return out;
  };
  return { state, events, suite, runDir, round };
}

const lastCall = (suite) => suite.calls[suite.calls.length - 1];
const shape = (suite) => JSON.stringify(suite.calls.map((c) => (c.files ? c.files : 'whole')));

test('#234 after a red affected round, the next round runs only the failed files and the files the commits since that round reach', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  // round 1: the affected files (x and z) run, test/x.test.js fails: no whole suite
  suite.failing.add('test/x.test.js');
  const one = await round();
  assert.equal(one.status, 'fail', one.message);
  assert.equal(one.scope, 'files');
  assert.deepEqual(lastCall(suite).files, ['test/x.test.js', 'test/z.test.js'], 'round 1 ran the affected files');
  assert.equal(suite.wholeRuns(), 0, 'no whole suite after a red affected round');

  // round 2: a commit touches test/c.test.js only; test/x.test.js is still red
  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  const before = suite.calls.length;
  const two = await round();
  assert.equal(two.status, 'fail', two.message);
  assert.equal(two.scope, 'files');
  assert.equal(suite.calls.length - before, 1, `one command in round 2: ${shape(suite)}`);
  const files = lastCall(suite).files || [];
  assert.ok(files.includes('test/x.test.js'), `the file that failed runs again: ${files}`);
  assert.ok(files.includes('test/c.test.js'), `the file the commit since round 1 reaches runs: ${files}`);
  assert.equal(files.includes('test/z.test.js'), false, `a file that passed in round 1 and no later commit reaches does not run again: ${files}`);
  assert.deepEqual([...files].sort(), ['test/c.test.js', 'test/x.test.js'], 'exactly the failed file plus the newly affected one');
  assert.equal(suite.wholeRuns(), 0, 'still no whole suite');
});

test('#234 the narrowed selection is measured from the latest red round, round after round', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  // round 2: a commit reaches test/c.test.js; x still red
  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  const two = await round();
  assert.equal(two.status, 'fail', two.message);

  // round 3: a commit reaches the hub; c (passed in round 2, untouched since) does not run again
  r.commit('src/hub.js', 'module.exports = 2;\n');
  const three = await round();
  assert.equal(three.status, 'fail', three.message);
  const files = [...(lastCall(suite).files || [])].sort();
  assert.deepEqual(files, ['test/h1.test.js', 'test/h2.test.js', 'test/h3.test.js', 'test/h4.test.js', 'test/x.test.js'], `round 3: the failed file plus the reach of the commits since round 2: ${shape(suite)}`);
});

test('#234 the selection\'s log after a red round names the failed files and the newly affected files, and the round it counts from', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  const two = await round();
  const said = `${two.selection?.why || ''}\n${two.logLines.join('\n')}`;
  assert.match(said, /test\/x\.test\.js[^\n]*fail/i, `the log names the failed file as failed: ${said}`);
  assert.match(said, /test\/c\.test\.js/, `the log names the newly affected file: ${said}`);
  assert.match(said, /round 1/, `the log says the changes count from round 1: ${said}`);
  assert.equal(/test\/z\.test\.js/.test(said), false, `the log does not list a file that is not selected: ${said}`);
});

test('#234 a fix commit that touches a hub widens the selection by the hub\'s own reach only', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  r.commit('src/hub.js', 'module.exports = 2;\n');
  const two = await round();
  assert.equal(two.scope, 'files', 'a hub is not a shared root: the round stays filtered');
  assert.equal(suite.wholeRuns(), 0, `no whole suite: ${shape(suite)}`);
  const files = [...(lastCall(suite).files || [])].sort();
  assert.deepEqual(files, ['test/h1.test.js', 'test/h2.test.js', 'test/h3.test.js', 'test/h4.test.js', 'test/x.test.js'], 'the failed file plus the tests the hub reaches, not the files that passed before');
});

test('#234 #521 a green narrowed round after a red affected round is the run\'s gate, with no whole suite', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, runDir, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  assert.equal(suite.wholeRuns(), 0);

  // round 2: the fix of src/x.js; the narrowed files pass and stand as the round's result
  suite.failing.delete('test/x.test.js');
  r.commit('src/x.js', 'module.exports = 3;\n');
  const two = await round();
  assert.equal(two.status, 'pass', two.message);
  assert.equal(two.scope, 'files', 'the round\'s result is the narrowed files');
  assert.equal(suite.wholeRuns(), 0, `no whole suite before the merge: ${shape(suite)}`);
  assert.equal(fs.existsSync(path.join(runDir, 'logs', 'suite-2-full.log')), false, 'no suite-2-full.log');
  const narrowed = lastCall(suite).files || [];
  assert.equal(narrowed.includes('test/z.test.js'), false, `the files were narrowed: ${narrowed}`);

  // round 3: another green change; still no whole suite
  r.commit('src/z.js', 'module.exports = 3;\n');
  const three = await round();
  assert.equal(three.status, 'pass', three.message);
  assert.equal(three.scope, 'files');
  assert.equal(suite.wholeRuns(), 0, `no whole suite in the run: ${shape(suite)}`);
});

test('#234 a red round with no file list (the runner crashed) is followed by a round selected as today, from the run\'s base', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  suite.opts.crashNext = true;
  const one = await round();
  assert.notEqual(one.status, 'pass', one.message);
  assert.equal(suite.wholeRuns(), 0);

  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  const before = suite.calls.length;
  const two = await round();
  // the round's first command: its affected files (the whole suite may follow them before the merge)
  const files = suite.calls[before]?.files || [];
  assert.ok(files.includes('test/x.test.js'), `the changes since the base still select x: ${shape(suite)}`);
  assert.ok(files.includes('test/z.test.js'), `the changes since the base still select z: ${shape(suite)}`);
  assert.ok(files.includes('test/c.test.js'), `the new commit's file runs: ${shape(suite)}`);
  assert.equal(two.status, 'pass', two.message);
});

test('#234 a red narrowed round newer than the run\'s red whole suite is the one the next round counts from', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  // round 1: a shared root (package.json) runs the whole suite (#521), which fails on test/c.test.js
  r.commit('package.json', JSON.stringify({ name: 'p', version: '1.0.1', scripts: { test: 'node --test' } }));
  suite.failing.add('test/c.test.js');
  const one = await round();
  assert.equal(one.status, 'fail', one.message);
  assert.equal(suite.wholeRuns(), 1);

  // round 2: a commit reaches test/z.test.js; c still red (a narrowed red round)
  r.commit('src/z.js', 'module.exports = 4;\n');
  const two = await round();
  assert.equal(two.status, 'fail', two.message);
  assert.equal(two.scope, 'files');

  // round 3: a commit reaches the hub; z (passed in round 2, untouched since) does not run again
  r.commit('src/hub.js', 'module.exports = 2;\n');
  const three = await round();
  assert.equal(three.status, 'fail', three.message);
  assert.equal(three.scope, 'files');
  const files = [...(lastCall(suite).files || [])].sort();
  assert.deepEqual(files, ['test/c.test.js', 'test/h1.test.js', 'test/h2.test.js', 'test/h3.test.js', 'test/h4.test.js'], `round 3 counts from round 2: ${shape(suite)}`);
  assert.match(three.selection?.why || '', /round 2/, `the why names round 2: ${three.selection?.why}`);
  assert.equal(suite.wholeRuns(), 1, `the whole suite does not run again: ${shape(suite)}`);
});

test('#234 a red round that timed out does not narrow the next round: it selects as before, from the run\'s base', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  // round 1: a red narrowable round (x fails)
  suite.failing.add('test/x.test.js');
  await round();
  // round 2: it times out
  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  suite.opts.timeoutNext = true;
  const two = await round();
  assert.notEqual(two.status, 'pass', two.message);

  // round 3: the selection comes from the base again (z, which no commit since round 1 reaches, is back)
  r.commit('src/hub.js', 'module.exports = 2;\n');
  const before = suite.calls.length;
  await round();
  const files = suite.calls[before]?.files || [];
  for (const f of ['test/x.test.js', 'test/z.test.js', 'test/c.test.js', 'test/h1.test.js']) {
    assert.ok(files.includes(f), `${f} runs, as before #234: ${shape(suite)}`);
  }
});

test('#234 #521 a failed test file the fix commit deletes leaves the selection, and no whole suite runs before the merge', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, runDir, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  suite.failing.delete('test/x.test.js');
  r.remove('test/x.test.js');
  const before = suite.calls.length;
  const two = await round();
  const first = suite.calls[before]?.files || [];
  assert.equal(first.includes('test/x.test.js'), false, `the deleted file is not selected: ${shape(suite)}`);
  assert.equal(first.includes('test/z.test.js'), false, `nor a file that passed before: ${shape(suite)}`);
  assert.equal(two.status, 'pass', two.message);
  assert.equal(suite.wholeRuns(), 0, `no whole suite before the merge: ${shape(suite)}`);
  assert.equal(fs.existsSync(path.join(runDir, 'logs', 'suite-2-full.log')), false, 'no suite-2-full.log');
});

test('#234 with more than five selected files, the selection\'s log still names the file that failed', async (t) => {
  machineFolder(t);
  const r = repo(t);
  const { suite, round } = engineRun(t, r.dir);

  suite.failing.add('test/x.test.js');
  await round();
  // c and the hub's four tests: six files with x, x sorted last
  r.commit('test/c.test.js', "require('node:test');\n// touched\n");
  r.commit('src/hub.js', 'module.exports = 2;\n');
  const two = await round();
  assert.equal((lastCall(suite).files || []).length, 6, `six files selected: ${shape(suite)}`);
  // the selection's own log line (the first of the round), not the command line that lists every file
  const said = two.logLines[0] || '';
  assert.match(said, /test\/x\.test\.js/, `the selection's log names the failed file: ${said}`);
});

test('#234 a failure named at a helper (not a selectable test file) after the whole suite ran: the next round does not pass without running it again', { todo: 'fails on main too (#553: a failed file that is not a test file is dropped from the selection); a follow-up for the owner' }, async (t) => {
  machineFolder(t);
  const r = repo(t);
  r.commit('test/support/helper.js', "module.exports = () => {};\n");
  r.commit('package.json', JSON.stringify({ name: 'p', version: '1.0.1', scripts: { test: 'node --test' } }));
  const { suite, round } = engineRun(t, r.dir);

  // round 1: a shared root runs the whole suite (#521); it fails in a test declared in the helper (loaded by c)
  suite.failingVia.set('test/support/helper.js', 'test/c.test.js');
  const one = await round();
  assert.equal(one.status, 'fail', one.message);
  assert.equal(suite.wholeRuns(), 1);

  // round 2: an unrelated commit; the helper's test is still red
  r.commit('src/z.js', 'module.exports = 4;\n');
  const before = suite.calls.length;
  const two = await round();
  const ranHelper = suite.calls.slice(before).some((c) => c.files === null || c.files.includes('test/c.test.js') || c.files.includes('test/support/helper.js'));
  assert.ok(two.status !== 'pass' || ranHelper, `round 2 passed without running the failing helper's test again: ${shape(suite)}`);
});
