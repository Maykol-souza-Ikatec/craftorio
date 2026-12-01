// #198 "Clone and fork over SSH first, HTTPS only when SSH fails; repair projects whose origin cannot push".
// Acceptance tests written before the code (packages/engine/domains/workspace/workspace.js,
// packages/engine/engine/push-access.js re-exported by workspace.js). No network: git is an injected fake runner.
//
// The interface these tests assume:
// - pushableUrl(url, { run, cliLogin, credentialHelper }) →
//   Promise<{ url, transport: 'ssh' | 'https', reason: string, push?: false, fix?: string }>
//   - run(args, cwd, opts): the git runner. The SSH probe is the call whose args[0] === 'ls-remote' and whose args
//     include the SSH URL git@<host>:<path>.git; opts.env.GIT_SSH_COMMAND contains BatchMode=yes and
//     ConnectTimeout=10 (for github.com, the platform's known host, also StrictHostKeyChecking=accept-new);
//     opts.timeout is a number > 0 and <= 20000 (execGit rejects with code 'ETIMEDOUT' when it is reached).
//   - probe resolves → { url: git@host:path.git, transport: 'ssh' }, whatever gh's git_protocol (an injected
//     ghProtocol: 'https' no longer decides).
//   - probe rejects (an error, or ETIMEDOUT) → the HTTPS URL as given, transport 'https'; with the platform CLI
//     logged in (cliLogin: true) push is not false; without it (cliLogin: false, credentialHelper: null)
//     push: false and a fix naming `gh auth setup-git` (GitHub).
//   - reason: a non-empty string saying why (e.g. "SSH key found", "no SSH key: HTTPS with the gh login").
//   - an SSH URL is returned as given, transport 'ssh'.
// - cloneRepo(url, reposDir, { run, cliLogin, credentialHelper }) → { dir, cloned, transport, reason, push?, fix? }:
//   clones the URL pushableUrl chose; an HTTPS clone with cliLogin: true gets the platform CLI as THAT clone's
//   credential helper (`-c credential.<...>.helper=<cli> auth git-credential` on the clone call, or a later
//   `git config` call whose cwd is the clone's folder); never `--global`. github.com → gh, gitlab.com → glab.
// - checkPushAccess(dir, { run }): an HTTPS origin whose push dry-run fails for want of credentials while the SSH
//   probe (ls-remote on git@host:path.git) succeeds → { ok: false, switchToSsh: { url: <ssh url> } }; no
//   switchToSsh when the probe fails too, nor when the push succeeds.
// New symbols are read inside each test so a missing one fails that test, not the file.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const load = () => require('../../domains/workspace/workspace');

const GITHUB = 'https://github.com/acme/tool.git';
const GITHUB_SSH = 'git@github.com:acme/tool.git';
const GITLAB = 'https://gitlab.com/acme/tool.git';

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-ssh-198-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// a git runner: the SSH probe (ls-remote on a git@ URL) answers `ssh` ('ok' | 'denied' | 'timeout'); `push`
// ('ok' | 'no-credentials') answers the push dry-run; `origin` answers `remote get-url origin`; the rest resolves ''
function fakeGit({ ssh = 'ok', push = 'ok', origin = '' } = {}) {
  const calls = [];
  const run = async (args, cwd, opts) => {
    const a = args.map(String);
    calls.push({ args: a, cwd, opts: opts || {} });
    if (a[0] === 'ls-remote' && a.some((x) => /^git@/.test(x))) {
      if (ssh === 'ok') return 'abc123\tHEAD\n';
      if (ssh === 'timeout') throw Object.assign(new Error('git ls-remote timed out after 10 s.'), { code: 'ETIMEDOUT' });
      throw new Error('git ls-remote failed: git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.');
    }
    if (a[0] === 'remote' && a[1] === 'get-url') return origin;
    if (a[0] === 'push' && push !== 'ok') throw new Error("git push failed: fatal: could not read Username for 'https://github.com': terminal prompts disabled");
    return '';
  };
  return { calls, run };
}

const probeOf = (calls, sshUrl) => calls.find((c) => c.args[0] === 'ls-remote' && c.args.includes(sshUrl));
const sshCommandOf = (calls, sshUrl) => String(probeOf(calls, sshUrl)?.opts?.env?.GIT_SSH_COMMAND || '');
const cloneCall = (calls) => calls.find((c) => c.args.includes('clone'));

// the clone call or a `git config` call in the clone's folder that sets a credential helper; its value
const helperValue = (calls, dir) => {
  const setsHelper = (c) => c.args.some((x) => /^credential/.test(x.split('=')[0]) || /^--?c(onfig)?$/.test(x)) && c.args.some((x) => x.includes('auth git-credential'));
  const call = calls.find((c) => (c.args.includes('clone') || (c.args[0] === 'config' && c.cwd === dir)) && setsHelper(c));
  return call ? call.args.find((x) => x.includes('auth git-credential')) : null;
};

// ---- pushableUrl ------------------------------------------------------------------------------------

test('#198 pushableUrl: SSH reachable → the SSH URL git@github.com:owner/repo.git', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'ok' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(r.url, GITHUB_SSH);
});

test('#198 pushableUrl: SSH reachable → transport ssh', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'ok' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(r.transport, 'ssh');
});

test('#198 pushableUrl: SSH first whatever gh\'s git_protocol: ghProtocol https still gives the SSH URL', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'ok' });
  const r = await pushableUrl(GITHUB, { run, ghProtocol: 'https', cliLogin: true, credentialHelper: null });
  assert.equal(r.url, GITHUB_SSH);
});

test('#198 pushableUrl: the SSH probe is git ls-remote on the SSH URL', async () => {
  const { pushableUrl } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.ok(probeOf(calls, GITHUB_SSH), `calls: ${JSON.stringify(calls.map((c) => c.args))}`);
});

test('#198 pushableUrl: the probe never prompts: GIT_SSH_COMMAND has BatchMode=yes', async () => {
  const { pushableUrl } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.match(sshCommandOf(calls, GITHUB_SSH), /BatchMode=yes/);
});

test('#198 pushableUrl: the probe gives up connecting after 10 s: GIT_SSH_COMMAND has ConnectTimeout=10', async () => {
  const { pushableUrl } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.match(sshCommandOf(calls, GITHUB_SSH), /ConnectTimeout=10\b/);
});

test('#198 pushableUrl: github.com is a known host: the probe accepts its new host key (StrictHostKeyChecking=accept-new)', async () => {
  const { pushableUrl } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.match(sshCommandOf(calls, GITHUB_SSH), /StrictHostKeyChecking=accept-new/);
});

test('#198 pushableUrl: the probe has a timeout of at most 20 s (a hanging SSH never blocks the clone)', async () => {
  const { pushableUrl } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  const timeout = probeOf(calls, GITHUB_SSH)?.opts?.timeout;
  assert.equal(typeof timeout, 'number');
  assert.equal(timeout > 0 && timeout <= 20000, true, `timeout: ${timeout}`);
});

test('#198 pushableUrl: SSH refused + the gh login → the HTTPS URL as given', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(r.url, GITHUB);
});

test('#198 pushableUrl: SSH refused + the gh login → transport https', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(r.transport, 'https');
});

test('#198 pushableUrl: SSH refused + the gh login → it can push (push is not false)', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.notEqual(r.push, false);
});

test('#198 pushableUrl: SSH refused and no gh login nor credential helper → push false', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: false, credentialHelper: null });
  assert.equal(r.push, false);
});

test('#198 pushableUrl: SSH refused and no gh login nor credential helper → the fix names gh auth setup-git', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: false, credentialHelper: null });
  assert.match(String(r.fix || ''), /gh auth setup-git/);
});

test('#198 pushableUrl: a hanging SSH (the probe times out, ETIMEDOUT) falls back to HTTPS without throwing', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'timeout' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(r.url, GITHUB);
});

test('#198 pushableUrl: an SSH choice says why (reason)', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'ok' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(typeof r.reason === 'string' && r.reason.trim().length > 0, true, `reason: ${r.reason}`);
});

test('#198 pushableUrl: an HTTPS choice with the gh login says why (reason)', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: true, credentialHelper: null });
  assert.equal(typeof r.reason === 'string' && r.reason.trim().length > 0, true, `reason: ${r.reason}`);
});

test('#198 pushableUrl: an HTTPS choice without any login says why (reason)', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB, { run, cliLogin: false, credentialHelper: null });
  assert.equal(typeof r.reason === 'string' && r.reason.trim().length > 0, true, `reason: ${r.reason}`);
});

test('#198 pushableUrl: an SSH URL is returned as given', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB_SSH, { run, cliLogin: false, credentialHelper: null });
  assert.equal(r.url, GITHUB_SSH);
});

test('#198 pushableUrl: an SSH URL has transport ssh', async () => {
  const { pushableUrl } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const r = await pushableUrl(GITHUB_SSH, { run, cliLogin: false, credentialHelper: null });
  assert.equal(r.transport, 'ssh');
});

// ---- cloneRepo --------------------------------------------------------------------------------------

test('#198 cloneRepo: SSH reachable → git clones the SSH URL', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'ok' });
  await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  const c = cloneCall(calls);
  assert.ok(c, 'git clone was run');
  assert.equal(c.args.includes(GITHUB_SSH), true, `clone args: ${c.args.join(' ')}`);
});

test('#198 cloneRepo: SSH reachable → the result says transport ssh', async (t) => {
  const { cloneRepo } = load();
  const { run } = fakeGit({ ssh: 'ok' });
  const res = await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  assert.equal(res.transport, 'ssh');
});

test('#198 cloneRepo: SSH refused + the gh login → git clones the HTTPS URL', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'denied' });
  await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  const c = cloneCall(calls);
  assert.ok(c, 'git clone was run');
  assert.equal(c.args.includes(GITHUB), true, `clone args: ${c.args.join(' ')}`);
});

test('#198 cloneRepo: an HTTPS clone with the gh login gets gh as its own credential helper', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'denied' });
  const res = await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  const value = helperValue(calls, res.dir);
  assert.ok(value, `no credential helper set on the clone; calls: ${JSON.stringify(calls.map((c) => [c.args, c.cwd]))}`);
  assert.match(value, /\bgh\b/);
});

test('#198 cloneRepo: the credential helper is the clone\'s own, never --global', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'denied' });
  await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  assert.equal(calls.some((c) => c.args.includes('--global')), false);
});

test('#198 cloneRepo: an HTTPS clone of a gitlab.com repository with the glab login gets glab as its credential helper', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'denied' });
  const res = await cloneRepo(GITLAB, path.join(tmpDir(t), 'repos'), { run, cliLogin: true, credentialHelper: null });
  const value = helperValue(calls, res.dir);
  assert.ok(value, `no credential helper set on the clone; calls: ${JSON.stringify(calls.map((c) => [c.args, c.cwd]))}`);
  assert.match(value, /glab/);
});

test('#198 cloneRepo: SSH refused and no gh login → cloned over HTTPS', async (t) => {
  const { cloneRepo } = load();
  const { calls, run } = fakeGit({ ssh: 'denied' });
  await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: false, credentialHelper: null });
  const c = cloneCall(calls);
  assert.ok(c, 'git clone was run');
  assert.equal(c.args.includes(GITHUB), true, `clone args: ${c.args.join(' ')}`);
});

test('#198 cloneRepo: SSH refused and no gh login → push false', async (t) => {
  const { cloneRepo } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const res = await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: false, credentialHelper: null });
  assert.equal(res.push, false);
});

test('#198 cloneRepo: SSH refused and no gh login → the fix names gh auth setup-git', async (t) => {
  const { cloneRepo } = load();
  const { run } = fakeGit({ ssh: 'denied' });
  const res = await cloneRepo(GITHUB, path.join(tmpDir(t), 'repos'), { run, cliLogin: false, credentialHelper: null });
  assert.match(String(res.fix || ''), /gh auth setup-git/);
});

// ---- checkPushAccess: an existing project's origin that cannot push --------------------------------

test('#198 checkPushAccess: an HTTPS origin without credentials while SSH works → not ok', async (t) => {
  const { checkPushAccess } = load();
  const { run } = fakeGit({ ssh: 'ok', push: 'no-credentials', origin: 'https://github.com/o/r.git' });
  const res = await checkPushAccess(tmpDir(t), { run });
  assert.equal(res.ok, false);
});

test('#198 checkPushAccess: an HTTPS origin without credentials while SSH works → offers switchToSsh with the SSH URL', async (t) => {
  const { checkPushAccess } = load();
  const { run } = fakeGit({ ssh: 'ok', push: 'no-credentials', origin: 'https://github.com/o/r.git' });
  const res = await checkPushAccess(tmpDir(t), { run });
  assert.equal(res.switchToSsh?.url, 'git@github.com:o/r.git');
});

test('#198 checkPushAccess: the SSH probe of the push check is ls-remote on the origin\'s SSH URL', async (t) => {
  const { checkPushAccess } = load();
  const { calls, run } = fakeGit({ ssh: 'ok', push: 'no-credentials', origin: 'https://github.com/o/r.git' });
  await checkPushAccess(tmpDir(t), { run });
  assert.ok(probeOf(calls, 'git@github.com:o/r.git'), `calls: ${JSON.stringify(calls.map((c) => c.args))}`);
});

test('#198 checkPushAccess: SSH refused too → no switchToSsh', async (t) => {
  const { checkPushAccess } = load();
  const { run } = fakeGit({ ssh: 'denied', push: 'no-credentials', origin: 'https://github.com/o/r.git' });
  const res = await checkPushAccess(tmpDir(t), { run });
  assert.equal(res.switchToSsh, undefined);
});

test('#198 checkPushAccess: a push that works → no switchToSsh', async (t) => {
  const { checkPushAccess } = load();
  const { run } = fakeGit({ ssh: 'ok', push: 'ok', origin: 'https://github.com/o/r.git' });
  const res = await checkPushAccess(tmpDir(t), { run });
  assert.equal(res.switchToSsh, undefined);
});
