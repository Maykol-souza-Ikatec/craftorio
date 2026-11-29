// @ts-check
// #137: the project's default branch brought up to its remote before the Architecture report reads it; #169: before
// the Security tab's tools run too, and when the app reads a run's PR merged (service/areas/run-meta.js).
// Two calls on the same folder at once share one update (they would fight over git's locks).
// updateDefaultBranch(folder) takes the branch the report analyzes (architecture-facts.js defaultBranch), compares
// it with origin (engine/worktree.js checkLocalBase, which fetches) and fast-forwards it (fastForwardBase) when it
// is simply behind, checked out and clean (tracked files). A branch with nothing to bring (equal, only ahead, no
// remote) is fine as it is. Anything else leaves the checkout exactly as it is (never a reset, a stash or a
// checkout) and says why, naming the commit the report analyzes: the local branch. Result:
// { ok, branch, from, to, commit, reason, text } with reason null (ok) | 'not-git' | 'other-branch' | 'dirty' |
// 'fetch-failed' | 'diverged' | 'not-moved'; git failing on the way is 'fetch-failed' too (never a rejection).
// hasCommit(folder, sha) (#169): whether the local default branch already contains `sha` (no network): a merge
// already brought needs no update.

const {
  checkLocalBase,
  currentBranch,
  fastForwardBase,
  repoRoot,
  tryGit,
} = require('../../engine/worktree');
const { defaultBranch } = require('./architecture-facts');

const REASONS = ['diverged', 'dirty', 'fetch-failed', 'not-git', 'not-moved', 'other-branch'];

const short = (sha) => (sha ? String(sha).slice(0, 7) : 'no commit');
const commits = (n) => `${n} commit${n === 1 ? '' : 's'}`;

// #169: the updates in flight, repository root → its promise
const inFlight = new Map();

async function updateDefaultBranch(folder) {
  const root = await repoRoot(folder);
  if (!root) return { ok: false, branch: null, from: null, to: null, commit: null, reason: 'not-git', text: 'The project folder is not a git repository.' };
  const key = String(root);
  if (!inFlight.has(key)) {
    const failed = (e) => ({ ok: false, branch: null, from: null, to: null, commit: null, reason: 'fetch-failed', text: String(e?.message || e).split('\n')[0] });
    inFlight.set(key, updateRoot(root).catch(failed).finally(() => inFlight.delete(key)));
  }
  return { ...(await inFlight.get(key)) };
}

async function hasCommit(folder, sha) {
  if (!sha) return false;
  const root = await repoRoot(folder);
  const target = root ? await defaultBranch(root).catch(() => null) : null;
  if (!target || target.ref !== `refs/heads/${target.branch}`) return false;
  return (await tryGit(['merge-base', '--is-ancestor', String(sha), target.ref], root)) !== null;
}

async function updateRoot(root) {
  const target = await defaultBranch(root);
  const branch = target?.branch || null;
  const tip = () => (target ? tryGit(['rev-parse', '--verify', '--quiet', `${target.ref}^{commit}`], root) : null);
  const from = await tip();
  const kept = (text) => ({ ok: true, branch, from, to: from, commit: from, reason: null, text });
  const stay = (reason, why) => ({
    ok: false, branch, from, to: from, commit: from, reason,
    text: `${why}: the local ${branch} was not updated, the report analyzes it at ${short(from)}.`,
  });
  // no local default branch (no commit, or only origin's): nothing to move here
  if (!target || target.ref !== `refs/heads/${branch}`) return kept(`The report analyzes ${target ? target.ref : 'no commit'} at ${short(from)}.`);
  const check = await checkLocalBase({ repo: root, base: branch });
  if (!check || check.state === 'no-remote') return kept(`The project has no remote: the report analyzes the local ${branch} at ${short(from)}.`);
  const { state, ahead, behind } = check;
  if (state === 'fetch-failed') return stay('fetch-failed', `Could not fetch origin/${branch} (${check.reason})`);
  if (state === 'diverged') return stay('diverged', `The local ${branch} has diverged from origin/${branch} (${commits(ahead)} ahead, ${commits(behind)} behind)`);
  if (state === 'equal') return kept(`${branch} is up to date at ${short(from)}.`);
  if (state === 'ahead') return kept(`The local ${branch} is ${commits(ahead)} ahead of origin/${branch}, nothing to bring: the report analyzes it at ${short(from)}.`);
  // behind: only a clean checkout of the branch moves
  const current = await currentBranch(root);
  if (current !== branch) return stay('other-branch', `The checkout is on ${current ? `the branch ${current}` : 'a detached HEAD'}, not ${branch}`);
  if (await tryGit(['status', '--porcelain', '--untracked-files=no'], root)) return stay('dirty', 'The checkout has uncommitted changes');
  const moved = await fastForwardBase({ repo: root, base: branch });
  if (!moved.moved) return stay('not-moved', `Could not fast-forward ${branch} (${moved.reason})`);
  const to = await tip();
  return { ok: true, branch, from, to, commit: to, reason: null, text: `${branch} was fast-forwarded from ${short(from)} to ${short(to)}.` };
}

module.exports = {
  hasCommit,
  REASONS,
  updateDefaultBranch,
};
