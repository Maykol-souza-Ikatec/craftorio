// #495: the Refactor workflow's `move` kind (`edits_tests: paths` on the developer): a turn may move or rename a
// test file, or change only the module paths of its require/import lines; anything else is refused.
// Acceptance tests written before the code. Seam assumed (chosen here, the developer implements it):
// - test-paths.js changedTestFiles(snap, { bases, pathsOnly: true }) returns, sorted, only the test files whose
//   change is NOT a path-only change (the files the guard refuses); [] when every change is allowed:
//   - a test file moved or renamed (git similarity: content equal apart from require/import lines) to a path the
//     snapshot's test patterns match (the project's tests_paths);
//   - a test file changed in place, where every changed line is a require(...) / import ... from line whose only
//     difference is the module path;
//   - refused: an assertion change, a new or deleted test file, a `.skip`, a move to a path the patterns do not
//     match, a require/import line whose imported names change (a renamed export).
// Without `pathsOnly` the function answers as before (#71, test-paths.test.js): every changed test file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../engine/test-paths');
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const PATTERNS = ['test/**/*.test.js', 'src/**/*.test.js'];
const BASES = ['refs/heads/main'];

const APP_TEST = [
  "const test = require('node:test');",
  "const assert = require('node:assert/strict');",
  "const { one } = require('../src/app');",
  '',
  "test('one is 1', () => {",
  '  assert.equal(one(), 1);',
  '});',
  '',
].join('\n');
const ESM_TEST = [
  "import test from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { two } from '../src/two.js';",
  '',
  "test('two is 2', () => {",
  '  assert.equal(two(), 2);',
  '});',
  '',
].join('\n');

// git mv into a folder that may not exist yet
function mv(dir, from, to) {
  fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  git(dir, 'mv', from, to);
}

function write(dir, file, text) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

// a repository on main (production files and two tests), with the run's branch `feat` checked out
function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-paths-move-495-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, 'init', '-q');
  write(dir, 'src/app.js', 'exports.one = () => 1;\n');
  write(dir, 'src/two.js', 'export const two = () => 2;\n');
  write(dir, 'test/app.test.js', APP_TEST);
  write(dir, 'test/two.test.js', ESM_TEST);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'switch', '-q', '-c', 'feat');
  return dir;
}

// the developer's turn: `change(dir)` edits the worktree, then it is committed
async function refusedAfter(t, change) {
  const { snapshot, changedTestFiles } = load();
  const dir = makeRepo(t);
  const snap = await snapshot(dir, PATTERNS);
  change(dir);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'refactor');
  return changedTestFiles(snap, { bases: BASES, pathsOnly: true });
}

test('#495 move: a test file moved unchanged next to its module passes', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    mv(dir, 'test/two.test.js', 'src/two/two.test.js');
  });
  assert.deepEqual(refused, []);
});

test('#495 move: a test file moved with its require path updated passes', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    fs.mkdirSync(path.join(dir, 'src', 'app'), { recursive: true });
    git(dir, 'mv', 'src/app.js', 'src/app/index.js');
    git(dir, 'mv', 'test/app.test.js', 'src/app/app.test.js');
    write(dir, 'src/app/app.test.js', APP_TEST.replace("require('../src/app')", "require('./index')"));
  });
  assert.deepEqual(refused, []);
});

test('#495 move: a caller\'s test changed only in its require / import paths passes', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    fs.mkdirSync(path.join(dir, 'src', 'lib'), { recursive: true });
    git(dir, 'mv', 'src/app.js', 'src/lib/app.js');
    git(dir, 'mv', 'src/two.js', 'src/lib/two.js');
    write(dir, 'test/app.test.js', APP_TEST.replace("require('../src/app')", "require('../src/lib/app')"));
    write(dir, 'test/two.test.js', ESM_TEST.replace("from '../src/two.js'", "from '../src/lib/two.js'"));
  });
  assert.deepEqual(refused, []);
});

test('#495 move: a test file moved to a path the suite does not run is refused', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    mv(dir, 'test/two.test.js', 'lib/two.check.js');
  });
  assert.equal(refused.includes('test/two.test.js'), true, `refused: ${JSON.stringify(refused)}`);
});

test('#495 move: a changed assertion is refused, even in a moved file', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    write(dir, 'test/app.test.js', APP_TEST.replace('assert.equal(one(), 1);', 'assert.equal(one(), 2);'));
    git(dir, 'mv', 'test/two.test.js', 'src/two.test.js');
    write(dir, 'src/two.test.js', ESM_TEST.replace("'../src/two.js'", "'./two.js'").replace('assert.equal(two(), 2);', 'assert.ok(two());'));
  });
  // the moved file is named by its new path (its old path may be listed too)
  assert.deepEqual(
    [refused.includes('test/app.test.js'), refused.includes('src/two.test.js')],
    [true, true],
    `refused: ${JSON.stringify(refused)}`,
  );
});

test('#495 move: a deleted test file is refused', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    git(dir, 'rm', '-q', 'test/app.test.js');
  });
  assert.deepEqual(refused, ['test/app.test.js']);
});

test('#495 move: a new test file is refused', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    write(dir, 'test/extra.test.js', "require('node:test')('extra', () => {});\n");
  });
  assert.deepEqual(refused, ['test/extra.test.js']);
});

test('#495 move: a test turned off with .skip is refused', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    write(dir, 'test/app.test.js', APP_TEST.replace("test('one is 1'", "test.skip('one is 1'"));
  });
  assert.deepEqual(refused, ['test/app.test.js']);
});

test('#495 move: a renamed export in a caller\'s test (only its require line changes) is refused', async (t) => {
  const refused = await refusedAfter(t, (dir) => {
    write(dir, 'src/app.js', 'exports.first = () => 1;\n');
    write(dir, 'test/app.test.js', APP_TEST.replace("const { one } = require('../src/app');", "const { first: one } = require('../src/app');"));
  });
  assert.deepEqual(refused, ['test/app.test.js']);
});

test('#495 keep: without pathsOnly a pure move is still a change (edits_tests: false is unchanged)', async (t) => {
  const { snapshot, changedTestFiles } = load();
  const dir = makeRepo(t);
  const snap = await snapshot(dir, PATTERNS);
  mv(dir, 'test/two.test.js', 'src/two/two.test.js');
  git(dir, 'commit', '-q', '-m', 'move');
  const changed = await changedTestFiles(snap, { bases: BASES });
  assert.equal(changed.includes('src/two/two.test.js'), true, JSON.stringify(changed));
});
