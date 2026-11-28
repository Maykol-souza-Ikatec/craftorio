// #134 (acceptance tests, written before the code): when Git has no commit identity (user.email unset), agents
// commit as `<user>@<host>.local`, which GitHub links to no account. The app tells the user before that happens.
//
// Contract assumed (packages/engine/domains/machine/git-identity.js, a new module):
// - isMachineEmail(email) -> boolean: true for an empty / missing email, an address on a `.local` host
//   (`x@MacBook-Pro.local`) and `x@localhost`; false for a real address (`eduardo@gmail.com`, GitHub's noreply) and
//   for a domain that merely contains "local" (`a@local.dev`).
// - commitIdentity(cwd, { env } = {}) -> Promise<{ name, email, problem }>: the EFFECTIVE `git config user.name` /
//   `user.email` in that folder (a repository's local config over the global one; never Git's auto-detected
//   identity), null when unset; problem 'missing' (no email), 'machine' (isMachineEmail) or null. `env` is merged over
//   process.env for the git process.
// - identityNotice(identity) -> null when identity.problem is null, else { level: 'warn', message }: the message names
//   the email when there is one and contains the fix `git config --global user.email`.
//
// A real run cannot start under simulation only (the engine refuses real runs), so "a real-run start in a repository
// with no identity warns" is tested at its seam: commitIdentity + identityNotice on the project's folder.
// Git's config is isolated per test: GIT_CONFIG_GLOBAL points at a temp file, GIT_CONFIG_NOSYSTEM=1, HOME at a temp
// folder; the owner's config is never read nor written. The module is required inside each test (it does not exist
// before the change, so each test fails on its own instead of the file crashing).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../domains/machine/git-identity');

const gitInstalled = (() => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
})();

function withEnv(t, vars) {
  const before = {};
  for (const [k, v] of Object.entries(vars)) {
    before[k] = process.env[k];
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  t.after(() => {
    for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });
}

function tempDir(t, prefix = 'git-id-134-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// the variables that make Git read only `globalFile` as its global config (and no system config)
function isolatedGitEnv(t, user = null) {
  const home = tempDir(t);
  const globalFile = path.join(home, 'gitconfig');
  const lines = user ? ['[user]', ...(user.name ? [`\tname = ${user.name}`] : []), ...(user.email ? [`\temail = ${user.email}`] : [])] : [];
  fs.writeFileSync(globalFile, lines.length ? `${lines.join('\n')}\n` : '');
  return {
    GIT_CONFIG_GLOBAL: globalFile,
    GIT_CONFIG_NOSYSTEM: '1',
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    GIT_DIR: undefined,
    GIT_WORK_TREE: undefined,
    GIT_AUTHOR_EMAIL: undefined,
    GIT_COMMITTER_EMAIL: undefined,
    EMAIL: undefined,
  };
}

function isolateGit(t, user = null) {
  withEnv(t, isolatedGitEnv(t, user));
}

function repo(t) {
  const dir = tempDir(t, 'git-id-134-repo-');
  execFileSync('git', ['init', '-q', dir], { stdio: 'ignore', windowsHide: true });
  return dir;
}

const plain = (identity) => ({ name: identity?.name ?? null, email: identity?.email ?? null, problem: identity?.problem ?? null });

test('#134 isMachineEmail: empty, missing, .local and localhost addresses are machine addresses', () => {
  const { isMachineEmail } = load();
  for (const email of ['', null, undefined, 'eduardo@host.local', 'eduardo@MacBook-Pro.local', 'eduardo@localhost']) {
    assert.equal(isMachineEmail(email), true, `machine: ${JSON.stringify(email)}`);
  }
});

test('#134 isMachineEmail: real addresses (and a domain merely containing "local") are not machine addresses', () => {
  const { isMachineEmail } = load();
  for (const email of ['eduardo@gmail.com', '123+eduardo@users.noreply.github.com', 'a@local.dev']) {
    assert.equal(isMachineEmail(email), false, `real: ${email}`);
  }
});

test('#134 commitIdentity: no user.email anywhere gives problem "missing" and a null email', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t);
  const dir = repo(t);
  const { commitIdentity } = load();
  const identity = plain(await commitIdentity(dir));
  assert.equal(identity.email, null);
  assert.equal(identity.problem, 'missing');
});

test('#134 commitIdentity: a global machine email (eduardo@MacBook-Pro.local) gives problem "machine"', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t, { name: 'Eduardo', email: 'eduardo@MacBook-Pro.local' });
  const dir = repo(t);
  const { commitIdentity } = load();
  const identity = plain(await commitIdentity(dir));
  assert.equal(identity.email, 'eduardo@MacBook-Pro.local');
  assert.equal(identity.problem, 'machine');
});

test('#134 commitIdentity: a good global identity gives its name and email and no problem', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t, { name: 'Eduardo Galbiati', email: 'eduardo@example.com' });
  const dir = repo(t);
  const { commitIdentity } = load();
  assert.deepEqual(plain(await commitIdentity(dir)), { name: 'Eduardo Galbiati', email: 'eduardo@example.com', problem: null });
});

test('#134 commitIdentity: a repository\'s local user.email overrides a machine global one', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t, { name: 'Eduardo', email: 'eduardo@MacBook-Pro.local' });
  const dir = repo(t);
  execFileSync('git', ['-C', dir, 'config', 'user.email', 'eduardo@example.com'], { stdio: 'ignore', windowsHide: true });
  const { commitIdentity } = load();
  const identity = plain(await commitIdentity(dir));
  assert.equal(identity.email, 'eduardo@example.com');
  assert.equal(identity.problem, null);
});

test('#134 commitIdentity: the env option reaches the git process (merged over process.env)', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t); // process.env: no identity
  const dir = repo(t);
  const env = isolatedGitEnv(t, { name: 'Eduardo', email: 'eduardo@example.com' });
  const passed = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined));
  const { commitIdentity } = load();
  const identity = plain(await commitIdentity(dir, { env: passed }));
  assert.equal(identity.email, 'eduardo@example.com');
  assert.equal(identity.problem, null);
});

// #134 (test writer, after the code): an identity kept in a file the global config includes ([include] path=…, a
// common dotfiles layout) is the identity Git commits with, so it is no "missing" one, for the Setup's global read too
function includedIdentity(t) {
  const env = isolatedGitEnv(t);
  const included = path.join(env.HOME, 'identity.gitconfig');
  fs.writeFileSync(included, '[user]\n\tname = Eduardo Galbiati\n\temail = eduardo@example.com\n');
  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, `[include]\n\tpath = ${included.replace(/\\/g, '/')}\n`);
  withEnv(t, env);
}

test('#134 commitIdentity: an identity from a file the global config includes counts (in a repository)', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  includedIdentity(t);
  const dir = repo(t);
  const { commitIdentity } = load();
  assert.deepEqual(plain(await commitIdentity(dir)), { name: 'Eduardo Galbiati', email: 'eduardo@example.com', problem: null });
});

test('#134 commitIdentity: an identity from a file the global config includes counts (global only, the Setup)', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  includedIdentity(t);
  const { commitIdentity } = load();
  assert.deepEqual(plain(await commitIdentity(null, { global: true })), { name: 'Eduardo Galbiati', email: 'eduardo@example.com', problem: null });
});

test('#134 commitIdentity: global only ignores the repository\'s local identity', { skip: !gitInstalled && 'git is not installed', timeout: 30000 }, async (t) => {
  isolateGit(t);
  const dir = repo(t);
  execFileSync('git', ['-C', dir, 'config', 'user.email', 'eduardo@example.com'], { stdio: 'ignore', windowsHide: true });
  const { commitIdentity } = load();
  const identity = plain(await commitIdentity(dir, { global: true }));
  assert.equal(identity.email, null);
  assert.equal(identity.problem, 'missing');
});

test('#134 isMachineEmail: surrounding spaces and upper case do not hide a machine address', () => {
  const { isMachineEmail } = load();
  assert.equal(isMachineEmail('  eduardo@HOST.LOCAL  '), true);
  assert.equal(isMachineEmail('eduardo@LocalHost'), true);
  assert.equal(isMachineEmail('   '), true);
});

test('#134 identityNotice: no notice when the identity is fine', () => {
  const { identityNotice } = load();
  assert.equal(identityNotice({ name: 'Eduardo', email: 'eduardo@example.com', problem: null }), null);
});

test('#134 identityNotice: a missing identity warns with the fix `git config --global user.email`', () => {
  const { identityNotice } = load();
  const notice = identityNotice({ name: null, email: null, problem: 'missing' });
  assert.equal(notice?.level, 'warn');
  assert.equal(typeof notice?.message, 'string');
  assert.ok(notice.message.includes('git config --global user.email'), `the fix is named: ${notice.message}`);
});

test('#134 identityNotice: a machine email warns, names the email and gives the fix', () => {
  const { identityNotice } = load();
  const notice = identityNotice({ name: 'Eduardo', email: 'eduardo@MacBook-Pro.local', problem: 'machine' });
  assert.equal(notice?.level, 'warn');
  const message = String(notice?.message || '');
  assert.ok(message.includes('eduardo@MacBook-Pro.local'), `the email is named: ${message}`);
  assert.ok(message.includes('git config --global user.email'), `the fix is named: ${message}`);
});
