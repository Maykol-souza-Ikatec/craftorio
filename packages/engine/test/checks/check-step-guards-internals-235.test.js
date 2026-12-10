// #235 internals: which check outcomes run the guards of a `guards` list, and how a guard that cannot end
// is told. A fake `run` (runCheck's seam, #67) records the commands; nothing is spawned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runCheck } = require('../../engine/check-step');

function checkout(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guards-235-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'test', 'a.test.js'), '');
  fs.writeFileSync(path.join(dir, 'test', 'guards.json'), JSON.stringify(['test/a.test.js', 'test/missing.test.js']));
  return dir;
}

// a fake runCommand: the check command exits with `code`, a guard with `guard`
function fakeRun(calls, { code = 0, guard = { code: 0 } } = {}) {
  return async ({ command, logFile }) => {
    calls.push(command);
    const r = /--test/.test(command) ? guard : { code };
    fs.writeFileSync(logFile, r.text || '');
    return r;
  };
}

const opts = (dir, run, more = {}) => ({ dir, command: 'lint', guards: 'test/guards.json', logFile: path.join(dir, 'logs', 'check-1.log'), run, sweep: false, env: {}, ...more });

test('#235 only the listed guards that exist run, one node --test each', async (t) => {
  const dir = checkout(t);
  const calls = [];
  const out = await runCheck(opts(dir, fakeRun(calls)));
  assert.equal(out.status, 'pass');
  assert.deepEqual(calls.filter((c) => /--test/.test(c)).length, 1);
  assert.match(calls[1], /node --test .*test\/a\.test\.js/);
  assert.match(out.message, /1 guard of test\/guards\.json pass/);
});

test('#235 checks turned off and an environment failure run no guard', async (t) => {
  const dir = checkout(t);
  const off = [];
  assert.equal((await runCheck(opts(dir, fakeRun(off), { command: 'off' }))).status, 'skipped');
  assert.deepEqual(off, []);
  const broken = [];
  const out = await runCheck(opts(dir, fakeRun(broken, { code: 127 })));
  assert.equal(out.failure_kind, 'environment');
  assert.equal(broken.length, 1, 'only the command ran');
});

test('#235 without a guard list the check is unchanged', async (t) => {
  const dir = checkout(t);
  const calls = [];
  const out = await runCheck(opts(dir, fakeRun(calls), { guards: '' }));
  assert.deepEqual(calls, ['lint']);
  assert.equal(out.message, '`lint` passes.');
});

test('#235 a failing command and a timed-out guard: both are told, the command first, its cause kept', async (t) => {
  const dir = checkout(t);
  const out = await runCheck(opts(dir, fakeRun([], { code: 1, guard: { code: null, timedOut: true } }), { timeoutMs: 5000 }));
  assert.equal(out.status, 'fail');
  assert.equal(out.failure_kind, 'rules');
  assert.match(out.message, /^`lint` exited with code 1/);
  assert.match(out.message, /guard test\/a\.test\.js timed out after 5 s/);
  assert.match(out.cause, /^`lint`/);
  assert.deepEqual(out.guards_failed, ['test/a.test.js']);
});
