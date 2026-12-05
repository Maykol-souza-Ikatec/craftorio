// #272: a run alone in the engine gets every machine test worker, not a share sized for the most runs.
// Acceptance tests written before the code: what the change creates is read inside each test, so this
// file loads and each test fails on its own.
//
// The API these tests pin down:
//   machine-profile.js suiteWorkers(settings, machine, { activeRuns }) -> { testWorkers, reason }
//     activeRuns: the runs active in the engine when the suite starts (this run included); missing,
//     0 or not a number counts as 1 (the run asking is active). It is bounded by the configured
//     maximum (resolveLimits(settings, machine).concurrentRuns).
//     - auto, readable machine: max(1, floor(machineWorkers(threads) / min(activeRuns, concurrentRuns)));
//       alone: every machine worker, reason "alone in the engine";
//     - manual with concurrentRuns but no testWorkers: the same share by active runs;
//     - manual testWorkers (Settings › Execution): that value, whatever the active runs;
//     - unknown machine: today's fallback (CONSTANTS.UNKNOWN_TEST_WORKERS).
//     reason: a short English phrase for the suite's log line (never NaN / undefined / null).
//   suite-step.js runSuite({ testWorkers }): testWorkers may also be a function (sync or async)
//     returning { testWorkers, reason }, called when the suite step starts (each call of runSuite),
//     so a run joined by another keeps its workers until its next suite. The env and the command get
//     that number, and the suite's log says it: "<n> workers (<reason>)".
// Machine-independent: the machine is given, the child-process boundary (`run`) is stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const load = () => require('../../domains/machine/machine-profile');
const loadSuite = () => require('../../engine/suite-step');

const GIB = 1024 ** 3;
const machine = (threads, totalBytes) => ({ threads, totalBytes, freeBytes: Math.round(totalBytes / 2), platform: 'win32' });
// the owner's machine: 20 threads, 32 GB (proposal: 5 concurrent runs)
const OWNER = machine(20, 34_093_666_304);
const UNKNOWN = { threads: null, totalBytes: null, freeBytes: null, platform: null };
const clean = (s) => typeof s === 'string' && s.trim().length > 0 && !/NaN|undefined|null|Infinity/.test(s);

test('one active run gets every machine test worker, said as "alone in the engine" (#272)', () => {
  const { suiteWorkers, machineWorkers } = load();
  for (const m of [OWNER, machine(8, 16 * GIB), machine(32, 64 * GIB)]) {
    const r = suiteWorkers({}, m, { activeRuns: 1 });
    assert.equal(r.testWorkers, machineWorkers(m.threads), `${m.threads} threads`);
    assert.match(r.reason, /alone in the engine/);
  }
});

test('alone on the owner\'s machine gets more workers than the share sized for the most runs (#272)', () => {
  const { suiteWorkers, resolveLimits } = load();
  const shared = resolveLimits({}, OWNER).testWorkers;
  assert.equal(suiteWorkers({}, OWNER, { activeRuns: 1 }).testWorkers > shared, true);
});

test('two active runs each get half of the machine\'s workers (#272)', () => {
  const { suiteWorkers, machineWorkers } = load();
  for (const m of [OWNER, machine(32, 64 * GIB)]) {
    const r = suiteWorkers({}, m, { activeRuns: 2 });
    assert.equal(r.testWorkers, Math.max(1, Math.floor(machineWorkers(m.threads) / 2)), `${m.threads} threads`);
    assert.equal(clean(r.reason), true, `reason ${r.reason}`);
    assert.doesNotMatch(r.reason, /alone/);
    assert.match(r.reason, /\b2\b/);
  }
});

test('the active runs are bounded by the configured maximum: never fewer workers than today\'s share (#272)', () => {
  const { suiteWorkers, resolveLimits } = load();
  const settings = { machineProfile: { mode: 'manual', concurrentRuns: 2 } };
  const today = resolveLimits(settings, OWNER).testWorkers;
  assert.equal(suiteWorkers(settings, OWNER, { activeRuns: 7 }).testWorkers, today);
  assert.equal(suiteWorkers({}, OWNER, { activeRuns: 50 }).testWorkers, resolveLimits({}, OWNER).testWorkers);
});

test('manual concurrent runs without manual workers still share by the active runs (the owner\'s setup) (#272)', () => {
  const { suiteWorkers, machineWorkers } = load();
  const settings = { machineProfile: { mode: 'manual', concurrentRuns: 2 } };
  assert.equal(suiteWorkers(settings, OWNER, { activeRuns: 1 }).testWorkers, machineWorkers(20));
  assert.equal(suiteWorkers(settings, OWNER, { activeRuns: 2 }).testWorkers, Math.max(1, Math.floor(machineWorkers(20) / 2)));
});

test('a manual test workers setting wins whatever the active runs (#272)', () => {
  const { suiteWorkers } = load();
  const settings = { machineProfile: { mode: 'manual', concurrentRuns: 2, testWorkers: 3 } };
  for (const activeRuns of [1, 2, 6]) {
    const r = suiteWorkers(settings, OWNER, { activeRuns });
    assert.equal(r.testWorkers, 3, `${activeRuns} active`);
    assert.equal(clean(r.reason), true, `reason ${r.reason}`);
    assert.doesNotMatch(r.reason, /alone/);
  }
});

test('an unknown machine keeps today\'s fallback, alone or not (#272)', () => {
  const { suiteWorkers, CONSTANTS } = load();
  for (const activeRuns of [1, 2]) {
    const r = suiteWorkers({}, UNKNOWN, { activeRuns });
    assert.equal(r.testWorkers, CONSTANTS.UNKNOWN_TEST_WORKERS, `${activeRuns} active`);
    assert.equal(clean(r.reason), true, `reason ${r.reason}`);
  }
});

test('missing, zero or invalid active runs count as the run alone (#272)', () => {
  const { suiteWorkers, machineWorkers } = load();
  for (const opts of [undefined, {}, { activeRuns: 0 }, { activeRuns: 'x' }, { activeRuns: -3 }]) {
    assert.equal(suiteWorkers({}, OWNER, opts).testWorkers, machineWorkers(20), JSON.stringify(opts));
  }
});

// runSuite: the share is asked for when each suite step starts
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-workers-272-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const cwd = path.join(dir, 'wt');
  const runDir = path.join(dir, 'run');
  fs.mkdirSync(cwd, { recursive: true });
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ scripts: { 'test:e2e': 'playwright test' } }));
  const calls = [];
  const run = async ({ command, env, logFile }) => {
    calls.push({ command, test: env?.CRAFTORIO_TEST_WORKERS, e2e: env?.CRAFTORIO_E2E_WORKERS });
    if (logFile) fs.appendFileSync(logFile, 'ℹ tests 1\nℹ pass 1\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null };
  };
  return { cwd, runDir, run, calls };
}

test('a suite step asks for its workers when it starts: env, command and log line carry the share and why (#272)', async (t) => {
  const { runSuite } = loadSuite();
  const s = setup(t);
  let asked = 0;
  const share = () => { asked += 1; return { testWorkers: 5, reason: 'alone in the engine' }; };
  const out = await runSuite({ command: 'npx playwright test', cwd: s.cwd, runDir: s.runDir, round: 1, run: s.run, timeoutMs: 30e3, testWorkers: share });
  assert.equal(out.status, 'pass', out.message);
  assert.equal(asked, 1);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].e2e, '5');
  assert.equal(s.calls[0].test, '5');
  assert.match(s.calls[0].command, /--workers=5\b/);
  const log = fs.readFileSync(path.join(s.runDir, out.log), 'utf8');
  assert.match(log, /\b5 workers \(alone in the engine\)/);
});

test('each suite step reads the share again: a run joined by another gets half at its next suite (#272)', async (t) => {
  const { runSuite } = loadSuite();
  const { suiteWorkers, machineWorkers } = load();
  const s = setup(t);
  let activeRuns = 1;
  const share = async () => suiteWorkers({}, OWNER, { activeRuns });
  await runSuite({ command: 'npx playwright test', cwd: s.cwd, runDir: s.runDir, round: 1, run: s.run, timeoutMs: 30e3, testWorkers: share });
  activeRuns = 2;
  await runSuite({ command: 'npx playwright test', cwd: s.cwd, runDir: s.runDir, round: 2, run: s.run, timeoutMs: 30e3, testWorkers: share });
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[0].e2e, String(machineWorkers(20)));
  assert.equal(s.calls[1].e2e, String(Math.max(1, Math.floor(machineWorkers(20) / 2))));
});

test('a plain number still works as before (#272)', async (t) => {
  const { runSuite } = loadSuite();
  const s = setup(t);
  const out = await runSuite({ command: 'npx playwright test', cwd: s.cwd, runDir: s.runDir, round: 1, run: s.run, timeoutMs: 30e3, testWorkers: 2 });
  assert.equal(out.status, 'pass', out.message);
  assert.equal(s.calls[0].e2e, '2');
  assert.match(s.calls[0].command, /--workers=2\b/);
});

test('the agent docs state the rule: the share follows the runs active when a suite starts (#272)', () => {
  const docs = path.join(__dirname, '..', '..', '..', '..', 'docs', 'agents');
  // engine.md, or capabilities.md where the test workers of #367 are described
  const stating = ['engine.md', 'capabilities.md'].filter((f) => {
    const text = fs.readFileSync(path.join(docs, f), 'utf8');
    return /#272/.test(text) && /alone in the engine/i.test(text);
  });
  assert.equal(stating.length >= 1, true, 'engine.md or capabilities.md names #272 and "alone in the engine"');
});
