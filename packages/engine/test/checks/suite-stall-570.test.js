// #570: a suite round is stopped only when it stopped moving: no output and no work by its process
// tree for `stallMs` (packages/engine/engine/suite-step.js runCommand, processes.js processTreeCpu).
// Real processes: a suite that keeps printing past the limit ends by itself; a hung one is stopped and
// its test file named; a silent but busy one is not stopped. runSuite with a stubbed `run`: a stopped
// round with no failing test says so (passed, left), `no_failed_test`, and feature.yaml's E2E step
// sends it to its gate, not to the healer. Linux, macOS and Windows (CPU read per platform).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { runCommand, runSuite, STALL_MS, treeMoved } = require('../../engine/suite-step');
const { processTreeCpu } = require('../../engine/processes');
const { MAX_TEST_TIMEOUT_MS } = require('../../engine/test-timeouts');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
// Windows reads CPU times through PowerShell (about a second a reading): a longer window there
const STALL = process.platform === 'win32' ? 8000 : 1500;
const POLL = process.platform === 'win32' ? 500 : 150;

function tmp(t, prefix = 'suite-stall-570-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const node = (script) => `"${process.execPath}" "${script}"`;

function script(dir, name, body) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, body);
  return file;
}

test('#570 runCommand: a suite that keeps printing past the idle limit, with no total limit, runs to its end', async (t) => {
  const dir = tmp(t);
  const ticks = Math.ceil((2 * STALL) / 100);
  const file = script(dir, 'moving.js', `let n = 0;\nconst t = setInterval(() => { console.log('ok ' + (++n)); if (n === ${ticks}) { clearInterval(t); console.log('done'); } }, 100);\n`);
  const logFile = path.join(dir, 'out.log');
  const r = await runCommand({ command: node(file), cwd: dir, env: process.env, timeoutMs: null, stallMs: STALL, pollMs: POLL, logFile, sweep: false });
  assert.equal(r.timedOut, false, fs.readFileSync(logFile, 'utf8'));
  assert.equal(r.stalled, false);
  assert.equal(r.code, 0);
  assert.match(fs.readFileSync(logFile, 'utf8'), /done/);
});

test('#570 runCommand: a hung suite (no output, no work) is stopped and its test file named', async (t) => {
  const dir = tmp(t);
  script(dir, 'hang.test.js', "console.log('started');\nsetTimeout(() => {}, 10 * 60e3);\n");
  // a runner whose worker runs the test file, like node --test
  const runner = script(dir, 'runner.js', "require('child_process').spawn(process.execPath, [require('path').join(__dirname, 'hang.test.js')], { stdio: 'inherit' }).on('exit', (c) => process.exit(c ?? 1));\n");
  const logFile = path.join(dir, 'out.log');
  const t0 = Date.now();
  const r = await runCommand({ command: node(runner), cwd: dir, env: process.env, timeoutMs: null, stallMs: STALL, pollMs: POLL, logFile, sweep: false });
  const log = fs.readFileSync(logFile, 'utf8');
  assert.equal(r.stalled, true, log);
  assert.equal(r.timedOut, true);
  assert.ok(r.idleMs >= STALL, `idle ${r.idleMs} ms`);
  assert.ok(Date.now() - t0 < STALL + 30e3, 'stopped soon after the idle limit');
  assert.deepEqual(r.running, ['hang.test.js']);
  assert.match(log, /Stopped: nothing moved for \d+ (s|min) \(no output, no work by its processes\)/);
});

test('#570 runCommand: a silent but busy suite is not stopped', async (t) => {
  const dir = tmp(t);
  const file = script(dir, 'busy.js', `const end = Date.now() + ${3 * STALL};\nlet x = 0;\nwhile (Date.now() < end) x++;\nconsole.log('done ' + (x > 0));\n`);
  const logFile = path.join(dir, 'out.log');
  const r = await runCommand({ command: node(file), cwd: dir, env: process.env, timeoutMs: null, stallMs: STALL, pollMs: POLL, logFile, sweep: false });
  assert.equal(r.stalled, false, fs.readFileSync(logFile, 'utf8'));
  assert.equal(r.code, 0);
  assert.match(fs.readFileSync(logFile, 'utf8'), /done true/);
});

test('#570 runCommand: a timeout a person wrote still cuts a moving command', async (t) => {
  const dir = tmp(t);
  const file = script(dir, 'long.js', "setInterval(() => console.log('tick'), 50);\n");
  const logFile = path.join(dir, 'out.log');
  const r = await runCommand({ command: node(file), cwd: dir, env: process.env, timeoutMs: 600, stallMs: STALL, pollMs: POLL, logFile, sweep: false });
  assert.equal(r.timedOut, true);
  assert.equal(r.stalled, false);
});

test('#570 processTreeCpu: reads the CPU time of a process tree', async () => {
  const cpu = await processTreeCpu(process.pid);
  assert.ok(cpu instanceof Map);
  assert.ok(cpu.has(process.pid), 'the root itself');
  assert.ok(cpu.get(process.pid) >= 0);
});

test('#570 treeMoved: new or ended processes or enough CPU move; the same idle tree does not; unreadable moves', () => {
  const a = new Map([[1, 100], [2, 50]]);
  assert.equal(treeMoved(a, new Map([[1, 100], [2, 50]]), 10), false);
  assert.equal(treeMoved(a, new Map([[1, 100], [2, 55]]), 10), false, 'under the busy share');
  assert.equal(treeMoved(a, new Map([[1, 130], [2, 50]]), 10), true);
  assert.equal(treeMoved(a, new Map([[1, 100]]), 10), true, 'a process ended');
  assert.equal(treeMoved(a, new Map([[1, 100], [2, 50], [3, 0]]), 10), true, 'a process started');
  assert.equal(treeMoved(a, null, 10), true, 'unreadable');
});

test('#570 the idle limit stays above the largest per-test budget, and runSuite passes it to the round', async (t) => {
  assert.ok(STALL_MS > MAX_TEST_TIMEOUT_MS, `${STALL_MS} > ${MAX_TEST_TIMEOUT_MS}`);
  assert.ok(STALL_MS >= 10 * 60e3);
  const runDir = tmp(t);
  const cwd = tmp(t);
  const seen = [];
  const run = async (o) => { seen.push(o.stallMs); fs.appendFileSync(o.logFile, 'ℹ pass 1\nℹ fail 0\n'); return { code: 0, timedOut: false, error: null }; };
  const out = await runSuite({ command: 'npm test', cwd, runDir, round: 1, run });
  assert.deepEqual(seen, [STALL_MS]);
  assert.match(fs.readFileSync(path.join(runDir, out.log), 'utf8'), /no limit on the total time; stopped once nothing moved for 1\d min/);
});

test('#570 runSuite: a round stopped with no failing test says so (passed, left), no_failed_test', async (t) => {
  const runDir = tmp(t);
  const cwd = tmp(t);
  const run = async ({ logFile }) => {
    fs.appendFileSync(logFile, 'ℹ pass 500\nℹ fail 0\n');
    return { code: null, timedOut: true, stalled: true, idleMs: 10 * 60e3, error: null, running: [] };
  };
  const out = await runSuite({ command: 'npm run test:e2e', cwd, runDir, round: 2, run, wholeTests: 686 });
  assert.equal(out.status, 'fail');
  assert.equal(out.stalled, true);
  assert.equal(out.no_failed_test, true);
  assert.equal(out.idle_ms, 10 * 60e3);
  assert.match(out.message, /was stopped in round 2 .*nothing moved for 10 min \(500 passed, 186 left\); no test failed/);
  assert.doesNotMatch(out.message, /failing test/);
  assert.match(out.failures[0].error, /^stopped: nothing moved for 10 min/);
});

test('#570 runSuite: a stopped round with a failing test is a failure, not only a stop', async (t) => {
  const runDir = tmp(t);
  const cwd = tmp(t);
  const run = async ({ logFile }) => {
    fs.appendFileSync(logFile, '✖ failing tests:\n\ntest at test/a.test.js:3:1\n✖ adds (1ms)\n  Error: adds broke\n\nℹ pass 10\nℹ fail 1\n');
    return { code: null, timedOut: true, stalled: true, idleMs: 10 * 60e3, error: null, running: [] };
  };
  const out = await runSuite({ command: 'npm test', cwd, runDir, round: 1, run });
  assert.equal(out.status, 'fail');
  assert.equal(out.no_failed_test, false);
  assert.match(out.message, /failed in round 1 .*stopped: nothing moved for 10 min/);
});

test('#570 feature.yaml: a stopped E2E round with no failing scenario goes to its gate, never to the healer', () => {
  const wf = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'feature.yaml'), 'utf8'));
  const e2e = wf.steps.find((s) => s.id === 'e2e');
  const routes = e2e.transitions.map((tr) => String(tr.when));
  const stop = routes.findIndex((w) => /output\.no_failed_test/.test(w));
  const heal = e2e.transitions.findIndex((tr) => tr.goto === 'heal');
  assert.ok(stop >= 0 && stop < heal, routes.join('\n'));
  assert.equal(e2e.transitions[stop].goto, 'test_failed');
});
