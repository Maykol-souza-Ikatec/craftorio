// #570: a `type: suite` step has no limit on its total time by default (owner: a suite is
// deterministic; its total time is not a reason to stop it). Only a step `timeout:` a person wrote
// in their own workflow cuts a round, and the bundled workflows write none in their suite steps.
// packages/engine/engine/suite-step.js (runSuite → its round's `run`, runCommand) and workflows/*.yaml.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { runCommand, runSuite } = require('../../engine/suite-step');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

function tmp(t, prefix = 'suite-570-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

// every `type: suite` step of a workflow, wherever it is nested
function suiteSteps(node, found = []) {
  if (Array.isArray(node)) node.forEach((n) => suiteSteps(n, found));
  else if (node && typeof node === 'object') {
    if (node.type === 'suite') found.push(node);
    Object.values(node).forEach((v) => suiteSteps(v, found));
  }
  return found;
}

test('#570 runSuite without a step timeout: the round runs with no limit on its total time', async (t) => {
  const runDir = tmp(t);
  const cwd = tmp(t);
  const seen = [];
  const run = async ({ timeoutMs, logFile }) => {
    seen.push(timeoutMs);
    fs.appendFileSync(logFile, 'ℹ pass 3\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null };
  };
  const out = await runSuite({ command: 'npm test', cwd, runDir, round: 1, run });
  assert.equal(out.status, 'pass');
  assert.equal(seen.length, 1);
  assert.equal(Number.isFinite(seen[0]), false, `the round was given a total limit of ${seen[0]} ms`);
});

test('#570 runSuite without a step timeout, with a measured history: still no total limit', async (t) => {
  const runDir = tmp(t);
  const cwd = tmp(t);
  const file = path.join(tmp(t), 'suite-durations.json');
  const seen = [];
  const run = async ({ timeoutMs, logFile }) => {
    seen.push(timeoutMs);
    fs.appendFileSync(logFile, 'ℹ pass 3\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null };
  };
  // three measured rounds of 4 minutes: before #570 they made a limit of 3× their median
  fs.writeFileSync(file, JSON.stringify({ 'p\nnpm test': [4 * 60e3, 4 * 60e3, 4 * 60e3] }));
  await runSuite({ command: 'npm test', cwd, runDir, round: 1, run, history: { file, project: 'p' } });
  assert.equal(seen.length, 1);
  assert.equal(Number.isFinite(seen[0]), false, `the round was given a total limit of ${seen[0]} ms`);
});

test('#570 runSuite with a step timeout a person wrote: the round is still cut at it', async (t) => {
  const runDir = tmp(t);
  const cwd = tmp(t);
  const seen = [];
  const run = async ({ timeoutMs, logFile }) => {
    seen.push(timeoutMs);
    fs.appendFileSync(logFile, 'ℹ pass 3\nℹ fail 0\n');
    return { code: 0, timedOut: false, error: null };
  };
  await runSuite({ command: 'npm test', cwd, runDir, round: 1, run, timeoutMs: 45 * 60e3 });
  assert.deepEqual(seen, [45 * 60e3]);
});

test('#570 runCommand with no total limit: a process that keeps printing runs to its end', async (t) => {
  const dir = tmp(t);
  const script = path.join(dir, 'moving.js');
  fs.writeFileSync(script, "let n = 0;\nconst t = setInterval(() => { console.log(`tick ${++n}`); if (n === 10) { clearInterval(t); console.log('done'); } }, 50);\n");
  const logFile = path.join(dir, 'out.log');
  const r = await runCommand({ command: `"${process.execPath}" "${script}"`, cwd: dir, env: process.env, timeoutMs: null, logFile, sweep: false });
  assert.equal(r.timedOut, false, fs.readFileSync(logFile, 'utf8'));
  assert.equal(r.code, 0);
  assert.match(fs.readFileSync(logFile, 'utf8'), /done/);
});

for (const file of fs.readdirSync(path.join(ROOT, 'workflows')).filter((f) => f.endsWith('.yaml')).sort()) {
  test(`#570 ${file}: no suite step carries a fixed limit on its total time`, () => {
    const wf = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', file), 'utf8'));
    // a timeout the person running it chooses (an input, release.yaml's time budget) is not fixed
    const fixed = suiteSteps(wf.steps || []).filter((s) => s.timeout != null && !/\binputs\./.test(String(s.timeout))).map((s) => `${s.id}: timeout ${s.timeout}`);
    assert.deepEqual(fixed, []);
  });
}
