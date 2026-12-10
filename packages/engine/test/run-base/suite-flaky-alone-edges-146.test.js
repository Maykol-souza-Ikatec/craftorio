// #146 edges of the rerun alone after a red round (packages/engine/engine/suite-flaky.js
// rerunFailedAlone, called by runSuite in packages/engine/engine/suite-step.js; the flaky line of
// suiteLines in packages/engine/engine/gate-summary.js): an E2E scenario without a tag is not rerun;
// a timed-out round is #396's (no flaky rerun); a plain @tag is anchored; two scenarios of one
// .feature rerun once with both tags; a rerun that exits 0 with no test counted, or with 0 passed,
// stays a failure; one that hangs alone stays a failure; at most 10 files rerun; a simulated run
// and a cancelled run rerun nothing more. The child-process boundary (`run`) is stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runSuite, suiteMessage } = require('../../engine/suite-step');
const { suiteLines } = require('../../engine/gate-summary');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const scenario = (name) => [
  `  1) [chromium] › .features-gen/features/backlog.feature.spec.js:7:7 › Backlog › ${name} `,
  '',
  '    Error: boom',
  '',
  '  1 failed',
  '',
].join('\n');

async function e2e(t, name) {
  const cwd = tmp(t, 'suite-146e-');
  const runDir = tmp(t, 'suite-146e-run-');
  const calls = [];
  const run = async ({ command, logFile }) => {
    calls.push(String(command));
    if (calls.length === 1) { fs.appendFileSync(logFile, scenario(name)); return { code: 1, timedOut: false, error: null }; }
    fs.appendFileSync(logFile, '  1 passed (1.0s)\n');
    return { code: 0, timedOut: false, error: null };
  };
  const out = await runSuite({ command: 'npm run test:e2e -- --grep "@issue-1(?![0-9])"', cwd, runDir, round: 1, run, logName: 'e2e-1', timeoutMs: 60e3 });
  return { out, calls };
}

test('#146 an E2E scenario without a tag is not rerun alone: it stays a failure', async (t) => {
  const { out, calls } = await e2e(t, 'Kanban board');
  assert.equal(calls.length, 1);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, []);
});

test('#146 a plain @tag is grepped anchored, the round\'s grep replaced', async (t) => {
  const { out, calls } = await e2e(t, 'Kanban board @kanban');
  assert.equal(calls.length, 2);
  assert.match(calls[1], /--grep "@kanban\(\?!\[\\w-\]\)"/);
  assert.doesNotMatch(calls[1], /@issue-1/);
  assert.equal(out.status, 'pass');
  assert.match(out.message, /flaky under load/);
  assert.match(suiteMessage(out), /e2e-1-flaky-1\.log/);
});

test('#146 a timed-out round is not rerun as flaky (that is #396)', async (t) => {
  const cwd = tmp(t, 'suite-146t-');
  const runDir = tmp(t, 'suite-146t-run-');
  const calls = [];
  const run = async ({ command, logFile }) => {
    calls.push(String(command));
    fs.appendFileSync(logFile, '✖ failing tests:\n\ntest at test/x.test.js:3:1\n✖ x (1ms)\n  Error: x\n\n');
    return { code: null, timedOut: true, error: null, running: [] };
  };
  const out = await runSuite({ command: 'npm test', cwd, runDir, round: 1, run, timeoutMs: 60e3 });
  assert.equal(calls.length, 1);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, []);
});

// ---------------------------------------------------------------------------
// Unit suite: what a rerun alone has to show to count as flaky
// ---------------------------------------------------------------------------

const failureText = (file) => `✖ failing tests:\n\ntest at ${file}:3:1\n✖ ${path.basename(file)} test (1ms)\n  Error: broke\n\n`;
const TEST_FILE = /test\/[\w.-]+\.test\.js/g;

// The round (a command naming no test file) fails `failing`; a rerun alone writes alone(file).text and
// returns alone(file).result (default: passes with one test run).
async function unit(t, { failing, alone = () => ({}), mock, mockResult, signal, abortOnRerun }) {
  const cwd = tmp(t, 'suite-146u-');
  const runDir = tmp(t, 'suite-146u-run-');
  const calls = [];
  const run = async ({ command, logFile }) => {
    const files = String(command).match(TEST_FILE) || [];
    calls.push({ command: String(command), files });
    if (!files.length) {
      fs.appendFileSync(logFile, `${failing.map(failureText).join('')}ℹ pass 1\nℹ fail ${failing.length}\n`);
      return { code: 1, timedOut: false, error: null };
    }
    if (abortOnRerun) abortOnRerun();
    const a = alone(files[0]);
    fs.appendFileSync(logFile, a.text ?? 'ℹ tests 1\nℹ pass 1\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null, ...(a.result || {}) };
  };
  const out = await runSuite({ command: 'npm test', cwd, runDir, round: 1, run, timeoutMs: 60e3, mock, mockResult, signal });
  return { out, calls, reruns: calls.filter((c) => c.files.length) };
}

test('#146 a rerun that exits 0 with a log counting no test stays a failure, not flaky', async (t) => {
  const { out, reruns } = await unit(t, { failing: ['test/x.test.js'], alone: () => ({ text: '' }) });
  assert.equal(reruns.length, 1);
  assert.equal(out.status, 'fail');
  assert.ok(out.failures.some((f) => f.file === 'test/x.test.js'), JSON.stringify(out.failures));
  assert.deepEqual(out.flaky, []);
});

test('#146 a rerun that exits 0 with "ℹ tests 0 / ℹ pass 0" ran no test: it stays a failure, not flaky', async (t) => {
  const { out, reruns } = await unit(t, { failing: ['test/x.test.js'], alone: () => ({ text: 'ℹ tests 0\nℹ pass 0\nℹ fail 0\n' }) });
  assert.equal(reruns.length, 1);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, []);
});

test('#146 a rerun that exits 0 with an agent-mode JSON line of 0 passed ran no test: it stays a failure, not flaky', async (t) => {
  const line = `${JSON.stringify({ reporter: 'craftorio-agent', passed: 0, failed: 0, skipped: 0, todo: 0, cancelled: 0, duration_ms: 5, failures: [] })}\n`;
  const { out, reruns } = await unit(t, { failing: ['test/x.test.js'], alone: () => ({ text: line }) });
  assert.equal(reruns.length, 1);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, []);
});

test('#146 a file that hangs when rerun alone stays a failure, not flaky', async (t) => {
  const { out, reruns } = await unit(t, { failing: ['test/x.test.js'], alone: () => ({ text: '', result: { code: null, timedOut: true } }) });
  assert.equal(reruns.length, 1);
  assert.equal(out.status, 'fail');
  assert.ok(out.failures.some((f) => f.file === 'test/x.test.js'), JSON.stringify(out.failures));
  assert.deepEqual(out.flaky, []);
});

test('#146 at most 10 failed files rerun alone: the 11th stays a failure', async (t) => {
  const failing = Array.from({ length: 11 }, (_, i) => `test/f${String(i + 1).padStart(2, '0')}.test.js`);
  const { out, reruns } = await unit(t, { failing });
  assert.equal(reruns.length, 10, JSON.stringify(reruns.map((c) => c.command)));
  assert.equal(out.flaky.length, 10);
  assert.equal(out.status, 'fail');
  const left = out.failures.map((f) => f.file);
  assert.equal(left.length, 1, JSON.stringify(left));
  assert.equal(out.flaky.some((f) => f.file === left[0]), false);
  assert.equal(reruns.some((c) => c.files[0] === left[0]), false, 'the file past the limit was not rerun');
});

test('#146 a simulated run reruns nothing alone', async (t) => {
  const { out, calls } = await unit(t, { failing: [], mock: true, mockResult: 'fail' });
  assert.equal(calls.length, 0);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, []);
});

test('#146 a run cancelled during the reruns starts no further rerun', async (t) => {
  const ac = new AbortController();
  const { out, reruns } = await unit(t, { failing: ['test/a.test.js', 'test/b.test.js'], signal: ac.signal, abortOnRerun: () => ac.abort() });
  assert.equal(reruns.length, 1, JSON.stringify(reruns.map((c) => c.command)));
  assert.equal(out.flaky.some((f) => f.file === 'test/b.test.js'), false);
});

// ---------------------------------------------------------------------------
// E2E: two scenarios of one .feature; the gate summary line
// ---------------------------------------------------------------------------

test('#146 two failed scenarios of one .feature with different tags rerun once, grepping both tags', async (t) => {
  const cwd = tmp(t, 'suite-146g-');
  const runDir = tmp(t, 'suite-146g-run-');
  const calls = [];
  const round = [
    '  1) [chromium] › .features-gen/features/backlog.feature.spec.js:7:7 › Backlog › Kanban board @issue-223 ',
    '',
    '    Error: boom',
    '',
    '  2) [chromium] › .features-gen/features/backlog.feature.spec.js:20:7 › Backlog › List view @issue-224 ',
    '',
    '    Error: boom',
    '',
    '  2 failed',
    '',
  ].join('\n');
  const run = async ({ command, logFile }) => {
    calls.push(String(command));
    if (calls.length === 1) { fs.appendFileSync(logFile, round); return { code: 1, timedOut: false, error: null }; }
    fs.appendFileSync(logFile, '  2 passed (3.0s)\n');
    return { code: 0, timedOut: false, error: null };
  };
  const out = await runSuite({ command: 'npm run test:e2e -- --grep "@issue-1(?![0-9])|@smoke"', cwd, runDir, round: 1, run, logName: 'e2e-1', timeoutMs: 60e3 });
  assert.equal(calls.length, 2, JSON.stringify(calls));
  assert.ok(calls[1].includes('@issue-223(?![0-9])') && calls[1].includes('@issue-224(?![0-9])'), calls[1]);
  assert.doesNotMatch(calls[1], /@smoke/);
  assert.equal(out.status, 'pass');
  assert.deepEqual(out.flaky.map((f) => f.file), ['features/backlog.feature']);
  assert.equal(out.flaky[0].failures.length, 2);
});

test('#146 the gate summary counts the flaky files, singular and plural', () => {
  const suite = (flaky) => suiteLines({ kind: 'suite', status: 'pass', failures: [], preexisting: [], flaky });
  assert.match(suite([{ file: 'test/a.test.js' }]), /- 1 file flaky under load not counted/);
  assert.match(suite([{ file: 'test/a.test.js' }, { file: 'test/b.test.js' }]), /- 2 files flaky under load not counted/);
  assert.doesNotMatch(suite([]), /flaky/);
});
