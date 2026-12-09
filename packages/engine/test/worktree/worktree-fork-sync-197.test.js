// #197 Sync a fork with the original: syncForkBase (packages/engine/engine/worktree.js) with a local <base> it
// cannot fast-forward (commits of its own) points to the Sync fork workflow (workflows/sync-fork.yaml, "Sync with
// the original" on the Projects screen) instead of only saying the local <base> was left as it is; and it never
// pushes to upstream. Acceptance tests written before the code, on throwaway repositories in os.tmpdir()
// (./worktree-helpers.js), the same fixture as worktree-fork-738.test.js: `upstream` (bare, the original, which
// rejects every push and records the attempt), `fork` (bare), `repo` (origin = fork, upstream = upstream),
// `seed` (someone pushing to the original).
//
// Assumed: the warning line (log('warn', ...)) for a local <base> with commits not in upstream/<base> names the
// Sync fork workflow: `sync-fork` or "Sync with the original".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, git, logger, scratch } = require('../worktree-helpers');

const worktree = () => require('../../engine/worktree');

function forkFixture(t) {
  const tmp = scratch(t, 'canonical');
  const upstream = path.join(tmp, 'upstream.git');
  const fork = path.join(tmp, 'fork.git');
  const seed = path.join(tmp, 'seed');
  const repo = path.join(tmp, 'repo');
  git(tmp, 'init', '-q', '--bare', upstream);
  git(tmp, 'clone', '-q', upstream, seed);
  git(seed, 'checkout', '-q', '-b', 'main');
  commit(seed, 'a.txt', 'a\n', 'init');
  git(seed, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', '--bare', upstream, fork);
  git(tmp, 'clone', '-q', '-b', 'main', fork, repo);
  git(repo, 'remote', 'add', 'upstream', upstream);
  const fresh = commit(seed, 'b.txt', 'b\n', 'upstream moved');
  git(seed, 'push', '-q', 'origin', 'main');
  const marker = path.join(tmp, 'pushed-upstream');
  const hook = path.join(upstream, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, `#!/bin/sh\necho tried > "${marker.replace(/\\/g, '/')}"\nexit 1\n`);
  fs.chmodSync(hook, 0o755);
  return { tmp, upstream, fork, seed, repo, fresh, marker };
}

const refsOf = (bare) => git(bare, 'for-each-ref', '--format=%(refname) %(objectname)');

test('#197 a local base syncForkBase cannot fast-forward points to the Sync fork workflow, not only "left as it is"', async (t) => {
  const f = forkFixture(t);
  const own = commit(f.repo, 'local.txt', 'only here\n', 'a commit of the fork');
  const { lines, log } = logger();
  await worktree().syncForkBase(f.repo, 'main', log);
  const warnings = lines.filter((l) => /^warn: worktree \(fork\): .*commits that are not in upstream\/main/.test(l));
  assert.equal(warnings.length, 1, lines.join('\n'));
  assert.match(warnings[0], /sync-fork|Sync with the original/i, 'the warning points to the Sync fork workflow');
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/main'), own, 'the local main is still left alone');
});

test('#197 syncForkBase with a diverged local base never pushes to upstream', async (t) => {
  const f = forkFixture(t);
  commit(f.repo, 'local.txt', 'only here\n', 'a commit of the fork');
  const before = refsOf(f.upstream);
  const { lines, log } = logger();
  await worktree().syncForkBase(f.repo, 'main', log);
  assert.equal(fs.existsSync(f.marker), false, `a push to upstream was tried: ${lines.join('\n')}`);
  assert.equal(refsOf(f.upstream), before, 'the original\'s refs are unchanged');
});
