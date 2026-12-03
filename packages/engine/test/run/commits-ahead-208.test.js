// #208 templates.js `commits_ahead(dir, base)`: how many commits a checkout has ahead of its base (origin/<base>, else
// the local <base>), which ends a Security run with nothing to merge before pr_open. -1 when unknown (no folder or base,
// git fails, the checkout is the base branch itself). Through evalExpr/render, as a workflow's `when:` reads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { render, evalExpr } = require('../../engine/run/templates');

// an empty global config of its own: git on Windows refuses os.devNull (`\\.\nul`) as GIT_CONFIG_GLOBAL
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ahead208-cfg-'));
fs.writeFileSync(path.join(CONFIG_DIR, 'config'), '');
process.on('exit', () => fs.rmSync(CONFIG_DIR, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: path.join(CONFIG_DIR, 'config'), GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function tmp(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function repo(t) {
  const dir = tmp(t, 'ahead208');
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  return dir;
}
const commit = (dir, name) => {
  fs.writeFileSync(path.join(dir, name), `${name}\n`);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', name);
};
const ahead = (dir, base) => Number(render('{{ dir | commits_ahead(base) }}', { dir, base }));

test('#208 commits_ahead is -1 without a folder, a missing folder or no base', (t) => {
  const dir = repo(t);
  assert.equal(ahead('', 'main'), -1);
  assert.equal(ahead(path.join(dir, 'missing'), 'main'), -1);
  assert.equal(ahead(dir, ''), -1);
});

test('#208 commits_ahead is -1 when the checkout is the base branch itself (no branch of the run\'s own)', (t) => {
  const dir = repo(t);
  commit(dir, 'b.txt');
  assert.equal(ahead(dir, 'main'), -1);
});

test('#208 commits_ahead is -1 in a folder that is not a git checkout or whose base does not exist', (t) => {
  assert.equal(ahead(tmp(t, 'nogit208'), 'main'), -1);
  const dir = repo(t);
  git(dir, 'checkout', '-q', '-b', 'fix');
  assert.equal(ahead(dir, 'develop'), -1);
});

test('#208 commits_ahead is 0 on a branch equal to the base, and the `when:` of the workflow is true', (t) => {
  const dir = repo(t);
  git(dir, 'checkout', '-q', '-b', 'security/fix-208');
  assert.equal(ahead(dir, 'main'), 0);
  assert.equal(evalExpr('(worktree_dir | commits_ahead(inputs.base_branch)) == 0', { worktree_dir: dir, inputs: { base_branch: 'main' } }), true);
});

test('#208 commits_ahead counts the branch\'s commits ahead of the local base', (t) => {
  const dir = repo(t);
  git(dir, 'checkout', '-q', '-b', 'fix');
  commit(dir, 'b.txt');
  commit(dir, 'c.txt');
  assert.equal(ahead(dir, 'main'), 2);
  assert.equal(evalExpr('(worktree_dir | commits_ahead(\'main\')) == 0', { worktree_dir: dir }), false);
});

test('#208 commits_ahead reads origin/<base> first: a branch equal to the merged remote base has nothing ahead', (t) => {
  const origin = repo(t);
  const dir = tmp(t, 'clone208');
  git(dir, 'clone', '-q', origin, '.');
  // another change merged upstream: origin/main moves past the local main, the run's branch is taken from it
  commit(origin, 'merged.txt');
  git(dir, 'fetch', '-q', 'origin');
  git(dir, 'checkout', '-q', '-b', 'fix', 'origin/main');
  assert.equal(ahead(dir, 'main'), 0, 'nothing ahead of origin/main, though it is 1 ahead of the local main');
  commit(dir, 'fix.txt');
  assert.equal(ahead(dir, 'main'), 1);
});
