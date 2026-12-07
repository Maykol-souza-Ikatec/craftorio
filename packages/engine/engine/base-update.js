// @ts-check
// #358 the local <base> brought up to date with origin/<base> (`git pull --rebase`), nothing pushed: the engine's
// part of local-push.js's "Update and push" (domains/local/local-push.js updateAndPush, the Roadmap's banner),
// also used by sdlc-record's push_docs in Remote mode (docs-push.js pushDocs `update`) before its content check
// and push.
// - defaultBase(repo) → the repository's default branch: origin/HEAD, else the branch checked out, else main.
// - updateBase({ repo, base? }) → { root, base } | { root, base, conflict: true, files, checkout, error }: runs where
//   <base> is checked out (refused when that checkout has uncommitted changes to tracked files), or in a temporary
//   worktree when it is checked out nowhere. A conflict aborts the rebase: <base> keeps every local commit, and the
//   conflicting files are returned; any other error (no remote, no network, no credentials) is thrown.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  FETCH_TIMEOUT_MS,
  git,
  identityArgs,
  listWorktrees,
  repoRoot,
} = require('./worktree');

const tryGit = (/** @type {any[]} */ ...a) => git(...a).catch(() => null);
// A read-only query asked twice before a ref counts as missing: a git process that dies without a
// word while the machine is busy (seen under the full test suite on Windows) is not a missing branch.
const refExists = async (/** @type {string} */ repo, /** @type {string} */ ref) => {
  const args = ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`];
  return !!((await tryGit(args, repo)) || (await tryGit(args, repo)));
};

/** @param {string} repo @returns {Promise<string>} */
async function defaultBase(repo) {
  const head = await tryGit(['symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD'], repo);
  if (head) return head.replace(/^origin\//, '');
  return (await tryGit(['symbolic-ref', '--short', '-q', 'HEAD'], repo)) || 'main';
}

/**
 * @param {{ repo: string, base?: string|null }} opts
 * @returns {Promise<{ root: string, base: string, conflict?: boolean, files?: string[], checkout?: string|null, error?: string }>}
 */
async function updateBase({ repo, base = null }) {
  const root = await repoRoot(repo);
  if (!root) throw new Error(`${repo || '(no folder)'} is not a git repository.`);
  base = base || await defaultBase(root);
  if (!(await refExists(root, `refs/heads/${base}`))) throw new Error(`The local branch ${base} does not exist.`);
  const checkout = (await listWorktrees(root)).find((w) => w.branch === base);
  if (checkout && await tryGit(['status', '--porcelain', '--untracked-files=no'], checkout.dir)) {
    throw new Error(`${checkout.dir} has uncommitted changes on ${base}; commit or stash them, then update again.`);
  }
  let dir = checkout?.dir;
  let temp = null;
  if (!dir) {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-push-'));
    await git(['worktree', 'add', temp, base], root);
    dir = temp;
  }
  try {
    try {
      await git([...(await identityArgs(root)), 'pull', '--rebase', '--no-autostash', 'origin', base], dir, { timeout: FETCH_TIMEOUT_MS, auth: true });
    } catch (e) {
      const files = ((await tryGit(['diff', '--name-only', '--diff-filter=U'], dir)) || '').split('\n').filter(Boolean);
      await tryGit(['rebase', '--abort'], dir); // back to the local commits as they were
      if (!files.length) throw e; // not a conflict (network, auth): the caller shows the error
      return {
        root, base, conflict: true, files, checkout: checkout?.dir || null,
        error: `The local ${base} conflicts with origin/${base} in ${files.join(', ')}. The update was undone: the local ${base} still has every local commit.`,
      };
    }
  } finally {
    if (temp) {
      await tryGit(['worktree', 'remove', '--force', temp], root);
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
      await tryGit(['worktree', 'prune'], root);
    }
  }
  return { root, base };
}

module.exports = {
  defaultBase,
  updateBase,
};
