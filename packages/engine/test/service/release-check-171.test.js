// Acceptance tests for #171 at the service seam (packages/engine/service/areas/app-update.js and
// packages/engine/service/channels/app-update.js). Written before the code.
//
// The channels these tests expect (the app folder is host.appDir, a temporary clone on `stable` of a
// bare origin; nothing fetched from the network):
// - 'app-update:release-check' (method releaseCheck) -> the result of release-check.js checkRelease
//   ({ status: 'update' | 'current' | 'off' | 'error' | 'download', version, changelog, url }), run now,
//   with the Settings switch (settings.releaseCheck.enabled) and host.isPackaged; recorded as the
//   last check.
// - 'app-update:release-state' (method releaseState) -> { enabled, lastCheck: { at, status, version } |
//   null }: `enabled` is the switch in force (the default for the branch when unsaved); what Settings ›
//   About shows without checking again.
// - 'app-update:release-update' (method releaseUpdate) -> starts release-check.js updateFromStable with
//   the area's npm install and the host's restart; refused in simulation-only mode (as app-update #279),
//   the app folder untouched.
// The area also checks at start and once a day (checkDue).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService } = require('./helpers');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function gitEnv(t) {
  const cfg = path.join(tmp(t, 'relchk-svc-gitcfg-'), 'config');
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

// an app folder on `stable`, one release (1.3.0) behind origin/stable
function behindStable(t) {
  const git = gitEnv(t);
  const root = tmp(t, 'relchk-svc-');
  const origin = path.join(root, 'origin.git');
  const dev = path.join(root, 'dev');
  const appDir = path.join(root, 'app');
  git(root, 'init', '-q', '--bare', origin);
  fs.mkdirSync(dev);
  git(dev, 'init', '-q');
  const publish = (version) => {
    fs.writeFileSync(path.join(dev, 'package.json'), `${JSON.stringify({ name: 'craftorio', version })}\n`);
    fs.writeFileSync(path.join(dev, 'CHANGELOG.md'), `# Changelog\n\n## [${version}] - 2026-12-06\n\n- Release ${version} (#171).\n`);
    git(dev, 'add', '.');
    git(dev, 'commit', '-q', '-m', `release ${version}`);
    git(dev, 'push', '-q', 'origin', 'main', 'main:stable');
  };
  git(dev, 'remote', 'add', 'origin', origin);
  publish('1.2.0');
  git(root, 'clone', '-q', '--branch', 'stable', origin, appDir);
  publish('1.3.0');
  return { git, appDir, from: git(appDir, 'rev-parse', 'HEAD') };
}

test('#171 service: release-check announces the new version on stable and Settings › About reads it as the last check', async (t) => {
  const r = behindStable(t);
  const { api } = makeService(t, { appDir: r.appDir });
  const res = await api['app-update:release-check']({});
  assert.equal(res.status, 'update', res.reason);
  assert.equal(res.version, '1.3.0');
  const s = await api['app-update:release-state']({});
  assert.equal(s.enabled, true);
  assert.equal(s.lastCheck.status, 'update');
  assert.equal(s.lastCheck.version, '1.3.0');
  assert.equal(Number.isFinite(Number(s.lastCheck.at)) || !Number.isNaN(Date.parse(s.lastCheck.at)), true);
});

test('#171 service: release-update is refused in simulation-only mode and the app folder stays where it was', async (t) => {
  const r = behindStable(t);
  const { api } = makeService(t, { appDir: r.appDir, relaunch: () => { throw new Error('must not restart'); } });
  assert.equal(typeof api['app-update:release-update'], 'function', 'the app-update:release-update channel is registered');
  await assert.rejects(async () => api['app-update:release-update']({}), /simulation/i);
  assert.equal(r.git(r.appDir, 'rev-parse', 'HEAD'), r.from);
});
