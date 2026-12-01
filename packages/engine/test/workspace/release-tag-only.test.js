// Update now takes only a release: origin/stable must be the commit of a `v*` tag (release-check.js
// releaseTagOf), else the check announces nothing and the update is refused with nothing changed. The
// install takes the committed lockfile and runs only the lifecycle scripts package.json's `allowScripts`
// approves (app-update.js installDependencies). Temporary git repositories with a bare `origin`; npm injected.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const releaseCheck = require('../../domains/workspace/release-check');
const appUpdate = require('../../domains/workspace/app-update');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// git with an isolated config, the process's too (release-check.js runs git with process.env)
function gitEnv(t) {
  const cfg = path.join(tmp(t, 'reltag-cfg-'), 'config');
  fs.writeFileSync(cfg, '');
  const prev = { g: process.env.GIT_CONFIG_GLOBAL, s: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.GIT_CONFIG_GLOBAL = cfg;
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  t.after(() => {
    if (prev.g === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = prev.g;
    if (prev.s === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = prev.s;
  });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  return (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
}

const pkg = (version) => `${JSON.stringify({ name: 'craftorio', version }, null, 2)}\n`;

// origin with stable on v1.2.0, the app folder cloned on stable, a developer clone that moves stable
function setup(t) {
  const git = gitEnv(t);
  const root = tmp(t, 'reltag-');
  const origin = path.join(root, 'origin.git');
  const dev = path.join(root, 'dev');
  const appDir = path.join(root, 'app');
  git(root, 'init', '-q', '--bare', origin);
  fs.mkdirSync(dev);
  git(dev, 'init', '-q');
  fs.writeFileSync(path.join(dev, 'package.json'), pkg('1.2.0'));
  fs.writeFileSync(path.join(dev, 'package-lock.json'), '{"lockfileVersion":3}\n');
  git(dev, 'add', '.');
  git(dev, 'commit', '-q', '-m', 'release 1.2.0');
  git(dev, 'tag', 'v1.2.0');
  git(dev, 'remote', 'add', 'origin', origin);
  git(dev, 'push', '-q', 'origin', 'main', 'main:stable', '--tags');
  git(root, 'clone', '-q', '--branch', 'stable', origin, appDir);
  // stable moves to a new commit; `tag`: none, a lightweight or an annotated v1.3.0
  const move = ({ tag = null, lock = false } = {}) => {
    fs.writeFileSync(path.join(dev, 'package.json'), pkg('1.3.0'));
    if (lock) fs.writeFileSync(path.join(dev, 'package-lock.json'), '{"lockfileVersion":3,"x":1}\n');
    git(dev, 'add', '.');
    git(dev, 'commit', '-q', '-m', 'release 1.3.0');
    if (tag === 'light') git(dev, 'tag', 'v1.3.0');
    if (tag === 'annotated') git(dev, 'tag', '-a', 'v1.3.0', '-m', 'v1.3.0');
    git(dev, 'push', '-q', 'origin', 'main', 'main:stable', '--tags');
    return git(dev, 'rev-parse', 'HEAD');
  };
  return { git, appDir, from: git(appDir, 'rev-parse', 'HEAD'), move };
}

test('a stable branch moved to an untagged commit announces no update', async (t) => {
  const r = setup(t);
  r.move();
  const res = await releaseCheck.checkRelease({ appDir: r.appDir });
  assert.equal(res.status, 'error');
  assert.match(res.reason, /is not a release: no v\* tag points at it/);
});

test('Update now refuses an untagged origin/stable: no install, no restart, the folder where it was', async (t) => {
  const r = setup(t);
  r.move({ lock: true });
  let installs = 0;
  let relaunched = 0;
  const res = await releaseCheck.updateFromStable({ appDir: r.appDir, install: async () => { installs++; }, relaunch: () => { relaunched++; } });
  assert.equal(res.ok, false);
  assert.match(res.reason, /updates only to a tagged release; nothing was changed/);
  assert.deepEqual([installs, relaunched, r.git(r.appDir, 'rev-parse', 'HEAD')], [0, 0, r.from]);
});

test('Update now takes a commit with an annotated v* tag', async (t) => {
  const r = setup(t);
  const to = r.move({ tag: 'annotated' });
  assert.equal((await releaseCheck.checkRelease({ appDir: r.appDir })).status, 'update');
  const res = await releaseCheck.updateFromStable({ appDir: r.appDir, install: async () => {}, relaunch: () => {} });
  assert.equal(res.ok, true, res.reason);
  assert.equal(r.git(r.appDir, 'rev-parse', 'HEAD'), to);
});

test('releaseTagOf names the tag of a commit, null for an untagged one', async (t) => {
  const r = setup(t);
  assert.equal(await releaseCheck.releaseTagOf(r.appDir, r.from), 'v1.2.0');
  const untagged = r.move();
  assert.equal(await releaseCheck.releaseTagOf(r.appDir, untagged), null);
});

// ---- the install ---------------------------------------------------------------------------------

function appFolder(t, pkgJson) {
  const git = gitEnv(t);
  const dir = tmp(t, 'reltag-install-');
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkgJson));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3}\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'app');
  return dir;
}

test('the install runs no lifecycle script, then rebuilds only the packages allowScripts approves', async (t) => {
  const dir = appFolder(t, { name: 'app', allowScripts: { 'node-pty@1.1.0': true, 'evil-pkg': false, '@scope/native': true, '--foreground-scripts': true, 'a b': true } });
  const calls = [];
  await appUpdate.installDependencies({ cwd: dir, npm: async (args, o) => { calls.push([args.join(' '), o.cwd]); } });
  assert.deepEqual(calls.map((c) => c[0]), ['install --ignore-scripts --no-audit --no-fund', 'rebuild node-pty@1.1.0', 'rebuild @scope/native']);
  assert.equal(calls.every((c) => c[1] === dir), true);
});

test('the install fails when npm changes the committed lockfile (out of step with package.json)', async (t) => {
  const dir = appFolder(t, { name: 'app' });
  const npm = async () => { fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"changed":true}\n'); };
  await assert.rejects(appUpdate.installDependencies({ cwd: dir, npm }), /lockfile does not match the release/);
});

test('a package.json without allowScripts approves no script', (t) => {
  const dir = appFolder(t, { name: 'app' });
  assert.deepEqual(appUpdate.installSteps(dir), [['install', '--ignore-scripts', '--no-audit', '--no-fund']]);
});
