// #120 internals (review round 1): an issue counts only on its own target. A project's local issue
// (no url) is never commented on or reopened on a repository the project got later: a platform issue
// is created there instead. A local issue's updates append only their head line (no repeated report),
// and a reopened local issue loses the `archived` label, as a restore does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fixture, commit } = require('../worktree-helpers');
const health = require('../../domains/project/base-health');
const local = require('../../domains/backlog/local-backlog');
const { parseFailures } = require('../../engine/suite-step');

const PROJECT = 'rust-target-120';

let saved;
test.beforeEach(() => {
  saved = { locks: process.env.CRAFTORIO_LOCKS_DIR, inherit: process.env.CRAFTORIO_SUITE_SLOT };
  delete process.env.CRAFTORIO_SUITE_SLOT;
  saved.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bht120-locks-'));
  process.env.CRAFTORIO_LOCKS_DIR = saved.dir;
});
test.afterEach(() => {
  for (const [k, v] of [['CRAFTORIO_LOCKS_DIR', saved.locks], ['CRAFTORIO_SUITE_SLOT', saved.inherit]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(saved.dir, { recursive: true, force: true, maxRetries: 3 });
});

function tmpWs(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'bht120-ws-'));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 3 }));
  fs.mkdirSync(path.join(ws, 'backlog'), { recursive: true });
  return ws;
}

const LOG = [
  'running 1 test',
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
  'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s',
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

function fakeGh() {
  const calls = [];
  const bodies = []; // what each --body-file held when gh read it (gh gets the path, not the text)
  const exec = async (cli, a) => {
    calls.push([cli, ...a]);
    const at = a.indexOf('--body-file');
    if (at >= 0 && fs.existsSync(a[at + 1])) bodies.push(fs.readFileSync(a[at + 1], 'utf8'));
    if (a.includes('create')) return 'https://github.com/o/r/issues/7\n';
    if (a.includes('label')) return '[]';
    return '';
  };
  return { calls, bodies, exec };
}

test('#120 a local issue is not updated on a repository added later: a platform issue is created there', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const r1 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  assert.deepEqual(r1.issues.map((x) => [x.action, x.url]), [['created', null]]);

  const gh = fakeGh();
  const r2 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', platform: 'github', ghRepo: 'o/r', exec: gh.exec }));
  assert.deepEqual(r2.issues.map((x) => [x.action, x.url]), [['created', 'https://github.com/o/r/issues/7']]);
  const words = gh.calls.map((c) => c.join(' '));
  assert.ok(!words.some((w) => / issue (comment|reopen) /.test(w)), words.join('\n'));

  // the next check updates the platform's issue, by its url
  const gh2 = fakeGh();
  const r3 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', platform: 'github', ghRepo: 'o/r', exec: gh2.exec }));
  assert.deepEqual(r3.issues.map((x) => [x.action, x.url]), [['updated', 'https://github.com/o/r/issues/7']]);
  assert.ok(!gh2.calls.some((c) => c.includes('create')), 'not created again');
});

test('#120 red again after a green check, once the project has a repository: a platform issue is created (no reopen), and the next update says still red', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const r1 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  assert.deepEqual(r1.issues.map((x) => [x.action, x.url]), [['created', null]]);
  const green = await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true, runSuite: async () => ({ failures: [], log: 'test result: ok. 1 passed' }) }));
  assert.equal(green.status, 'green');
  commit(f.repo, 'lib.rs', '// red again\n', 'break it again');

  const gh = fakeGh();
  const r2 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', platform: 'github', ghRepo: 'o/r', exec: gh.exec }));
  assert.equal(r2.status, 'red');
  assert.deepEqual(r2.issues.map((x) => [x.action, x.url]), [['created', 'https://github.com/o/r/issues/7']]);
  const words = gh.calls.map((c) => c.join(' '));
  assert.ok(!words.some((w) => / issue (comment|reopen) /.test(w)), words.join('\n'));

  const gh2 = fakeGh();
  const r3 = await health.runBaseCheck(ws, args(f, { onRed: 'issue', platform: 'github', ghRepo: 'o/r', exec: gh2.exec }));
  assert.deepEqual(r3.issues.map((x) => [x.action, x.url]), [['updated', 'https://github.com/o/r/issues/7']]);
  const words2 = gh2.calls.map((c) => c.join(' '));
  assert.ok(!words2.some((w) => / issue reopen /.test(w)), words2.join('\n'));
  assert.ok(words2.some((w) => / issue comment /.test(w)), words2.join('\n'));
  assert.ok(gh2.bodies.some((b) => b.includes('Still red on the base.')), gh2.bodies.join('\n---\n'));
  assert.ok(!gh2.bodies.some((b) => b.includes('Red again on the base.')), gh2.bodies.join('\n---\n'));
});

test('#120 a local issue updated by later checks gets only their head line, not the report again', async (t) => {
  const f = rustRepo(t);
  if (!f) return t.skip('no scratch folder for a git fixture');
  const ws = tmpWs(t);
  const dir = path.join(ws, 'backlog');
  await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  const first = local.readLocalIssues(dir, PROJECT)[0].body;
  for (let i = 0; i < 3; i++) await health.runBaseCheck(ws, args(f, { onRed: 'issue', local: true }));
  const body = local.readLocalIssues(dir, PROJECT)[0].body;
  assert.ok(body.startsWith(first.trimEnd()), 'the first report stays');
  assert.equal(body.split('Still red on the base.').length - 1, 3);
  assert.equal(body.split('Filed by the orchestrator').length - 1, 1, 'the report is not repeated');
});

test('#120 reopening an archived local issue drops the archived label, as a restore does', (t) => {
  const ws = tmpWs(t);
  const dir = path.join(ws, 'backlog');
  const { number } = local.createLocalIssue(dir, PROJECT, { title: 'Red on the base: x', labels: ['bug'], body: 'b' });
  local.archiveLocalIssues(dir, PROJECT, { numbers: [number] });
  local.reopenLocalIssue(dir, PROJECT, number);
  const [issue] = local.readLocalIssues(dir, PROJECT);
  assert.equal(issue.state, 'open');
  assert.equal(issue.closedAt, undefined);
  assert.ok(!issue.labels.some((l) => /archived/i.test(l.name || l)), JSON.stringify(issue.labels));
  assert.ok(issue.labels.some((l) => (l.name || l) === 'bug'));
});
