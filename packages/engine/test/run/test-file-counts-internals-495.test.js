// #495 internals: testFileCounts (test-paths.js), the suite step's "same test files" check of a
// `contract: move` refactor (suite-test-files.js sameTestFiles, uncollected): the committed test files at a
// commit (the Refactor workflow: the pinned tests' commit) and at HEAD.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { testFileCounts } = require('../../engine/test-paths');
const { sameTestFiles, uncollected } = require('../../engine/suite-test-files');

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
  const runFiles = async (files, cwd) => ({ status: 'pass', scope: 'files', passed: cwd === '/base' ? 3 : 2, failed: 0 });
  const fewer = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', file_counts: { 'src/a.test.js': {} } }, { from: 'main', runFiles, command: 'npm test' });
  assert.equal(fewer.status, 'fail');
  assert.match(fewer.message, /ran 3 test\(s\) at their old paths and 2 at their new paths/);
  assert.deepEqual([fewer.moved_tests.before, fewer.moved_tests.after], [3, 2]);
});

test('#495 sameTestFiles: a command that cannot take single files runs nothing more; a round that ran the whole suite is not counted', async (t) => {
  const dir = repo(t);
  git(dir, 'mv', 'test/a.test.js', 'src/a.test.js');
  commit(dir);
  const events = [];
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent: (type, data) => events.push(data), suiteBase: () => ({ dir: '/base' }) };
  const calls = [];
  const runFiles = async (files, cwd) => { calls.push([files, cwd]); return { status: 'pass', scope: 'full', passed: cwd === '/base' ? 9 : 5, failed: 0 }; };
  const green = { status: 'pass', file_counts: { 'src/a.test.js': {} } };
  const go = await sameTestFiles(engine, { id: 'suite' }, green, { from: 'main', runFiles, command: 'go test ./...' });
  assert.equal(go.status, 'pass');
  assert.equal(calls.length, 0, 'no extra round when the command cannot run single files');
  assert.match(go.moved_tests.reason, /cannot run single test files/);
  const full = await sameTestFiles(engine, { id: 'suite' }, green, { from: 'main', runFiles, command: 'npm test' });
  assert.equal(full.status, 'pass', 'rounds that ran the whole suite are not compared');
  assert.deepEqual([full.moved_tests.before, full.moved_tests.after], [null, null]);
  assert.ok(events.some((e) => e.kind === 'suite_test_files' && /not compared/.test(e.message)));
});

test('#495 sameTestFiles: without per-file counts, the whole round must run the base suite plus the pinned tests', async (t) => {
  const dir = repo(t);
  write(dir, 'test/pinned.test.js');
  commit(dir);
  const pin = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'mv', 'test/a.test.js', 'src/a.test.js');
  commit(dir);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'counts-495-base-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  write(base, 'test/a.test.js');
  write(base, 'test/b.test.js');
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent() {}, suiteBase: () => ({ dir: base }) };
  const runs = [];
  const runFiles = async (files, cwd) => {
    runs.push(files);
    if (files == null) return { status: 'pass', scope: 'full', passed: 10, failed: 0 };
    return { status: 'pass', scope: 'files', passed: files.includes('test/pinned.test.js') ? 2 : 4, failed: 0 };
  };
  const ok = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', scope: 'full', passed: 12, failed: 0 }, { from: pin, runFiles, command: 'npm test' });
  assert.equal(ok.status, 'pass');
  assert.deepEqual([ok.whole_tests.base, ok.whole_tests.pinned, ok.whole_tests.before, ok.whole_tests.after], [10, 2, 12, 12]);
  assert.deepEqual(ok.whole_tests.pinned_files, ['test/pinned.test.js']);
  assert.equal(ok.test_files.collection, 'whole_count');
  assert.ok(runs.some((f) => f == null), 'the whole suite ran on the base');
  const lost = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass', scope: 'full', passed: 8, failed: 0 }, { from: pin, runFiles, command: 'npm test' });
  assert.equal(lost.status, 'fail');
  assert.match(lost.message, /the whole suite ran 8 test\(s\), the base's whole suite 10 plus 2 pinned .*src\/a\.test\.js/);
});

test('#495 sameTestFiles: a pin commit that does not resolve is logged, not silently passed', async (t) => {
  const dir = repo(t);
  const events = [];
  const engine = { ctx: { worktree_dir: dir }, wf: { tests_paths: PATTERNS }, emitEvent: (type, data) => events.push(data) };
  const out = await sameTestFiles(engine, { id: 'suite' }, { status: 'pass' }, { from: 'deadbeef' });
  assert.equal(out.status, 'pass');
  assert.match(out.test_files.reason, /not a commit/);
  assert.equal(events[0].level, 'warn');
  assert.equal(events[0].kind, 'suite_test_files');
});

test('#495 parseAgentReport: several reports keep every per-file count, or none when one lacks them', () => {
  const { parseAgentReport } = require('../../engine/agent-test-report');
  const line = (files) => JSON.stringify({ reporter: 'craftorio-agent', passed: 1, failed: 0, failures: [], ...(files ? { files } : {}) });
  const both = parseAgentReport([line({ 'a/x.test.js': { pass: 1 } }), line({ 'b/y.test.js': { pass: 1 } })].join('\n'));
  assert.deepEqual(Object.keys(both.files), ['a/x.test.js', 'b/y.test.js']);
  const partial = parseAgentReport([line({ 'a/x.test.js': { pass: 1 } }), line(null)].join('\n'));
  assert.equal(partial.files, undefined);
});
