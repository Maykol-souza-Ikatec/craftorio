// #198 (review): the push check that restore() runs after a restart
// - a finished onboarding's check updates the state quietly (no onboarding:changed: the wizard's tray would show the
//   project as just imported);
// - the repository's push permission the onboarding read is saved on the record (pushAccess), so a repository
//   without push kept in "Work locally" is not checked again after a restart.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { createOnboarding } = require('../../service/areas/project-onboarding');
const projects = require('../../domains/project/projects');

const GITHUB = 'https://github.com/acme/widgets.git';

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-restore-198-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function e2eSwitch(t) {
  const before = process.env.CRAFTORIO_E2E_GIT_PUSH;
  process.env.CRAFTORIO_E2E_GIT_PUSH = '1';
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_E2E_GIT_PUSH; else process.env.CRAFTORIO_E2E_GIT_PUSH = before; });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pred, what) {
  for (let i = 0; i < 300; i++) {
    const v = await pred();
    if (v) return v;
    await pause(10);
  }
  assert.fail(what);
}

const realGit = (args, cwd) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

const git = async (args, cwd) => {
  if (args[0] === 'ls-remote' && args.some((a) => /^git@/.test(String(a)))) throw new Error('Permission denied (publickey).');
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

const platformCliWith = (push) => async (provider, args) => {
  const a = args.map(String);
  if (a[0] === 'api' && a.some((x) => /^\/?repos\/acme\/widgets$/.test(x))) {
    return { ok: true, out: JSON.stringify({ full_name: 'acme/widgets', fork: false, clone_url: GITHUB, default_branch: 'main', permissions: { push, pull: true } }) };
  }
  return { ok: false, out: 'unexpected' };
};

function make(root, { push = true, emit = () => {}, checks = [] } = {}) {
  return createOnboarding({
    projectsDir: path.join(root, 'projects'),
    reposDir: path.join(root, 'repos'),
    git,
    emit,
    cli: async () => ({ installed: true, signedIn: true }),
    platformCli: platformCliWith(push),
    pushCheck: async (folder) => { checks.push(folder); return { ok: false, reason: 'no credentials', switchToSsh: { url: 'git@github.com:acme/widgets.git' } }; },
    jobs: {
      facts: async () => ({ commits: 3 }),
      profile: async () => ({ profile: { mode: 'remote', ci: 'pr+release', tests: 'unit' } }),
      projectMap: async () => ({ findings: [] }),
    },
    slotsDir: path.join(root, 'locks'),
  });
}

const finish = (root, id) => projects.updateProject(path.join(root, 'projects'), id, { onboarding: { step: 'review', picks: {}, finished: true } });

test('#198 restore of a finished onboarding: the push check runs without onboarding:changed', async (t) => {
  e2eSwitch(t);
  const root = tmp(t);
  const first = make(root);
  const s = await first.start({ name: 'Widgets', repo: GITHUB });
  await until(async () => (await first.status(s.projectId)).pushCheck?.status === 'failed', 'the first push check');
  finish(root, s.projectId);

  const events = [];
  const checks = [];
  const again = make(root, { emit: (name, state) => events.push([name, state?.projectId]), checks });
  const restored = await until(async () => { const r = await again.status(s.projectId); return r.pushCheck?.status === 'failed' && r; }, 'the restored push check');
  assert.equal(restored.pushCheck.switchToSsh?.url, 'git@github.com:acme/widgets.git');
  assert.equal(checks.length, 1);
  assert.deepEqual(events.filter(([name]) => name === 'onboarding:changed'), []);
});

test('#198 the push permission is saved on the record; without push and no fork, restore does not check the push', async (t) => {
  e2eSwitch(t);
  const root = tmp(t);
  const first = make(root, { push: false });
  const s = await first.start({ name: 'Widgets', repo: GITHUB });
  await until(() => projects.readProject(path.join(root, 'projects'), s.projectId).pushAccess === false, 'pushAccess saved');
  await until(async () => (await first.status(s.projectId)).status === 'ready', 'the clone');
  finish(root, s.projectId);

  const checks = [];
  const again = make(root, { push: false, checks });
  const restored = await again.status(s.projectId);
  await pause(100);
  assert.equal(restored.access?.push, false);
  assert.equal(checks.length, 0);
  assert.equal((await again.status(s.projectId)).pushCheck ?? null, null);
});

test('#198 updateProject keeps pushAccess only as a boolean', (t) => {
  const root = tmp(t);
  const dir = path.join(root, 'projects');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'w.json'), JSON.stringify({ name: 'W', folder: root }));
  projects.updateProject(dir, 'w', { pushAccess: true });
  assert.equal(projects.readProject(dir, 'w').pushAccess, true);
  projects.updateProject(dir, 'w', { pushAccess: 'yes' });
  assert.equal('pushAccess' in projects.readProject(dir, 'w'), false);
});
