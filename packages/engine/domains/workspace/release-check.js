// @ts-check
// The stable branch's release check (#171): an install from source clones `stable`, which the Deploy
// moves to each published release (.github/workflows/deploy.yml). checkRelease compares the checkout's
// HEAD with origin/stable (`git ls-remote`, no API, no account) and, when a release is out, reads its
// version (package.json) and its CHANGELOG.md entry at origin/stable; a packaged app compares its
// version with the repository's latest `v*` tag and gets the release page's link instead.
// updateFromStable is the one-click update: the same fast-forward, install and rollback as the
// Self-healing update (#279, app-update.js fastForward), then the restart. No service here: install
// and relaunch are injected (packages/engine/service/areas/app-update.js wires them, with the daily
// timer, checkDue). Nothing throws: a failed check (offline) is { status: 'error' }, which says nothing.
// Only a release is taken: origin/stable must be the commit of a `v*` tag (only an admin creates one, by the
// repository's ruleset), else the check announces nothing ({ status: 'error', reason }) and Update now is
// refused with the reason, nothing changed (releaseTagOf). Pushing to `stable` alone never updates an app.

const os = require('os');
const { execFile } = require('child_process');
const appUpdate = require('./app-update');
const { compareSemver, releaseSemver } = require('../releases/semver');

const DAY_MS = 24 * 60 * 60 * 1000;
const GIT_TIMEOUT_MS = 30000;
const FETCH_TIMEOUT_MS = 120000;
const STABLE = 'stable';
const REPO_URL = 'https://github.com/eduardogalbiati/craftorio.git';
const RELEASES_URL = 'https://github.com/eduardogalbiati/craftorio/releases';

// git that never waits for a password prompt nor a dead network longer than the timeout
function git(cwd, args, timeout = GIT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout, windowsHide: true, maxBuffer: 8e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; reject(err); return; }
      resolve(String(stdout).trim());
    });
  });
}

/**
 * The `v*` tag of origin whose commit is `sha` (`git ls-remote --tags`: an annotated tag by its peeled
 * commit), null when none: `sha` is then no release.
 * @param {string} appDir
 * @param {string} sha
 */
async function releaseTagOf(appDir, sha) {
  const out = await git(appDir, ['ls-remote', '--tags', 'origin', 'refs/tags/v*']);
  const commits = new Map();
  for (const line of out.split('\n')) {
    const m = /^([0-9a-f]{40,64})\s+refs\/tags\/(v[^\s^]+)(\^\{\})?$/.exec(line.trim());
    if (!m) continue;
    // the peeled line (annotated tag) names the commit; a lightweight tag's own line already does
    if (m[3] || !commits.has(m[2])) commits.set(m[2], m[1]);
  }
  for (const [tag, commit] of commits) if (commit === sha) return tag;
  return null;
}

const notRelease = (sha) => `origin/stable (${String(sha).slice(0, 7)}) is not a release: no v* tag points at it. `
  + 'The app updates only to a tagged release; nothing was changed.';

// The checkout's branch (`git rev-parse --abbrev-ref HEAD`), null outside a git checkout.
async function branchOf(appDir) {
  try { return await git(appDir, ['rev-parse', '--abbrev-ref', 'HEAD']); } catch { return null; }
}

// The switch's default: on for a checkout on `stable`, off on any other branch.
const defaultEnabled = (branch) => branch === STABLE;

// The CHANGELOG.md entry of `version`: from its `## [x.y.z]` heading (left out) up to the next `## [`.
function changelogEntry(text, version) {
  const lines = String(text || '').split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## ['));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}

const versionOf = (pkgText) => {
  try { return String(JSON.parse(pkgText).version || '') || null; } catch { return null; }
};

// A packaged app: the repository's latest release tag (pre-releases left out) against its version.
async function checkPackaged({ currentVersion, repoUrl = REPO_URL, releasesUrl = RELEASES_URL }) {
  const out = await git(os.tmpdir(), ['ls-remote', '--tags', repoUrl]);
  const versions = out.split('\n')
    .map((l) => /refs\/tags\/(v[^\s^]+)$/.exec(l.trim())?.[1])
    .map((tag) => releaseSemver(tag))
    .filter((v) => v && !v.includes('-'));
  const latest = versions.sort(compareSemver).pop();
  const current = releaseSemver(currentVersion);
  if (!latest || (current && compareSemver(latest, current) <= 0)) return { status: 'current' };
  return { status: 'download', version: latest, url: `${releasesUrl}/tag/v${latest}` };
}

// The E2E hook's answer (CRAFTORIO_E2E_RELEASE_CHECK, simulation only): `branch`, `version` and
// `changelog` stand for the checkout's branch and what origin/stable carries; no git.
function checkSimulated({ simulated, enabled, currentVersion }) {
  const { branch = STABLE, version, changelog = '' } = simulated;
  if (!(enabled ?? defaultEnabled(branch))) return { status: 'off', branch };
  const v = releaseSemver(version);
  const current = releaseSemver(currentVersion);
  if (!v || (current && compareSemver(v, current) <= 0)) return { status: 'current', branch };
  return { status: 'update', branch, version: v, changelog: String(changelog) };
}

/**
 * Whether a new release is out: { status: 'update', branch, head, remote, version, changelog } |
 * { status: 'current' } | { status: 'off' } | { status: 'download', version, url } (packaged) |
 * { status: 'error', reason }. `enabled` is the Settings switch (undefined/null = the branch's default).
 * @param {{ appDir?: string, packaged?: boolean, enabled?: boolean | null, currentVersion?: string,
 *   repoUrl?: string, releasesUrl?: string, simulated?: { branch?: string, version?: string, changelog?: string } | null }} [opts]
 */
async function checkRelease({ appDir = '', packaged = false, enabled, currentVersion, repoUrl, releasesUrl, simulated = null } = {}) {
  try {
    if (enabled === null) enabled = undefined;
    if (simulated) return checkSimulated({ simulated, enabled, currentVersion });
    if (packaged) {
      if (enabled === false) return { status: 'off' };
      return await checkPackaged({ currentVersion, repoUrl, releasesUrl });
    }
    const branch = await branchOf(appDir);
    if (!branch) return { status: 'error', reason: 'this app does not run from a git checkout' };
    if (!(enabled ?? defaultEnabled(branch))) return { status: 'off', branch };
    const head = await git(appDir, ['rev-parse', 'HEAD']);
    const remote = (await git(appDir, ['ls-remote', 'origin', `refs/heads/${STABLE}`])).split(/\s+/)[0];
    if (!remote) return { status: 'error', reason: 'origin has no stable branch' };
    if (remote === head) return { status: 'current', branch };
    await git(appDir, ['fetch', '--no-tags', '--quiet', 'origin', STABLE], FETCH_TIMEOUT_MS);
    // a checkout already past origin/stable (a newer main) has nothing to take from it
    const contained = await git(appDir, ['merge-base', '--is-ancestor', remote, head]).then(() => true, () => false);
    if (contained) return { status: 'current', branch };
    if (!(await releaseTagOf(appDir, remote))) return { status: 'error', branch, reason: notRelease(remote) };
    const version = versionOf(await git(appDir, ['show', `${remote}:package.json`]).catch(() => ''));
    const changelog = changelogEntry(await git(appDir, ['show', `${remote}:CHANGELOG.md`]).catch(() => ''), version);
    return { status: 'update', branch, head, remote, version, changelog };
  } catch (e) {
    return { status: 'error', reason: appUpdate.firstLine(e) };
  }
}

/**
 * Update now: fast-forwards the app folder to origin/stable (fetched now), `install({ cwd })` only
 * when package-lock.json changed, back to the previous commit when it fails, then `relaunch()`.
 * { ok: true, from, to, version, installed } or { ok: false, reason } with nothing changed.
 */
async function updateFromStable({ appDir, install, relaunch }) {
  try {
    const unclean = appUpdate.refuseUnclean(appDir);
    if (unclean) return unclean;
    const accept = async (/** @type {string} */ to) => ((await releaseTagOf(appDir, to)) ? null : notRelease(to));
    const res = await appUpdate.fastForward({ appDir, fetchArgs: ['origin', STABLE], install, accept, source: 'origin/stable', sourceMain: 'origin/stable', fetch: (args) => git(appDir, args, FETCH_TIMEOUT_MS) });
    if (!res.ok) return res;
    const version = versionOf(await git(appDir, ['show', `${res.to}:package.json`]).catch(() => ''));
    try {
      await relaunch();
    } catch (e) {
      return { ok: false, reason: `the app did not restart (${appUpdate.firstLine(e)}); the app folder is on the new release: restart the app to run it` };
    }
    return { ok: true, from: res.from, to: res.to, version, installed: res.installed };
  } catch (e) {
    return { ok: false, reason: appUpdate.firstLine(e) };
  }
}

/**
 * Once a day, and at start (no check yet).
 * @param {{ lastCheckAt?: number | string | null, now?: number }} [opts]
 */
function checkDue({ lastCheckAt, now = Date.now() } = {}) {
  if (!lastCheckAt) return true;
  const at = typeof lastCheckAt === 'number' ? lastCheckAt : Date.parse(lastCheckAt);
  return !Number.isFinite(at) || now - at >= DAY_MS;
}

module.exports = {
  branchOf,
  changelogEntry,
  checkDue,
  checkRelease,
  DAY_MS,
  defaultEnabled,
  releaseTagOf,
  updateFromStable,
};
