// #394: a local workflow (orchestrator.worktree.remote: false) whose base branch exists only on origin
// (packages/engine/engine/worktree.js baseRef). Throwaway repositories in os.tmpdir() (test/worktree-helpers.js):
// `origin` (bare), `repo` (the workspace clone, only `main` as a local branch) and `other` (someone pushing
// `develop` to origin). Written before the fix: the worktree started from HEAD (main) and the local merge
// then refused, "the local branch "develop" does not exist".
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { fixture, git, commit, logger } = require('./worktree-helpers');
const { prepareWorktree, mergeLocally } = require('../engine/worktree');

// `develop` pushed to origin by someone else, never fetched as a local branch in `repo`
function developOnlyOnOrigin(t) {
  const f = fixture(t, 'canonical');
  git(f.other, 'checkout', '-q', '-b', 'develop');
  const develop = commit(f.other, 'd.txt', 'd\n', 'develop work');
  git(f.other, 'push', '-q', 'origin', 'develop');
  return { ...f, develop };
}

test('#394 local workflow: a base only on origin starts the worktree from origin/<base> and the local merge succeeds', async (t) => {
  const f = developOnlyOnOrigin(t);
  const { lines, log } = logger();
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), log, remote: false });
  assert.equal(info.commit, f.develop, `the worktree starts from origin/develop's commit\n${lines.join('\n')}`);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), f.develop, 'the local develop is created from origin/develop');
  assert.ok(lines.some((l) => /created local branch "develop" from origin\/develop/.test(l)), lines.join('\n'));

  git(info.dir, 'checkout', '-q', '-b', 'test/394');
  const work = commit(info.dir, 't.txt', 't\n', 'tests');
  const merged = await mergeLocally({ repo: f.repo, dir: info.dir, base: 'develop', log });
  assert.equal(merged.commit, work);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), work, 'develop fast-forwarded to the run\'s branch');
});

test('#394 local workflow: an existing local <base> is never moved to origin/<base>', async (t) => {
  const f = developOnlyOnOrigin(t);
  git(f.repo, 'branch', 'develop', 'main'); // a local develop behind origin/develop
  const local = git(f.repo, 'rev-parse', 'refs/heads/develop');
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), remote: false, compareBase: false });
  assert.equal(info.commit, local);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), local);
});

test('#394 local workflow: a base that exists neither locally nor on origin fails before any work, naming the branch', async (t) => {
  const f = fixture(t, 'canonical');
  await assert.rejects(
    prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), remote: false }),
    /"develop"/,
  );
});
