// Acceptance tests for #171: an install on the `stable` branch is told when a new release is out and
// can update in one click. Written before the code: packages/engine/domains/workspace/release-check.js
// is loaded inside each test.
//
// The contract these tests expect from packages/engine/domains/workspace/release-check.js (temporary
// git repositories with a bare `origin` that has `main` and `stable`, nothing fetched from the network,
// the install and the restart injected with the same names as app-update.js #279):
// - checkRelease({ appDir, packaged = false, enabled, currentVersion, repoUrl, releasesUrl }) -> Promise
//   or value of:
//   - { status: 'update', branch, head, remote, version, changelog }: a source checkout whose HEAD is
//     not origin/stable's commit (`git ls-remote origin refs/heads/stable`, no API). `version` is the
//     remote package.json's "version" ("1.3.0"); `changelog` the text of that version's entry of the
//     remote CHANGELOG.md (`## [1.3.0] - …` up to the next `## [`), without older entries.
//   - { status: 'current' }: HEAD is origin/stable's commit.
//   - { status: 'off' }: the check does not apply. `enabled` is the Settings switch
//     (settings.releaseCheck.enabled): undefined = the default, on for a checkout on `stable`, off for
//     `main` (or any other branch); true / false force it.
//   - { status: 'error', reason }: the check failed (offline, origin unreachable). Never throws; the
//     banner says nothing for it.
//   - packaged: true -> { status: 'download', version, url } when the latest `v*` tag of `repoUrl`
//     (git ls-remote --tags, default the GitHub repository) is newer than `currentVersion`; `url` is
//     the release's page (`${releasesUrl}/tag/v1.3.0`, default
//     https://github.com/eduardogalbiati/craftorio/releases); { status: 'current' } otherwise. A
//     packaged app never updates itself.
// - updateFromStable({ appDir, install, relaunch }) -> Promise of { ok: true, from, to, version,
//   installed } or { ok: false, reason } (nothing changed): fetch origin stable, fast-forward the app
//   folder to origin/stable, install({ cwd: appDir }) only when package-lock.json changed, then
//   relaunch(). Refused (reason names it) with uncommitted local changes ("uncommitted") or when
//   origin/stable is not a fast-forward ("fast-forward"); a failed install puts the app folder back on
//   the previous commit and does not relaunch.
// - checkDue({ lastCheckAt, now }) -> boolean: true with no check yet or 24 h after the last one (the
//   daily timer of packages/engine/service/areas/app-update.js; it also checks at start).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../domains/workspace/release-check');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// git with an isolated config, so the machine's settings never change a result (as app-update-279)
function gitEnv(t) {
  const cfgDir = tmp(t, 'relchk-gitcfg-');
  const cfg = path.join(cfgDir, 'config');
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

function write(dir, files) {
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
}

const pkg = (version) => `${JSON.stringify({ name: 'craftorio', version }, null, 2)}\n`;
const CHANGELOG_120 = '# Changelog\n\n## [1.2.0] - 2026-11-29\n\n> Redesigned screens.\n\n### Added\n- Old feature of 1.2.0 (#140).\n';
const CHANGELOG_130 = '# Changelog\n\n## [1.3.0] - 2026-12-06\n\n> Stable installs hear about new releases.\n\n### Added\n- **Release check** for installs on stable (#171).\n\n'
  + '## [1.2.0] - 2026-11-29\n\n> Redesigned screens.\n\n### Added\n- Old feature of 1.2.0 (#140).\n';

// A bare `origin` with `main` and `stable` on release 1.2.0 (tag v1.2.0), the app folder cloned on
// `branch`, and a developer clone that can publish release 1.3.0 to origin's stable (tag v1.3.0).
function setup(t, { branch = 'stable' } = {}) {
  const git = gitEnv(t);
  const root = tmp(t, 'relchk-');
  const origin = path.join(root, 'origin.git');
  const dev = path.join(root, 'dev');
  const appDir = path.join(root, 'app');
  git(root, 'init', '-q', '--bare', origin);
  fs.mkdirSync(dev);
  git(dev, 'init', '-q');
  write(dev, { 'package.json': pkg('1.2.0'), 'package-lock.json': '{"lockfileVersion":3}\n', 'CHANGELOG.md': CHANGELOG_120, 'a.txt': 'one\n' });
  git(dev, 'add', '.');
  git(dev, 'commit', '-q', '-m', 'release 1.2.0');
  git(dev, 'tag', 'v1.2.0');
  git(dev, 'remote', 'add', 'origin', origin);
  git(dev, 'push', '-q', 'origin', 'main', 'main:stable', '--tags');
  git(root, 'clone', '-q', '--branch', branch, origin, appDir);
  const from = git(appDir, 'rev-parse', 'HEAD');
  // Deploy moves stable to the new release
  const release = ({ lockChange = false } = {}) => {
    write(dev, { 'package.json': pkg('1.3.0'), 'CHANGELOG.md': CHANGELOG_130, 'b.txt': 'new\n' });
    if (lockChange) write(dev, { 'package-lock.json': '{"lockfileVersion":3,"x":1}\n' });
    git(dev, 'add', '.');
    git(dev, 'commit', '-q', '-m', 'release 1.3.0');
    git(dev, 'tag', 'v1.3.0');
    git(dev, 'push', '-q', 'origin', 'main', 'main:stable', '--tags');
    return git(dev, 'rev-parse', 'HEAD');
  };
  return { git, root, origin, dev, appDir, from, release };
}

const head = (git, dir) => git(dir, 'rev-parse', 'HEAD');

// ---- The check ---------------------------------------------------------------------------------

test('#171 check: a clone on stable behind origin/stable learns the new version and its CHANGELOG entry', async (t) => {
  const { checkRelease } = load();
  const r = setup(t);
  r.release();
  const res = await checkRelease({ appDir: r.appDir });
  assert.equal(res.status, 'update', res.reason);
  assert.equal(res.version, '1.3.0');
  assert.match(res.changelog, /Release check\*\* for installs on stable \(#171\)/);
  assert.doesNotMatch(res.changelog, /Old feature of 1\.2\.0/);
});

test('#171 check: a clone on stable at origin/stable is up to date and nothing is announced', async (t) => {
  const { checkRelease } = load();
  const r = setup(t);
  const res = await checkRelease({ appDir: r.appDir });
  assert.equal(res.status, 'current');
  assert.equal(res.version ?? null, null);
});

test('#171 check: offline (origin unreachable) the check fails silently, without throwing', async (t) => {
  const { checkRelease } = load();
  const r = setup(t);
  r.git(r.appDir, 'remote', 'set-url', 'origin', path.join(r.root, 'no-such-origin.git'));
  const res = await checkRelease({ appDir: r.appDir });
  assert.equal(res.status, 'error');
});

test('#171 check: a clone on main does not check by default, and checks when the Settings switch enables it', async (t) => {
  const { checkRelease } = load();
  const r = setup(t, { branch: 'main' });
  r.release();
  assert.equal((await checkRelease({ appDir: r.appDir })).status, 'off');
  assert.notEqual((await checkRelease({ appDir: r.appDir, enabled: true })).status, 'off');
});

test('#171 check: the Settings switch turned off stops the check on stable', async (t) => {
  const { checkRelease } = load();
  const r = setup(t);
  r.release();
  assert.equal((await checkRelease({ appDir: r.appDir, enabled: false })).status, 'off');
});

test('#171 check: a packaged app gets a link to the new release download instead of an update', async (t) => {
  const { checkRelease } = load();
  const r = setup(t);
  r.release();
  const res = await checkRelease({ packaged: true, currentVersion: '1.2.0', repoUrl: r.origin });
  assert.equal(res.status, 'download');
  assert.equal(res.version, '1.3.0');
  assert.match(res.url, /^https:\/\/github\.com\/eduardogalbiati\/craftorio\/releases\/.*1\.3\.0/);
  const same = await checkRelease({ packaged: true, currentVersion: '1.3.0', repoUrl: r.origin });
  assert.equal(same.status, 'current');
});

test('#171 check: once a day, and at start (no check yet)', () => {
  const { checkDue } = load();
  const now = Date.parse('2026-12-06T10:00:00Z');
  assert.deepEqual([
    checkDue({ lastCheckAt: null, now }),
    checkDue({ lastCheckAt: now - 23 * 3600e3, now }),
    checkDue({ lastCheckAt: now - 24 * 3600e3, now }),
  ], [true, false, true]);
});

// ---- Update now --------------------------------------------------------------------------------

test('#171 update: fast-forwards to origin/stable, installs nothing when the lockfile did not change, then restarts', async (t) => {
  const { updateFromStable } = load();
  const r = setup(t);
  const to = r.release();
  const installs = [];
  let relaunched = 0;
  const res = await updateFromStable({ appDir: r.appDir, install: async (o) => { installs.push(o); }, relaunch: () => { relaunched++; } });
  assert.equal(res.ok, true, res.reason);
  assert.equal(head(r.git, r.appDir), to);
  assert.equal(installs.length, 0);
  assert.equal(relaunched, 1);
  assert.equal(r.git(r.appDir, 'status', '--porcelain'), '');
});

test('#171 update: runs npm install in the app folder when package-lock.json changed', async (t) => {
  const { updateFromStable } = load();
  const r = setup(t);
  const to = r.release({ lockChange: true });
  const installs = [];
  const res = await updateFromStable({ appDir: r.appDir, install: async (o) => { installs.push(o); }, relaunch: () => {} });
  assert.equal(res.ok, true, res.reason);
  assert.equal(installs.length, 1);
  assert.equal(path.resolve(installs[0].cwd), path.resolve(r.appDir));
  assert.equal(head(r.git, r.appDir), to);
});

test('#171 update: refused with the reason when the app folder has local changes, nothing changed', async (t) => {
  const { updateFromStable } = load();
  const r = setup(t);
  r.release();
  fs.writeFileSync(path.join(r.appDir, 'a.txt'), 'edited by hand\n');
  let relaunched = 0;
  const res = await updateFromStable({ appDir: r.appDir, install: async () => {}, relaunch: () => { relaunched++; } });
  assert.equal(res.ok, false);
  assert.match(res.reason, /uncommitted/i);
  assert.equal(head(r.git, r.appDir), r.from);
  assert.equal(fs.readFileSync(path.join(r.appDir, 'a.txt'), 'utf8'), 'edited by hand\n');
  assert.equal(fs.existsSync(path.join(r.appDir, 'b.txt')), false);
  assert.equal(relaunched, 0);
});

test('#171 update: refused when origin/stable is not a fast-forward of the app folder', async (t) => {
  const { updateFromStable } = load();
  const r = setup(t);
  r.release();
  r.git(r.appDir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a local commit');
  const local = head(r.git, r.appDir);
  let relaunched = 0;
  const res = await updateFromStable({ appDir: r.appDir, install: async () => {}, relaunch: () => { relaunched++; } });
  assert.equal(res.ok, false);
  assert.match(res.reason, /fast-forward/i);
  assert.equal(head(r.git, r.appDir), local);
  assert.equal(relaunched, 0);
});

test('#171 update: a failed install puts the app folder back on the previous commit and does not restart', async (t) => {
  const { updateFromStable } = load();
  const r = setup(t);
  r.release({ lockChange: true });
  let relaunched = 0;
  let installs = 0;
  const res = await updateFromStable({ appDir: r.appDir, install: async () => { installs++; throw new Error('npm ERR! network'); }, relaunch: () => { relaunched++; } });
  assert.equal(res.ok, false);
  assert.equal(installs, 1);
  assert.match(res.reason, /install/i);
  assert.equal(head(r.git, r.appDir), r.from);
  assert.equal(fs.readFileSync(path.join(r.appDir, 'package-lock.json'), 'utf8'), '{"lockfileVersion":3}\n');
  assert.equal(relaunched, 0);
});
