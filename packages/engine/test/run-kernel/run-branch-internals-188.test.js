// #188 internals: checkout.js ensureRunBranch, the branch the PR steps push (ctx.run_branch).
// - a worktree on a branch: that branch;
// - a detached worktree with a developer step that named its branch (a resume whose branch is checked out
//   elsewhere, a worktree recreated for a PR fix): that branch, and no run/<run id> branch is created;
// - a detached worktree with no developer step (Security's fixers): put on run/<run id>;
// - a switch git refuses: logged, and the branch a step output names instead.
// Real git in a temporary folder; no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { commit, git, removeTemp } = require('../worktree-helpers');
const { methods } = require('../../engine/run/checkout');

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-branch-188-'));
  t.after(() => removeTemp(dir));
  git(dir, 'init', '-q');
  commit(dir, 'a.txt', 'a');
  return dir;
}

function host(dir, steps = {}) {
  const events = [];
  const run = {
    worktree: { dir },
    runId: '20261130-000000-abcd1234',
    ctx: { steps, run_branch: '' },
    wf: { steps: Object.keys(steps).map((id) => ({ id })) },
    emitEvent: (type, data) => events.push({ type, ...data }),
  };
  return { run, events };
}

const branches = (dir) => git(dir, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter(Boolean).sort();

test('#188 a worktree on a branch: the run branch is that branch', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '-c', 'feat/x');
  const { run } = host(dir);
  assert.equal(await methods.ensureRunBranch.call(run), 'feat/x');
  assert.equal(run.ctx.run_branch, 'feat/x');
});

test('#188 a detached worktree whose developer named its branch: that branch, no run/<id> created', async (t) => {
  const dir = repo(t);
  git(dir, 'branch', 'feat/dev');
  git(dir, 'switch', '-q', '--detach');
  const { run } = host(dir, { develop: { output: { branch: 'feat/dev', summary: 's' } } });
  assert.equal(await methods.ensureRunBranch.call(run), 'feat/dev');
  assert.deepEqual(branches(dir), ['feat/dev', 'main']);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD', 'the worktree is left as it was');
});

test('#188 a detached worktree with no developer step: put on run/<run id>', async (t) => {
  const dir = repo(t);
  git(dir, 'switch', '-q', '--detach');
  const { run, events } = host(dir, { fix_dependency: { output: { branch: 'free text', summary: 's' } } });
  assert.equal(await methods.ensureRunBranch.call(run), `run/${run.runId}`);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), `run/${run.runId}`);
  assert.ok(events.some((e) => /detached HEAD/.test(e.message || '')));
});

test('#188 a switch git refuses: logged as a warning, and the branch a step output names', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-branch-188-nogit-'));
  t.after(() => removeTemp(dir));
  const { run, events } = host(dir, { fix_code: { output: { branch: 'fix/code', summary: 's' } } });
  assert.equal(await methods.ensureRunBranch.call(run), 'fix/code');
  assert.ok(events.some((e) => e.level === 'warn' && /could not put the detached HEAD/.test(e.message || '')));
});
