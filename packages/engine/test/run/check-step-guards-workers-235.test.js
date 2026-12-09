// #235 internals (review round 1): the guards run the run's test workers at a time (machine-profile.js, #367;
// its unknown-machine default without a value, never this machine's cpus), and a simulated run runs none
// (#705). A fake `run` (runCheck's seam) counts the guards in flight; a real `node -e` for the step's command.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runCheck } = require('../../engine/check-step');
const { CONSTANTS } = require('../../domains/machine/machine-profile');
const { WorkflowRun } = require('../../engine/workflow');

function tmp(t, name) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `guards-workers-${name}-`)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function checkout(t, n) {
  const dir = tmp(t, 'checkout');
  fs.mkdirSync(path.join(dir, 'test'));
  const files = Array.from({ length: n }, (_, i) => `test/g${i}.test.js`);
  for (const f of files) fs.writeFileSync(path.join(dir, f), '');
  fs.writeFileSync(path.join(dir, 'test', 'guards.json'), JSON.stringify(files));
  return dir;
}

// a fake runCommand: each guard takes a few ms; `peak` is the most guards running at once
function counting() {
  const seen = { now: 0, peak: 0, guards: 0 };
  const run = async ({ command, logFile }) => {
    fs.writeFileSync(logFile, '');
    if (!/--test/.test(command)) return { code: 0 };
    seen.guards += 1;
    seen.now += 1;
    seen.peak = Math.max(seen.peak, seen.now);
    await new Promise((r) => setTimeout(r, 15));
    seen.now -= 1;
    return { code: 0 };
  };
  return { seen, run };
}

const opts = (dir, run, more = {}) => ({ dir, command: 'lint', guards: 'test/guards.json', logFile: path.join(dir, 'logs', 'check-1.log'), run, sweep: false, env: { CRAFTORIO_TEST_WORKERS: '9' }, ...more });

test('#235 the guards run the given test workers at a time, whatever the environment says', async (t) => {
  const dir = checkout(t, 6);
  const { seen, run } = counting();
  const out = await runCheck(opts(dir, run, { testWorkers: 3 }));
  assert.equal(out.status, 'pass');
  assert.equal(seen.guards, 6);
  assert.equal(seen.peak, 3);
});

test('#235 without test workers the guards use the machine profile\'s default', async (t) => {
  const dir = checkout(t, 6);
  const { seen, run } = counting();
  await runCheck(opts(dir, run));
  assert.equal(seen.peak, CONSTANTS.UNKNOWN_TEST_WORKERS);
});

test('#235 a stopped run starts no more guards', async (t) => {
  const dir = checkout(t, 4);
  const ac = new AbortController();
  const { seen, run } = counting();
  const stopping = async (o) => { const r = await run(o); if (/--test/.test(o.command)) ac.abort(); return r; };
  await runCheck(opts(dir, stopping, { testWorkers: 1, signal: ac.signal }));
  assert.equal(seen.guards, 1);
});

test('#235 a guard that cannot be run (an error that is not the run stopping) never lets the step pass with fewer guards', async (t) => {
  const dir = checkout(t, 3);
  const { seen, run } = counting();
  const broken = async (o) => { if (/g1\.test\.js/.test(o.command)) throw new Error('spawn EMFILE'); return run(o); };
  let out = null;
  let error = null;
  try { out = await runCheck(opts(dir, broken, { testWorkers: 1 })); } catch (e) { error = e; }
  assert.equal(error !== null || (out && out.status === 'fail'), true, `the step passed with ${seen.guards} of 3 guards run: ${out && out.message}`);
});

test('#235 a simulated run runs the check command but no guard, and says so', async (t) => {
  const dir = checkout(t, 2);
  fs.writeFileSync(path.join(dir, 'test', 'g0.test.js'), "require('node:assert').fail('should not run');\n");
  const state = Object.assign(Object.create(WorkflowRun.prototype), {
    mock: true, machine: { simulated: true }, runDir: tmp(t, 'run'), runId: 'run-235-sim',
    worktree: { dir }, ctx: { worktree_dir: dir, inputs: {}, steps: {} },
    abort: new AbortController(), wf: {}, emitEvent: () => {},
  });
  const out = await state.runCheckStep({ id: 'rule_check', type: 'check', command: 'node -e "0"', guards: 'test/guards.json' }, { visits: 1 });
  assert.equal(out.status, 'pass');
  assert.match(out.message, /Guards of test\/guards\.json not run: a simulated run\./);
  assert.equal(fs.readdirSync(path.join(state.runDir, 'logs')).filter((f) => /guard/.test(f)).length, 0);
});
