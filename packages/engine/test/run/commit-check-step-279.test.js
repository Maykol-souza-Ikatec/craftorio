// #279: the `commit_check` guard step (packages/engine/engine/run/commit-check-step.js runCommitCheckStep) on a
// small run state (as test/check-step-dir-63.test.js): only the run's own commits are read (merges left out; a
// stacked run leaves its parent's commits out, a Remote run the origin's base and its parent's), a bad subject
// fails with the subject and the expected form, a project keeping its own convention passes, and the step is
// skipped without a checkout, in a simulated run or when no base ref exists. Throwaway repositories, no network.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../engine/workflow');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-279c-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'commit-check-279-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}
let n = 0;
const commit = (dir, message) => {
  n += 1;
  fs.writeFileSync(path.join(dir, `f${n}.txt`), `${n}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
};
// main with a commit in the repository's old habit (not the run's)
function repo(t) {
  const dir = tmp(t);
  git(dir, 'init', '-q');
  commit(dir, 'Old habit on main');
  return dir;
}

function runState(t, { dir, worktree, inputs = {}, simulated = false }) {
  return Object.assign(Object.create(WorkflowRun.prototype), {
    mock: false, machine: { simulated }, runDir: tmp(t), runId: 'run-279',
    worktree: worktree === undefined ? (dir ? { dir, workDir: dir, base: 'main' } : null) : worktree,
    ctx: { worktree_dir: dir, inputs, steps: {} },
    abort: new AbortController(), wf: {}, emitEvent: () => {},
  });
}
const check = (state, step = {}) => state.runCommitCheckStep({ id: 'commit_check', type: 'commit_check', ...step }, { visits: 2 });

test('#279 commit_check fails on the run\'s bad subject, naming it and the expected form; the base\'s commits are not the run\'s', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'run1');
  commit(dir, 'feat(releases): add the history (#274)');
  commit(dir, 'Add more stuff');
  const out = await check(runState(t, { dir, inputs: { base_branch: 'main' } }), { base: '{{ inputs.base_branch }}' });
  assert.equal(out.kind, 'commit_check');
  assert.equal(out.status, 'fail');
  assert.equal(out.round, 2);
  assert.equal(out.findings.length, 1, JSON.stringify(out.findings));
  assert.match(out.findings[0], /Add more stuff/);
  assert.match(out.message, /Add more stuff/);
  assert.match(out.message, /type\(scope\)!?: subject/);
  assert.doesNotMatch(out.message, /Old habit on main/);
});

test('#279 commit_check passes when every commit of the run parses, and leaves merge commits out', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'side');
  commit(dir, 'fix: on the side (#2)');
  git(dir, 'switch', '-q', '-c', 'run1', 'main');
  commit(dir, 'feat: the change (#1)');
  git(dir, 'merge', '-q', '--no-ff', '-m', "Merge branch 'side' into run1", 'side');
  const out = await check(runState(t, { dir }), { base: 'main' });
  assert.equal(out.status, 'pass', out.message);
  assert.deepEqual(out.findings, []);
});

test('#279 commit_check passes any message for a project keeping its own convention (commit_convention: free)', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'run1');
  fs.mkdirSync(path.join(dir, '.craftorio'));
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'commit_convention: free\n');
  commit(dir, 'Releases (#274): release candidates readable');
  const out = await check(runState(t, { dir }), { base: 'main' });
  assert.equal(out.status, 'pass', out.message);
});

test('#279 commit_check without base reads the run\'s own range: a stacked run leaves its parent\'s commits out', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'parent');
  commit(dir, 'Parent work in the old habit (#5)');
  git(dir, 'switch', '-q', '-c', 'run1');
  commit(dir, 'feat: on top of the parent (#6)');
  const ok = await check(runState(t, { dir, worktree: { dir, workDir: dir, base: 'parent' } }));
  assert.equal(ok.status, 'pass', ok.message);
  commit(dir, 'Then a bad one');
  const bad = await check(runState(t, { dir, worktree: { dir, workDir: dir, base: 'parent' } }));
  assert.equal(bad.status, 'fail');
  assert.equal(bad.findings.length, 1, JSON.stringify(bad.findings));
  assert.match(bad.findings[0], /Then a bad one/);
});

test('#279 commit_check in a Remote run leaves the origin\'s base and the parent branch out', async (t) => {
  const dir = repo(t);
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(dir, 'switch', '-q', '-c', 'parent');
  commit(dir, 'Parent work in the old habit (#5)');
  git(dir, 'update-ref', 'refs/remotes/origin/parent', 'HEAD');
  git(dir, 'switch', '-q', '-c', 'run1');
  commit(dir, 'fix: the stacked change (#6)');
  const state = runState(t, { dir, worktree: { dir, workDir: dir, base: 'main', remote: true }, inputs: { parent_branch: 'parent' } });
  const out = await check(state);
  assert.equal(out.status, 'pass', out.message);
});

test('#279 commit_check is skipped when no base ref exists, without a checkout, and in a simulated run', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'run1');
  commit(dir, 'Not conventional');
  const noRef = await check(runState(t, { dir, worktree: { dir, workDir: dir, base: 'no-such-branch' } }));
  assert.equal(noRef.status, 'skipped', noRef.message);
  assert.deepEqual(noRef.findings, []);
  const noCheckout = await check(runState(t, { dir: path.join(dir, 'missing'), worktree: null }));
  assert.equal(noCheckout.status, 'skipped');
  const simulated = await check(runState(t, { dir, simulated: true }), { base: 'main' });
  assert.equal(simulated.status, 'skipped');
});
