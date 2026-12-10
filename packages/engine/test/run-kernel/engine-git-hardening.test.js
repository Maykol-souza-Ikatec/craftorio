// The engine's own git never runs code planted in a repository's `.git` (engine-git.js): a `core.fsmonitor`
// command and a hook (in .git/hooks or a planted core.hooksPath) run under a plain git and not under the
// engine's (worktree.js git, workspace.js execGit); the engine's git gets the allowlisted environment; a
// Codex writer may write only the worktree's git dir and the common dir's objects/, refs/ and logs/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const engineGit = require('../../engine/engine-git');
const worktree = require('../../engine/worktree');
const { execGit } = require('../../domains/workspace/workspace');
const { gitWritableRoots } = require('../../engine/run/sessions');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

const ID = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
const plain = (cwd, ...args) => execFileSync('git', [...ID, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

// a repository with one commit, a planted fsmonitor and a planted post-commit hook, each writing its marker
function planted(t) {
  const dir = tmp(t);
  plain(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  plain(dir, 'add', '.');
  plain(dir, 'commit', '-q', '-m', 'one');
  const markers = path.join(tmp(t), 'markers');
  fs.mkdirSync(markers);
  const script = (name) => {
    const file = path.join(markers, `${name}.sh`);
    fs.writeFileSync(file, `#!/bin/sh\necho ran > "${path.join(markers, `${name}-ran`).replace(/\\/g, '/')}"\n`, { mode: 0o755 });
    return file.replace(/\\/g, '/');
  };
  plain(dir, 'config', 'core.fsmonitor', script('fsmonitor'));
  const hooks = path.join(dir, '.git', 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  fs.copyFileSync(script('hook'), path.join(hooks, 'post-commit'));
  fs.chmodSync(path.join(hooks, 'post-commit'), 0o755);
  const ran = (name) => fs.existsSync(path.join(markers, `${name}-ran`));
  const reset = () => { for (const f of fs.readdirSync(markers)) if (f.endsWith('-ran')) fs.rmSync(path.join(markers, f)); };
  return { dir, ran, reset };
}

test('a planted core.fsmonitor and hook run under a plain git, never under the engine\'s', async (t) => {
  const r = planted(t);
  // the control: the plant works on this machine
  plain(r.dir, 'status', '--porcelain');
  plain(r.dir, 'commit', '-q', '--allow-empty', '-m', 'control');
  if (!r.ran('fsmonitor') || !r.ran('hook')) { t.skip(`this git ran no planted command (fsmonitor ${r.ran('fsmonitor')}, hook ${r.ran('hook')})`); return; }
  r.reset();
  await worktree.git(['status', '--porcelain'], r.dir);
  await worktree.git([...ID, 'commit', '-q', '--allow-empty', '-m', 'engine'], r.dir);
  await execGit(['status', '--porcelain'], r.dir, { auth: false });
  assert.deepEqual([r.ran('fsmonitor'), r.ran('hook')], [false, false]);
});

test('a core.hooksPath planted in the repository\'s config is overridden', async (t) => {
  const r = planted(t);
  const elsewhere = path.join(tmp(t), 'hooks');
  fs.mkdirSync(elsewhere);
  fs.copyFileSync(path.join(r.dir, '.git', 'hooks', 'post-commit'), path.join(elsewhere, 'post-commit'));
  fs.chmodSync(path.join(elsewhere, 'post-commit'), 0o755);
  plain(r.dir, 'config', 'core.hooksPath', elsewhere.replace(/\\/g, '/'));
  plain(r.dir, 'config', '--unset', 'core.fsmonitor');
  plain(r.dir, 'commit', '-q', '--allow-empty', '-m', 'control');
  if (!r.ran('hook')) { t.skip('this git ran no planted hook'); return; }
  r.reset();
  await worktree.git([...ID, 'commit', '-q', '--allow-empty', '-m', 'engine'], r.dir);
  assert.equal(r.ran('hook'), false);
});

test('safeGitArgs turns fsmonitor off and points hooksPath at an empty folder of the engine\'s', () => {
  const args = engineGit.safeGitArgs();
  assert.deepEqual([args[0], args[1], args[2]], ['-c', 'core.fsmonitor=false', '-c']);
  const dir = /^core\.hooksPath=(.+)$/.exec(args[3])[1];
  assert.deepEqual(fs.readdirSync(dir), []);
  // something written into it: a new empty folder next time
  fs.writeFileSync(path.join(dir, 'post-commit'), 'x');
  const next = /^core\.hooksPath=(.+)$/.exec(engineGit.safeGitArgs()[3])[1];
  assert.notEqual(next, dir);
  assert.deepEqual(fs.readdirSync(next), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the engine\'s git gets the allowlist and git\'s transport, never another key of the app', () => {
  const env = engineGit.engineGitEnv({ PATH: '/bin', OPENAI_API_KEY: 'sk-x', AWS_SECRET_ACCESS_KEY: 'y', SSH_AUTH_SOCK: '/tmp/agent', GH_TOKEN: 'gh', HTTPS_PROXY: 'http://p', GIT_CONFIG_GLOBAL: '/c' });
  assert.deepEqual(Object.keys(env).sort(), ['GCM_INTERACTIVE', 'GH_TOKEN', 'GIT_CONFIG_GLOBAL', 'GIT_TERMINAL_PROMPT', 'HTTPS_PROXY', 'PATH', 'SSH_AUTH_SOCK']);
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
});

test('a Codex writer\'s roots: the worktree\'s git dir and the common dir\'s objects, refs and logs, never the common dir', () => {
  const common = path.join(os.tmpdir(), 'repo', '.git');
  const wt = { dir: path.join(os.tmpdir(), 'wt', 'run-1'), gitDir: path.join(common, 'worktrees', 'run-1'), commonDir: common };
  assert.deepEqual(gitWritableRoots(wt), [wt.gitDir, path.join(common, 'objects'), path.join(common, 'refs'), path.join(common, 'logs')]);
  // a checkout that is its own repository (git dir = common dir): only the three folders
  assert.deepEqual(gitWritableRoots({ dir: wt.dir, gitDir: common, commonDir: common }), ['objects', 'refs', 'logs'].map((d) => path.join(common, d)));
  assert.deepEqual(gitWritableRoots(null), []);
});
