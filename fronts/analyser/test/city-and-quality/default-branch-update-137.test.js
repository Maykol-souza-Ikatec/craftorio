// #137: updateDefaultBranch(folder) brings the project's default branch up to its remote before the Architecture
// report reads it, and says why when it does not. Seam: the exported function, on real git repositories in temp
// dirs (a bare origin, an upstream clone pushing to it, the project's clone). The cases the acceptance tests do not
// reach: nothing to bring (dirty or on another branch, only ahead, no remote), a fetch that fails, and a default
// branch resolved without origin/HEAD (a remote added by hand).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { updateDefaultBranch } = require('@craftorio/engine/domains/project/default-branch-update');
const { behindRemote, tmp } = require('../helpers/behind-remote-137');

test('#137 a clean checkout behind its remote is fast-forwarded and the remote\'s commit is the one analyzed', async (t) => {
  const repo = behindRemote(t);
  const merged = repo.advance();
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.branch, 'main');
  assert.equal(out.from, repo.start);
  assert.equal(out.to, merged);
  assert.equal(out.commit, merged);
  assert.equal(out.reason, null);
  assert.equal(repo.sha('main'), merged);
});

test('#137 uncommitted changes with nothing to bring: ok, no reason, the checkout untouched', async (t) => {
  const repo = behindRemote(t);
  repo.write('src/util.js', 'module.exports = "wip";\n');
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.reason, null);
  assert.equal(out.commit, repo.start);
  assert.equal(fs.readFileSync(path.join(repo.folder, 'src', 'util.js'), 'utf8'), 'module.exports = "wip";\n', 'the change is kept');
});

test('#137 another branch checked out with nothing to bring: ok, no reason, the checkout stays on its branch', async (t) => {
  const repo = behindRemote(t);
  repo.local('checkout', '-q', '-b', 'feature');
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.reason, null);
  assert.equal(out.branch, 'main');
  assert.equal(out.commit, repo.start);
  assert.equal(repo.local('rev-parse', '--abbrev-ref', 'HEAD'), 'feature');
});

test('#137 a local main only ahead of its remote: ok, nothing moved, the local commit analyzed', async (t) => {
  const repo = behindRemote(t);
  repo.write('src/local.js', 'module.exports = 1;\n');
  const local = repo.commit('local only');
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.reason, null);
  assert.equal(out.from, local);
  assert.equal(out.to, local);
  assert.equal(out.commit, local);
  assert.equal(repo.sha('main'), local);
});

test('#137 a repository with no remote: ok, the local branch analyzed', async (t) => {
  const repo = behindRemote(t);
  repo.local('remote', 'remove', 'origin');
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.reason, null);
  assert.equal(out.commit, repo.start);
});

test('#137 a fetch that fails: not ok, reason fetch-failed, main untouched and its commit named', async (t) => {
  const repo = behindRemote(t);
  repo.advance();
  // origin now points at a folder that is not a repository
  repo.local('remote', 'set-url', 'origin', path.join(tmp(t, 'arch137-gone-'), 'missing.git'));
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'fetch-failed');
  assert.equal(out.commit, repo.start);
  assert.equal(repo.sha('main'), repo.start);
  assert.equal(String(out.text || '').includes(repo.start.slice(0, 7)), true, `names the commit: ${out.text}`);
});

test('#137 the default branch is found without origin/HEAD (a remote added by hand) and fast-forwarded', async (t) => {
  const repo = behindRemote(t);
  repo.local('remote', 'set-head', 'origin', '--delete');
  assert.throws(() => repo.local('rev-parse', '--verify', '--quiet', 'refs/remotes/origin/HEAD'), 'no origin/HEAD');
  const merged = repo.advance();
  const out = await updateDefaultBranch(repo.folder);
  assert.equal(out.ok, true);
  assert.equal(out.branch, 'main');
  assert.equal(out.commit, merged);
  assert.equal(repo.sha('main'), merged);
});

test('#137 a folder that is not a git repository: not ok, reason not-git, no commit', async (t) => {
  const out = await updateDefaultBranch(tmp(t, 'arch137-plain-'));
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'not-git');
  assert.equal(out.commit, null);
});
