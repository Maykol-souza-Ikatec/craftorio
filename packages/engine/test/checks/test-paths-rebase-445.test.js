// #445 packages/engine/engine/test-paths.js `changedTestFiles` (protect_files in resolve_merge): what the turn's
// rebase onto the base brings to a protected file is not the agent's change; an edit on top still is.
// Seen in run 20261207-234313-fdb016fd: the base and the branch each retagged one of two identical
// `@issue-222 @issue-759 @smoke` lines of run-gates.feature, the rebase was clean, and the guard
// refused the result three times; the rebase stopped on the branch's first commit then staged that
// commit's version of the run's own tests, refused again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const testPaths = require('../../engine/test-paths');

const FEATURE = 'features/gates.feature';
const OWN_TEST = 'test/gates-445.test.js';
const OTHER = 'suites.json';

// two scenarios under the same tag line, far enough apart for git to merge a change to each
const filler = (name) => Array.from({ length: 6 }, (_, i) => `    And ${name} step ${i + 1}\n`).join('');
const feature = (firstTag, secondTag) => `Feature: Gates\n\n  ${firstTag}\n  Scenario: one\n${filler('one')}\n  ${secondTag}\n  Scenario: two\n${filler('two')}`;
const TAG = '@issue-222 @smoke';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'core.editor=true', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function commit(dir, message, files) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
    git(dir, 'add', file);
  }
  git(dir, 'commit', '-q', '-m', message);
}

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paths-445-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  commit(dir, 'base', { [FEATURE]: feature(TAG, TAG), [OTHER]: '{ "budget": 1 }\n' });
  return dir;
}

const check = (snap) => testPaths.changedTestFiles(snap, { bases: ['refs/heads/main'] });

// `feat` retags the second scenario, main the first: the rebase onto main merges both without a conflict
async function retagged(t) {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'feat');
  commit(dir, 'branch', { [FEATURE]: feature(TAG, `${TAG} @issue-438`) });
  git(dir, 'switch', '-q', 'main');
  commit(dir, 'main', { [FEATURE]: feature(`${TAG} @issue-423`, TAG) });
  git(dir, 'switch', '-q', 'feat');
  const snap = await testPaths.snapshot(dir, [FEATURE]);
  git(dir, 'rebase', 'main');
  assert.equal(fs.readFileSync(path.join(dir, FEATURE), 'utf8'), feature(`${TAG} @issue-423`, `${TAG} @issue-438`), 'git merged both retags');
  return { dir, snap };
}

test('#445 changedTestFiles: a clean rebase that brings the base\'s change to a protected file is not a change', async (t) => {
  const { snap } = await retagged(t);
  assert.deepEqual(await check(snap), []);
});

test('#445 changedTestFiles: an edit to a protected file on top of the rebase is still refused', async (t) => {
  const { dir, snap } = await retagged(t);
  fs.appendFileSync(path.join(dir, FEATURE), '    And a step the agent wrote\n');
  git(dir, 'commit', '-q', '-am', 'agent edit');
  assert.deepEqual(await check(snap), [FEATURE]);
});

// the branch's first commit adds its own test and conflicts with main elsewhere; its second commit
// changes that test: the rebase stopped on the first commit has the test at the first commit's version
test('#445 changedTestFiles: a rebase stopped on the branch\'s first commit does not refuse that commit\'s version of a protected file', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'feat');
  commit(dir, 'acceptance tests', { [OWN_TEST]: 'test("one", () => {});\n', [OTHER]: '{ "budget": 3 }\n' });
  commit(dir, 'more tests', { [OWN_TEST]: 'test("one", () => {});\ntest("two", () => {});\n' });
  git(dir, 'switch', '-q', 'main');
  commit(dir, 'main', { [OTHER]: '{ "budget": 2 }\n' });
  git(dir, 'switch', '-q', 'feat');
  const snap = await testPaths.snapshot(dir, [OWN_TEST]);
  assert.throws(() => git(dir, 'rebase', 'main'), undefined, 'the rebase stops on the conflict in suites.json');
  assert.deepEqual(await check(snap), []);
});
