// #120 a Rust project's failures red on the base are filed as configured: acceptance tests written
// before the code.
//
// With the base check on (Settings › Execution › Base check: 'issue', or 'fix' for an issue and a fix
// item, #78/#405), cargo test's failures that also fail on the base are filed like node's and
// pytest's: one issue naming the test (libtest's name, `tests::legacy_rounding`), and with 'fix' a
// "Fix the base" item for it. A failure already filed is never filed again: a later base check or a
// later run that counts it as pre-existing updates the same issue.
//
// Seams (as test/project/base-health-405.test.js and test/suite-cargo-base-109.test.js):
// - domains/project/base-health `runBaseCheck(ws, opts)` on a real git repository holding a Cargo.toml,
//   its suite faked (`runSuite` returns the failures suite-step `parseFailures` reads in a canned
//   libtest log, as the service's suite does after `cargo test --no-fail-fast`);
// - domains/project/base-health `recordPreexisting` (what the service files after a run's suite step)
//   and `knownFailures`;
// - suite-step `runSuite({ command: 'cargo test', base, run, confirmedOnBase })` for a run's round, its
//   command runner faked (cargo is not run);
// - `exec(cli, args)`: the issue CLI (gh), faked: each call recorded, a create returns a new issue URL.
//
// Assumptions:
// - The issue's title or body names the cargo test (its libtest name, or its last path segment).
// - An "update" is any issue CLI call that is not a create (a comment, a reopen).
// - A run's round counts as pre-existing what the base check confirmed (confirmedOnBase from the
//   store, base-health-store `confirmedFailures`), as the engine passes it.
// Modules are required inside each test, so this file loads before the code changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fixture, commit } = require('../worktree-helpers');

const loadHealth = () => require('../../domains/project/base-health');
const loadStore = () => require('../../engine/base-health-store');
const loadSuite = () => require('../../engine/suite-step');
const loadRoadmap = () => require('../../domains/roadmap/roadmap');

let saved;
test.beforeEach(() => {
  saved = { locks: process.env.CRAFTORIO_LOCKS_DIR, inherit: process.env.CRAFTORIO_SUITE_SLOT };
  delete process.env.CRAFTORIO_SUITE_SLOT;
  saved.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh120-locks-'));
  process.env.CRAFTORIO_LOCKS_DIR = saved.dir;
});
test.afterEach(() => {
  for (const [k, v] of [['CRAFTORIO_LOCKS_DIR', saved.locks], ['CRAFTORIO_SUITE_SLOT', saved.inherit]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(saved.dir, { recursive: true, force: true, maxRetries: 3 });
});

const PROJECT = 'rust-calc-120';
const BASE_RED = { test: 'tests::legacy_rounding', error: 'left: 3' };
const CHANGE_RED = { test: 'tests::new_discount', error: 'left: 90' };

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function tmpWs(t) {
  const ws = tmp(t, 'bh120-ws-');
  fs.mkdirSync(path.join(ws, 'backlog'), { recursive: true });
  return ws;
}

// a libtest log of one binary (`cargo test`): `failing` red, `passing` green
function cargoLog(failing, passing = ['tests::adds']) {
  const lines = ['     Running unittests src/lib.rs (target/debug/deps/calc-1a2b3c4d5e6f7a8b)', `running ${failing.length + passing.length} tests`];
  for (const p of passing) lines.push(`test ${p} ... ok`);
  for (const f of failing) lines.push(`test ${f.test} ... FAILED`);
  if (failing.length) {
    lines.push('', 'failures:', '');
    for (const f of failing) lines.push(`---- ${f.test} stdout ----`, `thread '${f.test}' panicked at src/lib.rs:12:9:`, 'assertion `left == right` failed', `  ${f.error}`, ' right: 100', '');
    lines.push('', 'failures:');
    for (const f of failing) lines.push(`    ${f.test}`);
  }
  lines.push('', `test result: ${failing.length ? 'FAILED' : 'ok'}. ${passing.length} passed; ${failing.length} failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s`, '');
  if (failing.length) lines.push('error: test failed, to rerun pass `--lib`');
  return `${lines.join('\n')}\n`;
}

/** The issue CLI, faked: every call recorded with its body; creates return incrementing URLs. */
function fakeExec() {
  const calls = [];
  let next = 701;
  const exec = async (cli, args) => {
    const list = Array.isArray(args) ? args.map(String) : String(args || '').split(/\s+/);
    let body = '';
    const bf = list.indexOf('--body-file');
    if (bf >= 0) { try { body = fs.readFileSync(list[bf + 1], 'utf8'); } catch { body = ''; } }
    for (const flag of ['--body', '--description', '-b']) {
      const i = list.indexOf(flag);
      if (i >= 0 && list[i + 1] != null) body += `\n${list[i + 1]}`;
    }
    const create = list.includes('issue') && list.includes('create');
    const url = create ? `https://github.com/o/r/issues/${next++}` : '';
    calls.push({ args: list, body, create, url });
    return url;
  };
  return { exec, creates: () => calls.filter((c) => c.create), updates: () => calls.filter((c) => !c.create && c.args.includes('issue')) };
}

// the issue names the cargo test (libtest's path, or its last segment)
const namesTest = (call, t) => `${call.args.join(' ')}\n${call.body}`.includes(t.test.split('::').pop());

// a real git repository holding a Rust project (the base the check checks out)
function rustRepo(t) {
  const f = fixture(t, 'canonical');
  if (!f) return null;
  fs.mkdirSync(path.join(f.repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(f.repo, 'src', 'lib.rs'), '#[cfg(test)]\nmod tests {}\n');
  commit(f.repo, 'Cargo.toml', '[package]\nname = "calc"\nversion = "0.1.0"\nedition = "2021"\n', 'rust project');
  return f;
}

// the base check's suite: `cargo test --no-fail-fast` printing `red`, read by suite-step's parser
const cargoSuite = (red) => async ({ cwd }) => {
  const log = cargoLog(red);
  return { failures: loadSuite().parseFailures(log, { cwd }), log };
};

function checkArgs(f, extra = {}) {
  return {
    projectId: PROJECT, repo: f.repo, base: 'main', platform: 'github', ghRepo: 'o/r', trigger: 'merge',
    releaseHoldsBase: () => false,
    // the service's re-run: cargo's failures have no file, nothing to re-run by file
    rerunFiles: async () => ({ failures: [], log: '', error: 'cargo test cannot run the failed files on their own' }),
    ...extra,
  };
}

const fixItems = (ws) => loadRoadmap().readRoadmap(path.join(ws, 'backlog'), PROJECT).stages.flatMap((s) => s.items).filter((x) => x?.inputs?.mode === 'auto');

function rustFolder(t, prefix) {
  const dir = tmp(t, prefix);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "calc"\nversion = "0.1.0"\nedition = "2021"\n');
  fs.writeFileSync(path.join(dir, 'src', 'lib.rs'), '#[cfg(test)]\nmod tests {}\n');
  return dir;
}

// a run's suite round on `cargo test`: the branch fails BASE_RED and CHANGE_RED, the base BASE_RED only
function runRound(t, ws) {
  const cwd = rustFolder(t, 'bh120-branch-');
  const baseDir = rustFolder(t, 'bh120-base-');
  const runDir = tmp(t, 'bh120-run-');
  const run = async ({ command, cwd: where, logFile }) => {
    const onBase = where && path.resolve(where) === path.resolve(baseDir);
    let red = onBase ? [BASE_RED] : [BASE_RED, CHANGE_RED];
    if (onBase) {
      const all = [BASE_RED, CHANGE_RED];
      if (all.some((f) => String(command).includes(f.test.split('::').pop()))) red = red.filter((f) => String(command).includes(f.test.split('::').pop()));
    }
    const text = cargoLog(red);
    if (logFile) { fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.appendFileSync(logFile, text); }
    return { code: red.length ? 101 : 0, timedOut: false, error: null, stdout: text, output: text };
  };
  return loadSuite().runSuite({
    command: 'cargo test', cwd, runDir, round: 1, run, timeoutMs: 30e3,
    base: async () => ({ dir: baseDir, commit: 'abc1234def5678' }),
    confirmedOnBase: loadStore().confirmedFailures(ws, PROJECT),
  });
}

test('#120 base check on a Rust project, set to file an issue: one issue for the cargo failure red on the base, naming its test', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const fx = fakeExec();
  const r = await loadHealth().runBaseCheck(ws, { ...checkArgs(f), onRed: 'issue', runSuite: cargoSuite([BASE_RED]), exec: fx.exec });
  assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
  assert.equal(fx.creates().length, 1, 'one issue filed for the cargo failure');
  assert.equal(namesTest(fx.creates()[0], BASE_RED), true, `the issue names ${BASE_RED.test}: ${fx.creates()[0].args.join(' ')}`);
  assert.equal(fixItems(ws).length, 0, "'issue' adds no fix item");
  const known = loadHealth().knownFailures(ws, PROJECT).filter((x) => String(x.test).endsWith('legacy_rounding'));
  assert.equal(known.length, 1, 'the failure is known on the base');
  assert.equal(known[0].issue?.url, 'https://github.com/o/r/issues/701', 'the known failure records its issue');
});

test('#120 base check on a Rust project on Windows (CRLF, backslash paths, .exe binary): one issue naming the cargo test', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const fx = fakeExec();
  const winSuite = async ({ cwd }) => {
    const log = cargoLog([BASE_RED])
      .replace('unittests src/lib.rs (target/debug/deps/calc-1a2b3c4d5e6f7a8b)', 'unittests src\\lib.rs (target\\debug\\deps\\calc-1a2b3c4d5e6f7a8b.exe)')
      .replace('panicked at src/lib.rs:12:9:', 'panicked at src\\lib.rs:12:9:')
      .split('\n').join('\r\n');
    return { failures: loadSuite().parseFailures(log, { cwd }), log };
  };
  const r = await loadHealth().runBaseCheck(ws, { ...checkArgs(f), onRed: 'issue', runSuite: winSuite, exec: fx.exec });
  assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
  assert.equal(fx.creates().length, 1, 'one issue filed for the cargo failure');
  assert.equal(namesTest(fx.creates()[0], BASE_RED), true, 'the issue names the cargo test');
});

test('#120 base check on a Rust project, set to an issue and a fix item: the issue and one "Fix the base" item for it', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const fx = fakeExec();
  const r = await loadHealth().runBaseCheck(ws, { ...checkArgs(f), onRed: 'fix', runSuite: cargoSuite([BASE_RED]), exec: fx.exec, workflow: 'fix.yaml' });
  assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
  assert.equal(fx.creates().length, 1, 'one issue filed for the cargo failure');
  assert.equal(namesTest(fx.creates()[0], BASE_RED), true, 'the issue names the cargo test');
  const items = fixItems(ws);
  assert.equal(items.length, 1, 'one fix item');
  assert.deepEqual((items[0].issues || []).map((i) => Number(i.number)), [701], 'the fix item holds the filed issue');
});

test('#120 a cargo failure already filed is not filed again: a later base check and later runs update the same issue', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const fx = fakeExec();
  const health = loadHealth();
  await health.runBaseCheck(ws, { ...checkArgs(f), onRed: 'issue', runSuite: cargoSuite([BASE_RED]), exec: fx.exec });
  assert.equal(fx.creates().length, 1, 'the first check files the issue');

  // two runs on the branch: their rounds count the confirmed cargo failure as pre-existing, the
  // service files what is due for each
  for (const runId of ['run-1', 'run-2']) {
    const out = await runRound(t, ws);
    const pre = (out.preexisting_failures || []).filter((x) => String(x.test).endsWith('legacy_rounding'));
    assert.equal(pre.length, 1, `${runId}: the cargo failure red on the base is pre-existing: ${JSON.stringify(out.preexisting_failures)}`);
    await health.recordPreexisting(ws, { projectId: PROJECT, runId, commit: 'abc1234def5678', failures: out.preexisting_failures, onRed: 'issue', platform: 'github', repo: 'o/r', exec: fx.exec });
  }
  assert.equal(fx.creates().length, 1, `no second issue after the runs: ${fx.creates().map((c) => c.args.join(' ')).join(' | ')}`);

  // the base still red at the next check: the same issue, updated
  await health.runBaseCheck(ws, { ...checkArgs(f), trigger: 'not-green', onRed: 'issue', runSuite: cargoSuite([BASE_RED]), exec: fx.exec });
  assert.equal(fx.creates().length, 1, 'no second issue after a second check');
  assert.equal(fx.updates().length >= 1, true, 'the issue is updated');
  const known = health.knownFailures(ws, PROJECT).filter((x) => String(x.test).endsWith('legacy_rounding'));
  assert.equal(known.length, 1, 'one known failure, not one per sighting');
  assert.equal(known[0].issue?.url, 'https://github.com/o/r/issues/701');
});
