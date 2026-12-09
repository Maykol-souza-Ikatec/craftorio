// #495 internals: testFileCounts (test-paths.js), the suite step's "same test files" check of a
// `contract: move` refactor (suite-test-files.js sameTestFiles, uncollected): the committed test files at a
// commit (the Refactor workflow: the pinned tests' commit) and at HEAD.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { testFileCounts } = require('../engine/test-paths');
const { sameTestFiles, uncollected } = require('../engine/suite-test-files');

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
const write = (dir, f) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), `// ${f}\n`); };

test('#495 a moved test file keeps the count; its old and new paths are listed', async (t) => {
  const dir = repo(t);
  fs.mkdirSync(path.join(dir, 'src/a'), { recursive: true });
  git(dir, 'mv', 'test/a.test.js', 'src/a/a.test.js');
  commit(dir);
  const counts = await testFileCounts(dir, 'main', PATTERNS);
  assert.equal(counts.before, 2);
  assert.equal(counts.after, 2);
  assert.deepEqual(counts.missing, ['test/a.test.js']);
  assert.deepEqual(counts.added, ['src/a/a.test.js']);
});

test('#495 the tests pinned before the move are on both sides when counting from the pin commit', async (t) => {
  const dir = repo(t);
  write(dir, 'test/pinned.test.js');
  commit(dir);
  const pin = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'mv', 'test/b.test.js', 'src/b.test.js');
  commit(dir);
  const counts = await testFileCounts(dir, pin, PATTERNS);
  assert.deepEqual([counts.before, counts.after, counts.missing, counts.added], [3, 3, ['test/b.test.js'], ['src/b.test.js']]);
  assert.equal((await testFileCounts(dir, 'main', PATTERNS)).after, 3, 'from the base, the pinned test would count as new');
});

test('#495 a test file moved where the suite does not run lowers the count', async (t) => {
  const dir = repo(t);
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  git(dir, 'mv', 'test/b.test.js', 'lib/b.test.js');
  commit(dir);
  const counts = await testFileCounts(dir, 'main', PATTERNS);
  assert.deepEqual([counts.before, counts.after, counts.added], [2, 1, []]);
});

test('#495 no commit, an unknown one, or not a git work tree: nothing to compare (null)', async (t) => {
  const dir = repo(t);
  assert.equal(await testFileCounts(dir, '', PATTERNS), null);
  assert.equal(await testFileCounts(dir, 'nope', PATTERNS), null);
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-495-plain-'));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  assert.equal(await testFileCounts(plain, 'main', PATTERNS), null);
});

test('#495 uncollected: the moved files the per-file counts do not name; null without per-file counts', () => {
  assert.equal(uncollected(undefined, ['src/a.test.js']), null);
  assert.deepEqual(uncollected({ 'C:\\w\\src\\a.test.js': { pass: 1 } }, ['src/a.test.js', 'src/b.test.js']), ['src/b.test.js']);
});

test('#495 sameTestFiles: a green round of a move fails when a test file is lost, passes when the count holds', async (t) => {
  const dir = repo(t);
  const events = [];
  const engine = {
    ctx: { contract: 'move', worktree_dir: dir },
    wf: { tests_paths: PATTERNS },
    mock: true,
    emitEvent: (type, data) => events.push({ type, ...data }),
  };
  const green = { kind: 'suite', status: 'pass', message: 'ok' };
  assert.equal((await sameTestFiles(engine, { id: 'suite' }, green, { from: 'main' })).status, 'pass');
  git(dir, 'rm', '-q', 'test/b.test.js');
  commit(dir);
  const out = await sameTestFiles(engine, { id: 'suite' }, green, { from: 'main' });
  assert.equal(out.status, 'fail');
  assert.match(out.message, /test\/b\.test\.js/);
  assert.equal(events[0].kind, 'suite_test_files');
  const red = { kind: 'suite', status: 'fail', message: 'red' };
  assert.equal(await sameTestFiles(engine, { id: 'suite' }, red, { from: 'main' }), red);
});

test('#495 sameTestFiles: a moved file the suite did not collect, or that runs fewer tests, fails the round', async (t) => {
  const dir = repo(t);
  git(dir, 'mv', 'test/a.test.js', 'src/a.test.js');
  commit(dir);
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent() {}, suiteBase: () => ({ dir: '/base' }) };
  const lost = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', file_counts: { 'test/b.test.js': {} } }, { from: 'main' });
  assert.equal(lost.status, 'fail');
  assert.match(lost.message, /did not collect the moved test file\(s\) src\/a\.test\.js/);
  const runFiles = async (files, cwd) => ({ status: 'pass', passed: cwd === '/base' ? 3 : 2, failed: 0 });
  const fewer = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass' }, { from: 'main', runFiles });
  assert.equal(fewer.status, 'fail');
  assert.match(fewer.message, /ran 3 test\(s\) at their old paths and 2 at their new paths/);
  assert.deepEqual([fewer.moved_tests.before, fewer.moved_tests.after], [3, 2]);
});
