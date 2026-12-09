// #279: the commit the orchestrator makes for test files a test writer left uncommitted (#209,
// packages/engine/engine/run/test-requests.js commitLeftoverTests) is a Conventional Commit,
// `test: add tests left uncommitted (#n)`, naming the run's issues. Seam: WorkflowRun.prototype.commitLeftoverTests
// on a small run state, a throwaway repository, no network.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../engine/workflow');
const { parseCommitMessage } = require('../../engine/conventional-commits');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-279t-')), 'config');
fs.writeFileSync(emptyConfig, '');
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
});
const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function repo(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'autocommit-279-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'index.js'), 'module.exports = 1;\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: base');
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'test', 'index.test.js'), "require('node:test')('x', () => {});\n");
  return dir;
}
function runState(dir, issues) {
  return Object.assign(Object.create(WorkflowRun.prototype), {
    mock: false, machine: { simulated: false }, runId: 'run-279', worktree: { dir, workDir: dir },
    ctx: { worktree_dir: dir, inputs: {}, steps: {} }, wf: {}, issues, testsAutocommitted: [], emitEvent: () => {},
  });
}
const step = { id: 'write_tests', agent: 'test_writer', commit_tests: true };

test('#279 the orchestrator\'s test commit is test: add tests left uncommitted (#n)', async (t) => {
  const dir = repo(t);
  const out = await runState(dir, [{ number: 279, url: 'https://github.com/o/r/issues/279' }]).commitLeftoverTests(step, { visits: 1 }, { committed: false });
  assert.equal(out.committed, true, JSON.stringify(out));
  assert.equal(git(dir, 'log', '-1', '--format=%s'), 'test: add tests left uncommitted (#279)');
  const p = parseCommitMessage(git(dir, 'log', '-1', '--format=%B'));
  assert.equal(p?.type, 'test');
  assert.deepEqual(p?.issues, [279]);
});

test('#279 the orchestrator\'s test commit names every issue of the run, and none without one', async (t) => {
  const many = repo(t);
  await runState(many, [{ number: 3 }, 'https://github.com/o/r/issues/4']).commitLeftoverTests(step, { visits: 1 }, { committed: false });
  assert.equal(git(many, 'log', '-1', '--format=%s'), 'test: add tests left uncommitted (#3, #4)');
  const none = repo(t);
  await runState(none, null).commitLeftoverTests(step, { visits: 1 }, { committed: false });
  assert.equal(git(none, 'log', '-1', '--format=%s'), 'test: add tests left uncommitted');
  assert.ok(parseCommitMessage(git(none, 'log', '-1', '--format=%B')));
});
