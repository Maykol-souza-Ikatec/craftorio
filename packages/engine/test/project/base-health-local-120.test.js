// #120 internals: a project with no platform repository (a local folder, as the battery's rust-calc)
// files its cargo failure red on the base into its local backlog (#35): created once, updated by a
// later check, reopened when red again after it was closed, and the "Fix the base" item names it.
// Without a way to file (no platform repository, not local), the red check says so in the log.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fixture, commit } = require('../worktree-helpers');
const health = require('../../domains/project/base-health');
const local = require('../../domains/backlog/local-backlog');
const roadmaps = require('../../domains/roadmap/roadmap');
const { parseFailures } = require('../../engine/suite-step');

const PROJECT = 'rust-local-120';

let saved;
test.beforeEach(() => {
  saved = { locks: process.env.CRAFTORIO_LOCKS_DIR, inherit: process.env.CRAFTORIO_SUITE_SLOT };
  delete process.env.CRAFTORIO_SUITE_SLOT;
  saved.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bhl120-locks-'));
  process.env.CRAFTORIO_LOCKS_DIR = saved.dir;
});
test.afterEach(() => {
  for (const [k, v] of [['CRAFTORIO_LOCKS_DIR', saved.locks], ['CRAFTORIO_SUITE_SLOT', saved.inherit]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(saved.dir, { recursive: true, force: true, maxRetries: 3 });
});

function tmpWs(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'bhl120-ws-'));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 3 }));
  fs.mkdirSync(path.join(ws, 'backlog'), { recursive: true });
  return ws;
}

const LOG = [
  '     Running unittests src/lib.rs (target/debug/deps/calc-1a2b3c4d5e6f7a8b)',
  'running 2 tests',
  'test tests::adds ... ok',
  'test tests::legacy_rounding ... FAILED',
  '',
  'failures:',
  '',
  '---- tests::legacy_rounding stdout ----',
  "thread 'tests::legacy_rounding' panicked at src/lib.rs:12:9:",
  '',
  'failures:',
  '    tests::legacy_rounding',
  '',
  'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s',
  '',
].join('\n');

function rustRepo(t) {
  const f = fixture(t, 'canonical');
  if (!f) return null;
  commit(f.repo, 'Cargo.toml', '[package]\nname = "calc"\nversion = "0.1.0"\nedition = "2021"\n', 'rust project');
  return f;
}

const args = (f, extra) => ({
  projectId: PROJECT, repo: f.repo, base: 'main', trigger: 'not-green', releaseHoldsBase: () => false,
  runSuite: async ({ cwd }) => ({ failures: parseFailures(LOG, { cwd }), log: LOG }),
  ...extra,
});

test('#120 a local project files the cargo failure into its local backlog once, then updates and reopens it', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const dir = path.join(ws, 'backlog');
  const calls = [];
  const exec = async (...a) => { calls.push(a); return ''; };

  const r1 = await health.runBaseCheck(ws, args(f, { onRed: 'fix', local: true, exec }));
  assert.equal(r1.status, 'red');
  assert.deepEqual(r1.issues.map((x) => x.action), ['created']);
  const own = local.readLocalIssues(dir, PROJECT);
  assert.equal(own.length, 1, 'one local issue');
  assert.equal(own[0].title, 'Red on the base: tests::legacy_rounding');
  assert.ok(own[0].labels.some((l) => l.name === 'bug'));
  assert.equal(calls.length, 0, 'no platform CLI runs for a local project');
  const items = roadmaps.readRoadmap(dir, PROJECT).stages.flatMap((s) => s.items).filter((x) => x?.inputs?.mode === 'auto');
  assert.equal(items.length, 1, 'one fix item');
  assert.deepEqual(items[0].issues.map((i) => i.number), [own[0].number]);

  const r2 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  assert.deepEqual(r2.issues.map((x) => x.action), ['updated']);
  const after = local.readLocalIssues(dir, PROJECT);
  assert.equal(after.length, 1, 'not filed again');
  assert.match(after[0].body, /Still red on the base/);

  // green, the issue closed with its fix, then red again: the same local issue reopens
  await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true, runSuite: async () => ({ failures: [], log: 'ok' }) }));
  local.closeLocalIssue(dir, PROJECT, own[0].number);
  const r3 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  assert.deepEqual(r3.issues.map((x) => x.action), ['reopened']);
  const reopened = local.readLocalIssues(dir, PROJECT);
  assert.equal(reopened.length, 1);
  assert.equal(reopened[0].state, 'open');
  assert.equal(reopened[0].closedAt, undefined);
});

test('#120 a red check with nowhere to file says so in the log', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const lines = [];
  const r = await health.runBaseCheck(ws, args(f, { onRed: 'issue', log: (level, m) => lines.push(`${level} ${m}`) }));
  assert.equal(r.status, 'red');
  assert.deepEqual(r.issues, []);
  assert.ok(lines.some((l) => /^warn .*nothing filed/.test(l)), lines.join('\n'));
  assert.equal(local.readLocalIssues(path.join(ws, 'backlog'), PROJECT), null, 'no local issue without `local`');
});
