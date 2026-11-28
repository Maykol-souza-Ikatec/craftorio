// #134 (acceptance tests, written before the code): Settings' environment details (env:details,
// packages/engine/service/areas/settings.js envDetails) tell the Setup's Git row when Git has no commit identity, so it
// can warn "No commit identity" with the two commands that fix it (agents would otherwise commit as
// `<user>@<host>.local`, which GitHub links to no account).
//
// Contract assumed: the git entry of envDetails() (Git installed and connected) has `identity: { name, email, problem }`
// (the GLOBAL identity; problem 'missing' without user.email, 'machine' for a `.local` / `@localhost` address, else
// null; same semantics as packages/engine/domains/machine/git-identity.js commitIdentity) and, only when problem is
// non-null, `identityCommands`: exactly two strings, the first starting with `git config --global user.name`, the
// second with `git config --global user.email`; no `identityCommands` (undefined) when the identity is fine.
// The real git runs (runTool passes process.env, so GIT_CONFIG_GLOBAL reaches it) against a temp global config
// (GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM=1, HOME at a temp folder): the owner's config is never read nor written.
// The other CLIs are missing through the E2E hook (simulation only), so no other CLI runs. Skipped without git.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const gitInstalled = (() => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
})();
const skip = !gitInstalled && 'git is not installed';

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

async function gitEntry(t, user = null) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'git-id-134-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const globalFile = path.join(home, 'gitconfig');
  fs.writeFileSync(globalFile, user ? `[user]\n\tname = ${user.name}\n\temail = ${user.email}\n` : '');
  withEnv(t, {
    CRAFTORIO_SIMULATION_ONLY: '1',
    CRAFTORIO_E2E_CLI_MISSING: 'claude,codex,grok,gh,glab,gitleaks',
    CRAFTORIO_E2E_CLI_READY: undefined,
    CRAFTORIO_E2E_CLI_SIGNED_OUT: undefined,
    GIT_CONFIG_GLOBAL: globalFile,
    GIT_CONFIG_NOSYSTEM: '1',
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    GIT_DIR: undefined,
    GIT_WORK_TREE: undefined,
  });
  const area = require('../../service/areas/settings')();
  const list = await area.envDetails();
  const git = list.find((x) => x.id === 'git');
  assert.ok(git, 'a git entry');
  assert.equal(git.connected, true, 'the real Git is installed and connected');
  return git;
}

test('#134 envDetails: without user.email the git entry reports problem "missing" and the two fix commands', { skip, timeout: 30000 }, async (t) => {
  const git = await gitEntry(t, null);
  assert.equal(git.identity?.problem, 'missing');
  assert.equal(git.identity?.email ?? null, null);
  const commands = Array.isArray(git.identityCommands) ? [...git.identityCommands] : git.identityCommands;
  assert.equal(Array.isArray(commands), true, `identityCommands is a list: ${JSON.stringify(commands)}`);
  assert.equal(commands.length, 2);
  assert.equal(typeof commands[0], 'string');
  assert.equal(typeof commands[1], 'string');
  assert.ok(commands[0].startsWith('git config --global user.name'), commands[0]);
  assert.ok(commands[1].startsWith('git config --global user.email'), commands[1]);
});

test('#134 envDetails: a global machine email (.local) gives problem "machine" and the two fix commands', { skip, timeout: 30000 }, async (t) => {
  const git = await gitEntry(t, { name: 'Eduardo', email: 'eduardo@MacBook-Pro.local' });
  assert.equal(git.identity?.email, 'eduardo@MacBook-Pro.local');
  assert.equal(git.identity?.problem, 'machine');
  const commands = Array.isArray(git.identityCommands) ? [...git.identityCommands] : [];
  assert.equal(commands.length, 2);
  assert.ok(String(commands[0]).startsWith('git config --global user.name'), commands[0]);
  assert.ok(String(commands[1]).startsWith('git config --global user.email'), commands[1]);
});

test('#134 envDetails: with a good global identity the git entry gives it, no problem and no fix commands', { skip, timeout: 30000 }, async (t) => {
  const git = await gitEntry(t, { name: 'Eduardo Galbiati', email: 'eduardo@example.com' });
  assert.equal(git.identity?.email, 'eduardo@example.com');
  assert.equal(git.identity?.name, 'Eduardo Galbiati');
  assert.equal(git.identity?.problem, null);
  assert.equal(git.identityCommands, undefined);
});
