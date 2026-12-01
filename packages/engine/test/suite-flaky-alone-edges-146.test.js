// #146 edges of the rerun alone after a red round (packages/engine/engine/suite-step.js rerunFailedAlone):
// an E2E scenario without a tag is not rerun; a timed-out round is #396's (no flaky rerun); a plain
// @tag is anchored. The child-process boundary (`run`) is stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runSuite, suiteMessage } = require('../engine/suite-step');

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
