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
const { makeService, allowRealRuns, gitRepo, openGateFixture, GATE_WORKFLOW } = require('./helpers');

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
    git(dev, 'tag', `v${version}`);
    git(dev, 'push', '-q', 'origin', 'main', 'main:stable', '--tags');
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

// ---- round 2 (86828fa2): the pushed check, the switch's cache, one update at a time ----------------

// the 'release:changed' results the service pushes from now on
function pushed(service, t) {
  const got = [];
  const on = (r) => got.push(r);
  service.events.on('release:changed', on);
  t.after(() => service.events.off('release:changed', on));
  return got;
}

// The app folder's fetches from origin wait until the returned `release()` is called (a marker file):
// the update is held in progress, deterministically, while the test acts. Bounded (~30 s) so a test
// that never releases it still ends.
function holdFetches(t, r) {
  const dir = tmp(t, 'relchk-hold-');
  const marker = path.join(dir, 'go').replace(/\\/g, '/');
  const script = path.join(dir, 'wait-pack.sh');
  fs.writeFileSync(script, `i=0\nwhile [ ! -f "${marker}" ] && [ "$i" -lt 300 ]; do sleep 0.1; i=$((i+1)); done\nexec git upload-pack "$@"\n`);
  r.git(r.appDir, 'config', 'remote.origin.uploadpack', `sh "${script.replace(/\\/g, '/')}"`);
  return { release: () => fs.writeFileSync(marker, '') };
}

test('#171 service: each check that did not fail is pushed as release:changed (update, then off), a failed check is not', async (t) => {
  const r = behindStable(t);
  const { service, api } = makeService(t, { appDir: r.appDir });
  const got = pushed(service, t);
  const res = await api['app-update:release-check']({});
  assert.equal(res.status, 'update', res.reason);
  assert.deepEqual(got.map((x) => [x.status, x.version]), [['update', '1.3.0']]);

  await api['settings:set']({ releaseCheck: { enabled: false } });
  assert.equal((await api['app-update:release-check']({})).status, 'off');
  assert.deepEqual(got.map((x) => x.status), ['update', 'off'], 'the switch turned off is pushed: the banner goes');

  await api['settings:set']({ releaseCheck: { enabled: true } });
  fs.rmSync(path.join(path.dirname(r.appDir), 'origin.git'), { recursive: true, force: true }); // offline
  assert.equal((await api['app-update:release-check']({})).status, 'error');
  assert.deepEqual(got.map((x) => x.status), ['update', 'off'], 'a failed check pushes nothing');
});

test('#171 service: the window\'s check (fresh: false) does not reuse a check made before the switch changed', async (t) => {
  const r = behindStable(t);
  const { api } = makeService(t, { appDir: r.appDir });
  assert.equal((await api['app-update:release-check']({})).status, 'update');
  await api['settings:set']({ releaseCheck: { enabled: false } });
  assert.equal((await api['app-update:release-check']({ fresh: false })).status, 'off');
});

test('#171 service: the start check runs from the E2E hook in simulation-only mode and is recorded as the last check', async (t) => {
  const prev = process.env.CRAFTORIO_E2E_RELEASE_CHECK;
  process.env.CRAFTORIO_E2E_RELEASE_CHECK = JSON.stringify({ branch: 'stable', version: '10.0.0', changelog: '- The hook release (#171).' });
  t.after(() => { if (prev === undefined) delete process.env.CRAFTORIO_E2E_RELEASE_CHECK; else process.env.CRAFTORIO_E2E_RELEASE_CHECK = prev; });
  const { service } = makeService(t);
  let state = null;
  for (let i = 0; i < 100 && !state?.lastCheck; i++) {
    state = await service.api['app-update:release-state']({});
    if (!state.lastCheck) await new Promise((res) => setTimeout(res, 50));
  }
  assert.equal(state.enabled, true);
  assert.equal(state.lastCheck?.status, 'update');
  assert.equal(state.lastCheck?.version, '10.0.0');
});

test('#171 service: Update now is refused on a packaged app and on a host that cannot restart itself, the folder untouched', async (t) => {
  const r = behindStable(t);
  const packaged = makeService(t, { appDir: r.appDir, isPackaged: true, relaunch: () => { throw new Error('must not restart'); } });
  const noRelaunch = makeService(t, { appDir: r.appDir });
  allowRealRuns(t, packaged.api); // after both services: makeService sets simulation-only again
  allowRealRuns(t, noRelaunch.api);
  await assert.rejects(async () => packaged.api['app-update:release-update']({}), /packaged/i);
  await assert.rejects(async () => noRelaunch.api['app-update:release-update']({}), /cannot restart itself/i);
  assert.equal(r.git(r.appDir, 'rev-parse', 'HEAD'), r.from);
});

test('#171 service: one update at a time: a second Update now is refused while the first runs, and the app shows as updating', async (t) => {
  const r = behindStable(t);
  let relaunched = 0;
  const { api } = makeService(t, { appDir: r.appDir, relaunch: () => { relaunched++; } });
  allowRealRuns(t, api);
  const hold = holdFetches(t, r);
  const first = api['app-update:release-update']({});
  first.catch(() => {});
  try {
    await assert.rejects(async () => api['app-update:release-update']({}), /already updating/i);
    assert.equal((await api['app-update:state']({})).updating, true);
  } finally { hold.release(); }
  const res = await first;
  assert.equal(res.ok, true, res.reason);
  assert.equal(relaunched, 1);
  assert.equal((await api['app-update:state']({})).updating, false);
});

test('#171 service: a run that started during the update holds the restart back, and the answer says the folder is on the new release', async (t) => {
  const r = behindStable(t);
  let relaunched = 0;
  const { service, api } = makeService(t, { appDir: r.appDir, relaunch: () => { relaunched++; } });
  fs.writeFileSync(path.join(service.workspace().workflows, 'gate-fixture.yaml'), GATE_WORKFLOW);
  allowRealRuns(t, api);
  const hold = holdFetches(t, r);
  const update = api['app-update:release-update']({}); // no run in progress: nothing confirmed
  update.catch(() => {});
  try {
    await openGateFixture(t, service, api, gitRepo(t)); // a run the owner never confirmed, waiting at its gate
    assert.equal(api['runs:active']().length, 1);
  } finally { hold.release(); }
  const res = await update;
  assert.equal(res.ok, false);
  assert.match(res.reason, /did not restart/i);
  assert.match(res.reason, /new release/i);
  assert.equal(relaunched, 0);
  assert.notEqual(r.git(r.appDir, 'rev-parse', 'HEAD'), r.from, 'the folder already moved to the release');
});
