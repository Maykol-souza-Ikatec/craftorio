// #495 internals: testFileCounts (test-paths.js), the suite step's "same test files" check of a
// `contract: move` refactor (machine-steps.js sameTestFiles): the committed test files where the branch
// left its base and at HEAD.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { testFileCounts } = require('../engine/test-paths');
const { methods } = require('../engine/run/machine-steps');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const PATTERNS = ['test/**/*.test.js', 'src/**/*.test.js'];

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-495-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, 'init', '-q');
  for (const f of ['src/a.js', 'test/a.test.js', 'test/b.test.js']) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), `// ${f}\n`);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'switch', '-q', '-c', 'run');
  return dir;
}

const commit = (dir) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'change'); };

test('#495 a moved test file keeps the count; its old and new paths are listed', async (t) => {
  const dir = repo(t);
  fs.mkdirSync(path.join(dir, 'src/a'), { recursive: true });
  git(dir, 'mv', 'test/a.test.js', 'src/a/a.test.js');
  commit(dir);
  const counts = await testFileCounts(dir, ['refs/heads/main'], PATTERNS);
  assert.equal(counts.before, 2);
  assert.equal(counts.after, 2);
  assert.deepEqual(counts.missing, ['test/a.test.js']);
  assert.deepEqual(counts.added, ['src/a/a.test.js']);
});

test('#495 a test file moved where the suite does not run lowers the count', async (t) => {
  const dir = repo(t);
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  git(dir, 'mv', 'test/b.test.js', 'lib/b.test.js');
  commit(dir);
  const counts = await testFileCounts(dir, ['refs/heads/main'], PATTERNS);
  assert.deepEqual([counts.before, counts.after, counts.added], [2, 1, []]);
});

test('#495 no base ref, or not a git work tree: nothing to compare (null)', async (t) => {
  const dir = repo(t);
  assert.equal(await testFileCounts(dir, ['refs/heads/nope'], PATTERNS), null);
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-495-plain-'));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  assert.equal(await testFileCounts(plain, ['refs/heads/main'], PATTERNS), null);
});

test('#495 sameTestFiles: a green round of a move fails when a test file is lost, passes when the count holds', async (t) => {
  const dir = repo(t);
  const events = [];
  const engine = {
    ...methods,
    ctx: { contract: 'move', worktree_dir: dir },
    wf: { tests_paths: PATTERNS },
    baseRefs: () => ['refs/heads/main'],
    emitEvent: (type, data) => events.push({ type, ...data }),
  };
  const green = { kind: 'suite', status: 'pass', message: 'ok' };
  assert.equal((await engine.sameTestFiles({ id: 'suite' }, green)).status, 'pass');
  git(dir, 'rm', '-q', 'test/b.test.js');
  commit(dir);
  const out = await engine.sameTestFiles({ id: 'suite' }, green);
  assert.equal(out.status, 'fail');
  assert.match(out.message, /test\/b\.test\.js/);
  assert.equal(events[0].kind, 'suite_test_files');
  const red = { kind: 'suite', status: 'fail', message: 'red' };
  assert.equal(await engine.sameTestFiles({ id: 'suite' }, red), red);
});
