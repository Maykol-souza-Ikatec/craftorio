// #495 internals (review round 3): the "same test files" check of a `contract: move` refactor when the base
// moves during the run (a local run rebases the branch on the local base before each suite round): the
// test files the base itself added or removed are left out of both sides (test-paths.js testFileCounts,
// `base_moved`), a whole-suite comparison with a base checkout at another commit is not made, and a round
// that timed out gives no count (suite-test-files.js sameTestFiles).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { testFileCounts } = require('../../engine/test-paths');
const { sameTestFiles } = require('../../engine/suite-test-files');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const PATTERNS = ['test/**/*.test.js', 'src/**/*.test.js'];
const write = (dir, f) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), `// ${f}\n`); };
const commit = (dir) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'change'); };

// main: a, b tests; run: pinned test (the pin commit), then a moved to src/; main then adds c and drops b,
// and the run is rebased on it
function movedBase(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-495-moved-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, 'init', '-q');
  for (const f of ['src/a.js', 'test/a.test.js', 'test/b.test.js']) write(dir, f);
  commit(dir);
  git(dir, 'switch', '-q', '-c', 'run');
  write(dir, 'test/pinned.test.js');
  commit(dir);
  const pin = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'mv', 'test/a.test.js', 'src/a.test.js');
  commit(dir);
  git(dir, 'switch', '-q', 'main');
  write(dir, 'test/c.test.js');
  git(dir, 'rm', '-q', 'test/b.test.js');
  commit(dir);
  git(dir, 'switch', '-q', 'run');
  git(dir, 'rebase', '-q', 'main');
  return { dir, pin, main: git(dir, 'rev-parse', 'main') };
}

test('#495 the base\'s own test file changes since the pin are left out of the move check', async (t) => {
  const { dir, pin, main } = movedBase(t);
  const blind = await testFileCounts(dir, pin, PATTERNS);
  assert.deepEqual(blind.added.sort(), ['src/a.test.js', 'test/c.test.js'], 'without the base, its new test counts as the refactor\'s');
  const counts = await testFileCounts(dir, pin, PATTERNS, { base: ['main'] });
  assert.deepEqual([counts.before, counts.after], [2, 2]);
  assert.deepEqual(counts.missing, ['test/a.test.js']);
  assert.deepEqual(counts.added, ['src/a.test.js']);
  assert.deepEqual(counts.base_moved.paths.sort(), ['test/b.test.js', 'test/c.test.js']);
  assert.equal(counts.base_moved.to, main);
  const still = await testFileCounts(dir, pin, PATTERNS, { base: ['nope', main] });
  assert.equal(still.base_moved.to, main, 'the first ref that resolves');
});

test('#495 a base that did not move leaves nothing out; one that does not resolve leaves base_moved null', async (t) => {
  const { dir } = movedBase(t);
  const head = git(dir, 'rev-parse', 'HEAD');
  const same = await testFileCounts(dir, head, PATTERNS, { base: ['main'] });
  assert.deepEqual(same.base_moved.paths, []);
  assert.equal((await testFileCounts(dir, head, PATTERNS, { base: ['nope'] })).base_moved, null);
});

test('#495 sameTestFiles: a green round on a moved base passes; the round\'s base commit is the base', async (t) => {
  const { dir, pin, main } = movedBase(t);
  const events = [];
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, mock: true, emitEvent: (type, data) => events.push(data) };
  const out = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', base_commit: main }, { from: pin });
  assert.equal(out.status, 'pass', out.message);
  assert.deepEqual(out.test_files.base_moved.paths.sort(), ['test/b.test.js', 'test/c.test.js']);
  assert.ok(events.some((e) => /base's own test file changes/.test(e.message)));
  const byBranch = await sameTestFiles({ ...engine, worktree: { base: 'main', remote: false } }, { id: 'suite' }, { status: 'pass' }, { from: pin });
  assert.equal(byBranch.status, 'pass', 'the run\'s base branch when the round has no base commit');
});

test('#495 sameTestFiles: a base checkout at another commit than the base under the branch is not compared', async (t) => {
  const { dir, pin, main } = movedBase(t);
  const old = git(dir, 'rev-parse', 'main~1');
  const calls = [];
  const runFiles = async (files) => { calls.push(files); return { status: 'pass', scope: files ? 'files' : 'full', passed: 1, failed: 0 }; };
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent() {}, suiteBase: () => ({ dir, commit: old }) };
  const out = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', scope: 'full', passed: 50, failed: 0, base_commit: main }, { from: pin, runFiles, command: 'npm test' });
  assert.equal(out.status, 'pass');
  assert.match(out.whole_tests.reason, /the base moved/);
  assert.ok(!calls.some((f) => f == null), 'the stale base checkout\'s whole suite does not run');
});

test('#495 sameTestFiles: a base suite that timed out gives no count instead of failing the move', async (t) => {
  const { dir, pin, main } = movedBase(t);
  const runFiles = async (files) => (files ? { status: 'pass', scope: 'files', passed: 1, failed: 0 } : { status: 'fail', scope: 'full', passed: 3, failed: 0, timed_out: true });
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent() {}, suiteBase: () => ({ dir, commit: main }) };
  const out = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', scope: 'full', passed: 50, failed: 0, base_commit: main }, { from: pin, runFiles, command: 'npm test' });
  assert.equal(out.status, 'pass', out.message);
  assert.equal(out.whole_tests.base, null);
  assert.match(out.whole_tests.reason, /gave no test count/);
});
