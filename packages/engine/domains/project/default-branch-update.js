// @ts-check
// #137: the project's default branch brought up to its remote before the Architecture report reads it.
// updateDefaultBranch(folder) fetches origin/<base> and fast-forwards the local <base> (engine/worktree.js
// compareWithOrigin + fastForwardBase), only when <base> is checked out, clean (tracked files) and simply behind.
// Anything else leaves the checkout exactly as it is (never a reset, a stash or a checkout) and says why, naming
// the commit the report analyzes: the local <base>. Result: { ok, branch, from, to, commit, reason, text } with
// reason null | 'not-git' | 'no-remote' | 'other-branch' | 'dirty' | 'fetch-failed' | 'diverged' | 'not-moved'.

const {
  compareWithOrigin,
  currentBranch,
  fastForwardBase,
  repoRoot,
  tryGit,
} = require('../../engine/worktree');
const { defaultBase } = require('../local/local-push');

const REASONS = ['diverged', 'dirty', 'fetch-failed', 'no-remote', 'not-git', 'not-moved', 'other-branch'];

const short = (sha) => (sha ? String(sha).slice(0, 7) : 'no commit');

async function updateDefaultBranch(folder) {
  const root = await repoRoot(folder);
  if (!root) return { ok: false, branch: null, from: null, to: null, commit: null, reason: 'not-git', text: 'The project folder is not a git repository.' };
  const branch = await defaultBase(root);
  const tip = () => tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`], root);
  const from = await tip();
  const stay = (reason, why) => ({
    ok: false, branch, from, to: from, commit: from, reason,
    text: `${why}: the local ${branch} was not updated, the report analyzes it at ${short(from)}.`,
  });
  if (!(await tryGit(['remote', 'get-url', 'origin'], root))) return stay('no-remote', 'The project has no remote');
  const current = await currentBranch(root);
  if (current !== branch) return stay('other-branch', `The checkout is on ${current ? `the branch ${current}` : 'a detached HEAD'}, not ${branch}`);
  if (await tryGit(['status', '--porcelain', '--untracked-files=no'], root)) return stay('dirty', 'The checkout has uncommitted changes');
  const { ahead, behind, compared, fetchError } = await compareWithOrigin({ root, base: branch });
  if (fetchError || !compared) return stay('fetch-failed', `Could not fetch origin/${branch} (${fetchError || 'not tracked here'})`);
  if (ahead) return stay('diverged', `The local ${branch} has diverged from origin/${branch} (${ahead} ahead, ${behind} behind)`);
  if (behind) {
    const moved = await fastForwardBase({ repo: root, base: branch });
    if (!moved.moved) return stay('not-moved', `Could not fast-forward ${branch} (${moved.reason})`);
  }
  const to = await tip();
  return { ok: true, branch, from, to, commit: to, reason: null, text: from === to ? `${branch} is up to date at ${short(to)}.` : `${branch} was fast-forwarded from ${short(from)} to ${short(to)}.` };
}

module.exports = {
  REASONS,
  updateDefaultBranch,
};
