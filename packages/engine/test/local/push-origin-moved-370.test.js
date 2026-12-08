// #370: a Local run's push_main rejected because origin/main moved while the run worked. On real git
// repositories (a bare origin, the workspace clone with main checked out, someone else pushing): pushBase tells
// origin moving (rejected, moved) apart from a refusal by origin itself (a hook, a protected branch: it throws);
// rewindToOrigin puts the local main back on the fetched origin/main only when the run's branch holds every local
// commit; then the run's branch rebased onto it (resolve_merge), merged (mergeLocally) and pushed lands on origin,
// and the local main ends equal to origin/main.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { pushBase } = require('../../domains/local/local-push');
const { rewindToOrigin } = require('../../engine/base-update');
const { mergeLocally } = require('../../engine/worktree');

// No user git config (identity, hooks, aliases), as on CI.
const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '[user]\n\tname = t\n\temail = t@t\n');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function commit(cwd, file, text, msg = file) {
  fs.writeFileSync(path.join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', msg);
  return git(cwd, 'rev-parse', 'HEAD');
}

// origin (bare) + repo (the workspace clone, main checked out) + wt (the run's worktree on feat/x) + other
// (someone pushing to origin). The run's change is already merged into the local main (as push_main finds it).
async function mergedRun(t, { theirs = ['o.txt', 'o\n'] } = {}) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'push-370-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }));
  const origin = path.join(tmp, 'origin.git');
  const repo = path.join(tmp, 'repo');
  const other = path.join(tmp, 'other');
  const wt = path.join(tmp, 'wt');
  git(tmp, 'init', '-q', '--bare', origin);
  git(tmp, 'clone', '-q', origin, repo);
  git(repo, 'checkout', '-q', '-b', 'main');
  commit(repo, 'a.txt', 'a\n', 'init');
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', '-b', 'main', origin, other);
  git(repo, 'worktree', 'add', '-q', '-b', 'feat/x', wt, 'main');
  commit(wt, 'b.txt', 'b\n', 'feat: add b (#7)\n\nCloses #7');
  await mergeLocally({ repo, dir: wt, base: 'main' });
  // origin moves while the run worked (a direct fix pushed to main)
  const moved = commit(other, theirs[0], theirs[1], 'fix: direct fix');
  git(other, 'push', '-q', 'origin', 'main');
  return { tmp, origin, repo, other, wt, moved };
}

const head = (cwd, ref) => git(cwd, 'rev-parse', ref);

test('#370 pushBase: origin moved during the run is rejected and moved; origin is untouched', async (t) => {
  const f = await mergedRun(t);
  const r = await pushBase({ repo: f.repo, base: 'main' });
  assert.deepEqual([r.pushed, r.rejected, r.moved], [false, true, true]);
  assert.equal(head(f.origin, 'refs/heads/main'), f.moved);
});

test('#370 pushBase: a push origin itself refuses (a hook, a protected branch) throws with the reason, never rejected', async (t) => {
  const f = await mergedRun(t);
  git(f.repo, 'fetch', '-q', 'origin');
  git(f.repo, 'reset', '-q', '--hard', 'origin/main');
  commit(f.repo, 'c.txt', 'c\n', 'Add c');
  const hook = path.join(f.origin, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, '#!/bin/sh\necho "protected branch" >&2\nexit 1\n');
  fs.chmodSync(hook, 0o755);
  await assert.rejects(pushBase({ repo: f.repo, base: 'main' }), (e) => {
    assert.equal(e.code, 'push_refused');
    assert.match(e.message, /origin refused the push of main: .*\[remote rejected\]/);
    return true;
  });
});

test('#370 origin moved: rewind, rebase, merge and push land the run on origin/main and the local main equals it', async (t) => {
  const f = await mergedRun(t);
  const first = await pushBase({ repo: f.repo, base: 'main' });
  assert.equal(first.moved, true);

  const rw = await rewindToOrigin({ repo: f.repo, base: 'main', branch: 'feat/x' });
  assert.equal(rw.ok, true, rw.reason);
  assert.equal(rw.onto, f.moved);
  assert.equal(head(f.repo, 'refs/heads/main'), f.moved, 'the local main is back on origin/main');
  assert.equal(git(f.repo, 'status', '--porcelain', '--untracked-files=no'), '', 'its checkout follows (reset --keep)');
  assert.match(git(f.wt, 'log', '--format=%s', '-1'), /add b/, 'the run\'s branch keeps its commit');

  // resolve_merge: the developer rebases the run's branch onto the local main (no conflict here)
  git(f.wt, 'rebase', '-q', 'main');
  await mergeLocally({ repo: f.repo, dir: f.wt, base: 'main' });
  const second = await pushBase({ repo: f.repo, base: 'main' });
  assert.equal(second.pushed, true);
  assert.deepEqual(second.issues, [7]);
  assert.deepEqual(git(f.origin, 'log', '--format=%s', 'main').split('\n'), ['feat: add b (#7)', 'fix: direct fix', 'init']);
  assert.equal(head(f.repo, 'refs/heads/main'), head(f.origin, 'refs/heads/main'));
  assert.deepEqual([second.status.ahead, second.status.behind], [0, 0], 'no commit left ahead or behind');
});

test('#370 a conflicting move: the merge after the rewind conflicts (resolve_merge\'s job); once resolved it lands', async (t) => {
  const f = await mergedRun(t, { theirs: ['b.txt', 'theirs\n'] });
  assert.equal((await pushBase({ repo: f.repo, base: 'main' })).moved, true);
  assert.equal((await rewindToOrigin({ repo: f.repo, base: 'main', branch: 'feat/x' })).ok, true);
  await assert.rejects(mergeLocally({ repo: f.repo, dir: f.wt, base: 'main' }), /conflicts with the local main in b\.txt/);
  assert.equal(head(f.repo, 'refs/heads/main'), f.moved, 'a failed merge leaves the local main on origin/main');

  // resolve_merge: rebase, keep both sides, continue
  assert.throws(() => git(f.wt, 'rebase', 'main'));
  fs.writeFileSync(path.join(f.wt, 'b.txt'), 'theirs\nb\n');
  git(f.wt, 'add', 'b.txt');
  execFileSync('git', ['-c', 'core.editor=true', 'rebase', '--continue'], { cwd: f.wt, stdio: 'ignore' });
  await mergeLocally({ repo: f.repo, dir: f.wt, base: 'main' });
  assert.equal((await pushBase({ repo: f.repo, base: 'main' })).pushed, true);
  assert.equal(git(f.origin, 'show', 'main:b.txt'), 'theirs\nb');
  assert.equal(head(f.repo, 'refs/heads/main'), head(f.origin, 'refs/heads/main'));
});

test('#370 rewindToOrigin: a local main with commits that are not on the run\'s branch is left as it was', async (t) => {
  const f = await mergedRun(t);
  const another = commit(f.repo, 'z.txt', 'z\n', 'another local merge');
  const r = await rewindToOrigin({ repo: f.repo, base: 'main', branch: 'feat/x' });
  assert.equal(r.ok, false);
  assert.match(r.reason, /not on feat\/x/);
  assert.equal(head(f.repo, 'refs/heads/main'), another);
});

test('#370 rewindToOrigin: uncommitted changes where main is checked out (the owner\'s work) are never touched', async (t) => {
  const f = await mergedRun(t);
  const before = head(f.repo, 'refs/heads/main');
  fs.writeFileSync(path.join(f.repo, 'a.txt'), 'dirty\n');
  const r = await rewindToOrigin({ repo: f.repo, base: 'main', branch: 'feat/x' });
  assert.equal(r.ok, false);
  assert.match(r.reason, /uncommitted changes on main/);
  assert.equal(head(f.repo, 'refs/heads/main'), before);
  assert.equal(fs.readFileSync(path.join(f.repo, 'a.txt'), 'utf8'), 'dirty\n');
});

test('#370 rewindToOrigin: main checked out nowhere moves by compare-and-swap', async (t) => {
  const f = await mergedRun(t);
  git(f.repo, 'checkout', '-q', '--detach');
  const r = await rewindToOrigin({ repo: f.repo, base: 'main', branch: 'feat/x' });
  assert.deepEqual([r.ok, r.checkout], [true, null]);
  assert.equal(head(f.repo, 'refs/heads/main'), f.moved);
});
