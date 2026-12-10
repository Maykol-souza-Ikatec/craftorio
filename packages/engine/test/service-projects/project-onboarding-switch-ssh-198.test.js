// #198: a project whose origin cannot push (HTTPS without credentials) while SSH can is repaired in one click:
// the push check offers "Switch to SSH" and the button sets origin to the SSH URL, then checks again
// (packages/engine/service/areas/project-onboarding.js: the state's pushCheck, a new action switchToSsh).
// Acceptance tests written before the code.
//
// The interface these tests assume (createOnboarding as in project-onboarding-push-79.test.js):
// - the injected pushCheck(folder) may answer { ok: false, reason, fix, switchToSsh: { url } } (workspace.js
//   checkPushAccess's switchToSsh); the state's pushCheck then carries switchToSsh: { url } as it was answered.
// - switchToSsh(projectId) → Promise<state>, returned by createOnboarding next to setupGit: runs
//   `git remote set-url origin <switchToSsh.url>` in the project's folder, then checks the push again.
//   On a project whose push check offers no switchToSsh it rejects and origin is left as it is.
// Boundaries replaced: git's clone (a real `git init` with origin = the URL; the SSH probe, ls-remote on a git@
// URL, is refused so the clone stays HTTPS), gh (platformCli) and the push check (it reads the folder's real
// origin: SSH → ok, HTTPS → refused with switchToSsh). The set-url itself is real git in the real folder, so the
// test reads origin back whichever git runner the code uses. Under CRAFTORIO_SIMULATION_ONLY the check runs only
// with its E2E switch (CRAFTORIO_E2E_GIT_PUSH), set here so the injected check is used.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const loadArea = () => require('../../service/areas/project-onboarding');

const GITHUB = 'https://github.com/acme/widgets.git';
const SSH = 'git@github.com:acme/widgets.git';

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-ssh-198-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function e2eSwitch(t) {
  const before = process.env.CRAFTORIO_E2E_GIT_PUSH;
  process.env.CRAFTORIO_E2E_GIT_PUSH = '1';
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_E2E_GIT_PUSH; else process.env.CRAFTORIO_E2E_GIT_PUSH = before; });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ob, id, pred, what) {
  let last;
  for (let i = 0; i < 300; i++) {
    last = await ob.status(id);
    if (pred(last)) return last;
    await pause(10);
  }
  assert.fail(`${what}: still ${JSON.stringify(last?.pushCheck ?? null)} (status ${last?.status})`);
}

const realGit = (args, cwd) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const originOf = (folder) => realGit(['remote', 'get-url', 'origin'], folder).trim();

const git = async (args, cwd) => {
  if (args[0] === 'ls-remote' && args.some((a) => /^git@/.test(String(a)))) throw new Error('git ls-remote failed: git@github.com: Permission denied (publickey).');
  if (args[0] === 'ls-remote') return 'abc123\tHEAD\n';
  if (args[0] === 'clone') {
    const [url, dest] = args.slice(-2);
    fs.mkdirSync(dest, { recursive: true });
    realGit(['init', '-q'], dest);
    realGit(['remote', 'add', 'origin', url], dest);
    return '';
  }
  return realGit(args, cwd);
};

// gh: the repository with push permission
const platformCli = async (provider, args) => {
  const a = args.map(String);
  if (a[0] === 'api' && a.some((x) => /^\/?repos\/acme\/widgets$/.test(x))) {
    return { ok: true, out: JSON.stringify({ full_name: 'acme/widgets', fork: false, html_url: 'https://github.com/acme/widgets', clone_url: GITHUB, default_branch: 'main', permissions: { push: true, pull: true } }) };
  }
  return { ok: false, out: `unexpected gh ${a.join(' ')}` };
};

// the push check: an SSH origin pushes; an HTTPS one is refused (no credentials) and, when `sshWorks`, offers
// switchToSsh; `folders` are the folders it was asked about
function fakePushCheck({ sshWorks = true } = {}) {
  const folders = [];
  const pushCheck = async (folder) => {
    folders.push(folder);
    if (/^git@/.test(originOf(folder))) return { ok: true };
    return {
      ok: false,
      reason: 'fatal: could not read Username for \'https://github.com\': terminal prompts disabled',
      fix: 'Run `gh auth setup-git` so git pushes with the gh login, or set the remote to its SSH URL.',
      setupGit: { platform: 'github', command: 'gh auth setup-git' },
      ...(sshWorks ? { switchToSsh: { url: SSH } } : {}),
    };
  };
  return { pushCheck, folders, checks: () => folders.length };
}

function setup(t, { check = fakePushCheck() } = {}) {
  e2eSwitch(t);
  const root = tmp(t);
  const ob = loadArea().createOnboarding({
    projectsDir: path.join(root, 'projects'),
    reposDir: path.join(root, 'repos'),
    git,
    cli: async () => ({ installed: true, signedIn: true }),
    platformCli,
    pushCheck: check.pushCheck,
    jobs: {
      facts: async () => ({ commits: 3 }),
      profile: async () => ({ profile: { mode: 'remote', ci: 'pr+release', tests: 'unit' } }),
      projectMap: async () => ({ findings: [] }),
    },
    slotsDir: path.join(root, 'locks'),
  });
  return { ob, check, start: () => ob.start({ name: 'Widgets', repo: GITHUB }) };
}

const settled = (s) => s.pushCheck && (s.pushCheck.status === 'ok' || s.pushCheck.status === 'failed');

test('#198 an HTTPS origin that cannot push while SSH can: the push check offers Switch to SSH with the SSH URL', async (t) => {
  const { ob, start } = setup(t);
  const s = await start();
  const done = await until(ob, s.projectId, settled, 'the push check');
  assert.equal(done.pushCheck.ok, false);
  assert.equal(done.pushCheck.switchToSsh?.url, SSH);
});

test('#198 no SSH either: the push check offers no Switch to SSH', async (t) => {
  const { ob, start } = setup(t, { check: fakePushCheck({ sshWorks: false }) });
  const s = await start();
  const done = await until(ob, s.projectId, settled, 'the push check');
  assert.equal(done.pushCheck.switchToSsh ?? null, null);
});

test('#198 switchToSsh is an action of the onboarding, next to setupGit', async (t) => {
  const { ob } = setup(t);
  assert.equal(typeof ob.switchToSsh, 'function');
});

test('#198 Switch to SSH sets the project folder\'s origin to the SSH URL (git remote set-url origin)', async (t) => {
  const { ob, check, start } = setup(t);
  const s = await start();
  await until(ob, s.projectId, settled, 'the push check');
  await ob.switchToSsh(s.projectId);
  assert.equal(originOf(check.folders[0]), SSH);
});

test('#198 Switch to SSH checks the push again and the warning clears', async (t) => {
  const { ob, check, start } = setup(t);
  const s = await start();
  await until(ob, s.projectId, settled, 'the push check');
  const before = check.checks();
  const after = await ob.switchToSsh(s.projectId);
  const final = after?.pushCheck?.status === 'ok' ? after : await until(ob, s.projectId, (x) => x.pushCheck?.status === 'ok', 'the check after Switch to SSH');
  assert.equal(check.checks() > before, true, 'checked again after the switch');
  assert.equal(final.pushCheck.ok, true);
});

test('#198 Switch to SSH on a project whose check offers no switch is refused and origin is left as it is', async (t) => {
  const { ob, check, start } = setup(t, { check: fakePushCheck({ sshWorks: false }) });
  const s = await start();
  await until(ob, s.projectId, settled, 'the push check');
  assert.equal(typeof ob.switchToSsh, 'function', 'onboarding.switchToSsh exists');
  await assert.rejects(async () => ob.switchToSsh(s.projectId));
  assert.equal(originOf(check.folders[0]), GITHUB);
});
