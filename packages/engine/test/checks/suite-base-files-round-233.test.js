// #233 (acceptance tests written before the code): the suite step's base check runs in affected
// (files) rounds too, so a failure red on the base stays pre-existing instead of going back to the
// test writer as the change's.
// - A red files round (`npm test -- <files>`, pnpm, yarn) runs its failing test files on the base, as a
//   whole round does: base_check.status is `done`, not `skipped` ("cannot run single test files").
// - Red on the current base = pre-existing, even when the run has no last green commit.
// - Green on the base = counted in the change.
// - A whole round's base check is unchanged.
//
// Seam: suite-step runSuite with `files` (a files round), a faked child-process boundary (`run`) and
// base checkout folders (as suite-guards-slow-736.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const suiteStep = require('../../engine/suite-step');

const tmp = (t, prefix) => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

const FAILING = 'test/a.test.js';
const OTHERS = ['test/b.test.js', 'test/c.test.js'];
const SELECTED = [FAILING, ...OTHERS];
const TEST_NAME = 'a breaks';
const TEST_PATH = /test\/[\w./-]+\.test\.js/g;

const failureText = (file, name) => `✖ failing tests:\n\ntest at ${file}:3:1\n✖ ${name} (1ms)\n  Error: ${name} broke\n\nℹ tests 1\nℹ pass 0\nℹ fail 1\n`;

// A branch worktree and a base checkout with the same test files; FAILING fails on the branch, and on
// the base when redOnBase. Every call is recorded with where it ran and the files it named.
// lastGreen ('green' | 'red'): a last green checkout where FAILING passes or fails too.
async function filesRound(t, { command = 'npm test', redOnBase, files = SELECTED, lastGreenBase = null, lastGreen = null }) {
  const project = (dir) => {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p233', scripts: { test: 'node --test', 'test:unit': 'node --test' } }));
    fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
    for (const f of SELECTED) fs.writeFileSync(path.join(dir, f), "require('node:test')('x', () => {});\n");
  };
  const cwd = tmp(t, 'suite233-branch-');
  const baseDir = tmp(t, 'suite233-base-');
  const runDir = tmp(t, 'suite233-run-');
  const cacheDir = tmp(t, 'suite233-cache-');
  project(cwd);
  project(baseDir);
  const greenDir = lastGreen ? tmp(t, 'suite233-green-') : null;
  if (greenDir) {
    project(greenDir);
    lastGreenBase = async () => ({ dir: greenDir, commit: 'aaaa2333green' });
  }
  const calls = [];
  const run = async ({ command: cmd, cwd: where, logFile }) => {
    const at = path.resolve(String(where || ''));
    const onBase = at === path.resolve(baseDir);
    const onGreen = greenDir != null && at === path.resolve(greenDir);
    const named = String(cmd).match(TEST_PATH) || [];
    calls.push({ onBase, onGreen, command: cmd, files: named.length ? [...new Set(named)].sort() : null });
    const redHere = onGreen ? lastGreen === 'red' : onBase ? redOnBase : true;
    const red = (!named.length || named.includes(FAILING)) && redHere;
    const total = named.length || 10;
    fs.appendFileSync(logFile, red ? failureText(FAILING, TEST_NAME) : `ℹ tests ${total}\nℹ pass ${total}\nℹ fail 0\n`);
    return { code: red ? 1 : 0, timedOut: false, error: null };
  };
  const out = await suiteStep.runSuite({
    command, cwd, runDir, round: 2, run, timeoutMs: 30e3, baseCacheDir: cacheDir, confirmedOnBase: null,
    files, selection: { files, why: 'the affected tests' },
    base: async () => ({ dir: baseDir, commit: 'bbbb2333base' }),
    lastGreenBase,
  });
  return { out, calls, baseCalls: calls.filter((c) => c.onBase), greenCalls: calls.filter((c) => c.onGreen) };
}

const names = (list) => JSON.stringify((list || []).map((f) => f.test));

for (const command of ['npm test', 'pnpm test', 'yarn test']) {
  test(`#233 a red files round of \`${command}\` runs its failing test file on the base: base_check done, not skipped`, async (t) => {
    const { out, baseCalls } = await filesRound(t, { command, redOnBase: true });
    assert.equal(out.scope, 'files', out.message);
    assert.equal(out.base_check?.status, 'done', `base_check: ${JSON.stringify(out.base_check)}`);
    assert.equal(baseCalls.length >= 1, true, 'the base checkout ran a command');
    assert.deepEqual(baseCalls[0].files, [FAILING], `the base ran the failing file only: ${baseCalls[0].command}`);
  });
}

test('#233 a files round failure red on the base too ends as pre-existing (not counted in the change), with no last green commit', async (t) => {
  const { out } = await filesRound(t, { redOnBase: true, lastGreenBase: null });
  assert.equal(out.failures.some((f) => f.test === TEST_NAME), false, `not counted: ${names(out.failures)}`);
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), true, `pre-existing: ${names(out.preexisting)}`);
  assert.equal((out.preexisting_failures || []).some((f) => f.test === TEST_NAME && /base/.test(String(f.reason))), true, `preexisting_failures: ${JSON.stringify(out.preexisting_failures)}`);
  assert.equal(out.status, 'pass', out.message);
});

test('#233 a files round failure red on the base stays pre-existing when the last green checkout is not available', async (t) => {
  const { out } = await filesRound(t, { redOnBase: true, lastGreenBase: async () => null });
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), true, `pre-existing: ${names(out.preexisting)}`);
  assert.equal(out.failures.some((f) => f.test === TEST_NAME), false, `not counted: ${names(out.failures)}`);
  assert.equal(out.status, 'pass', out.message);
});

test('#233 a files round failure green on the base counts in the change', async (t) => {
  const { out } = await filesRound(t, { redOnBase: false });
  assert.equal(out.base_check?.status, 'done', `base_check: ${JSON.stringify(out.base_check)}`);
  assert.equal(out.failures.some((f) => f.test === TEST_NAME), true, `counted: ${names(out.failures)}`);
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), false, `not pre-existing: ${names(out.preexisting)}`);
  assert.equal(out.status, 'fail', out.message);
});

// Guard (green before the change): a whole round's base check behaves as today.
test('#233 guard: a whole round still runs the failing file on the base and keeps a failure red there as pre-existing', async (t) => {
  const { out, baseCalls } = await filesRound(t, { redOnBase: true, files: null });
  assert.equal(out.scope, 'full', out.message);
  assert.equal(out.base_check?.status, 'done', `base_check: ${JSON.stringify(out.base_check)}`);
  assert.deepEqual(baseCalls[0]?.files, [FAILING], `the base ran the failing file: ${JSON.stringify(baseCalls)}`);
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), true, `pre-existing: ${names(out.preexisting)}`);
  assert.equal(out.status, 'pass', out.message);
});

// ---- after the change: the last green base (#736) and commands with their own flags ----------------------

test('#233 a files round failure red on the base but green on its last green commit counts in the change (#736)', async (t) => {
  const { out, greenCalls } = await filesRound(t, { redOnBase: true, lastGreen: 'green' });
  assert.deepEqual(greenCalls[0]?.files, [FAILING], `the last green checkout ran the failing file only: ${JSON.stringify(greenCalls)}`);
  assert.equal(out.last_green_check?.status, 'done', `last_green_check: ${JSON.stringify(out.last_green_check)}`);
  assert.equal(out.failures.some((f) => f.test === TEST_NAME), true, `counted: ${names(out.failures)}`);
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), false, `not pre-existing: ${names(out.preexisting)}`);
  assert.equal(out.status, 'fail', out.message);
});

test('#233 a files round failure red on the base and on its last green commit stays pre-existing', async (t) => {
  const { out } = await filesRound(t, { redOnBase: true, lastGreen: 'red' });
  assert.equal(out.last_green_check?.status, 'done', `last_green_check: ${JSON.stringify(out.last_green_check)}`);
  assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), true, `pre-existing: ${names(out.preexisting)}`);
  assert.equal(out.failures.some((f) => f.test === TEST_NAME), false, `not counted: ${names(out.failures)}`);
  assert.equal(out.status, 'pass', out.message);
});

for (const command of ['npm run test:unit -- --all-lanes', 'node --test --test-concurrency=1']) {
  test(`#233 a files round of \`${command}\` checks only its failing file on the base, keeping the command's own flags`, async (t) => {
    const { out, baseCalls } = await filesRound(t, { command, redOnBase: true });
    assert.equal(out.scope, 'files', out.message);
    assert.equal(out.base_check?.status, 'done', `base_check: ${JSON.stringify(out.base_check)}`);
    assert.deepEqual(baseCalls[0]?.files, [FAILING], `the base ran the failing file only: ${baseCalls[0]?.command}`);
    const flag = command.split(' ').find((w) => w.startsWith('--') && w !== '--test');
    assert.equal(String(baseCalls[0].command).includes(flag), true, `keeps ${flag}: ${baseCalls[0].command}`);
    assert.equal(out.preexisting.some((f) => f.test === TEST_NAME), true, `pre-existing: ${names(out.preexisting)}`);
  });
}
