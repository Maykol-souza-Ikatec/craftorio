// #198: "Create a fork" sets the fork as origin over SSH first, HTTPS only when SSH fails
// (packages/engine/service/areas/project-onboarding.js forkRemoteOf, through workspace.js pushableUrl).
// Acceptance tests written before the code.
//
// The interface these tests assume (createOnboarding as in project-onboarding-fork-738.test.js):
// - the fork's remote is chosen by pushableUrl with the onboarding's injected `git` as its runner: the SSH probe
//   is `git ls-remote git@github.com:me/widgets.git` (opts.env.GIT_SSH_COMMAND with BatchMode=yes); it succeeds →
//   origin = git@github.com:me/widgets.git; it fails → origin = https://github.com/me/widgets.git.
// git: the clone is faked (a real `git init` with origin = the URL), the SSH probe answers as the test says,
// every other git call is real; gh is faked (the boundary).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const loadArea = () => require('../../service/areas/project-onboarding');
const projects = require('../../domains/project/projects');

const GITHUB = 'https://github.com/acme/widgets.git';
const ORIGINAL = 'https://github.com/acme/widgets';
const FORK = 'https://github.com/me/widgets';

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-fork-ssh-198-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ob, id, pred, what) {
  let last;
  for (let i = 0; i < 300; i++) {
    last = await ob.status(id);
    if (pred(last)) return last;
    await pause(10);
  }
  assert.fail(`${what}: still ${JSON.stringify(last)}`);
}

const realGit = (args, cwd) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

// `sshWorks`: whether the SSH probe (ls-remote on a git@ URL) succeeds; `probes`: the SSH URLs it was asked about
function fakeGit({ sshWorks }) {
  const probes = [];
  const git = async (args, cwd) => {
    const ssh = args[0] === 'ls-remote' ? args.map(String).find((a) => /^git@/.test(a)) : null;
    if (ssh) {
      probes.push(ssh);
      if (sshWorks) return 'abc123\tHEAD\n';
      throw new Error('git ls-remote failed: git@github.com: Permission denied (publickey).');
    }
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
  return { git, probes };
}

// a fake gh: no push permission on acme/widgets, the user `me`, no fork yet, then gh repo fork makes it
function fakeGh() {
  let forked = false;
  const json = (o) => ({ ok: true, out: JSON.stringify(o) });
  const forkJson = { full_name: 'me/widgets', fork: true, parent: { full_name: 'acme/widgets' }, html_url: FORK, clone_url: `${FORK}.git`, default_branch: 'main', permissions: { push: true, admin: true } };
  return async (provider, args) => {
    const a = args.map(String);
    const api = a[0] === 'api' ? a.find((x, i) => i > 0 && !x.startsWith('-')) : null;
    if (api && /^\/?repos\/acme\/widgets$/.test(api)) return json({ full_name: 'acme/widgets', fork: false, html_url: ORIGINAL, clone_url: GITHUB, default_branch: 'main', permissions: { push: false, pull: true, admin: false } });
    if (api && /^\/?user$/.test(api)) return json({ login: 'me' });
    if (api && /^\/?repos\/me\/widgets$/.test(api)) return forked ? json(forkJson) : { ok: false, out: 'gh: Not Found (HTTP 404)' };
    if (a[0] === 'repo' && a[1] === 'view' && a.includes('me/widgets')) return forked ? json(forkJson) : { ok: false, out: 'GraphQL: Could not resolve to a Repository' };
    if (a[0] === 'repo' && a[1] === 'fork') { forked = true; return { ok: true, out: `Created fork me/widgets\n${FORK}\n` }; }
    return { ok: false, out: `unexpected gh ${a.join(' ')}` };
  };
}

async function forked(t, { sshWorks }) {
  const root = tmp(t);
  const projectsDir = path.join(root, 'projects');
  const { git, probes } = fakeGit({ sshWorks });
  const ob = loadArea().createOnboarding({
    projectsDir,
    reposDir: path.join(root, 'repos'),
    git,
    cli: async () => ({ installed: true, signedIn: true }),
    platformCli: fakeGh(),
    jobs: {
      facts: async () => ({ commits: 3 }),
      profile: async () => ({ profile: { mode: 'remote', ci: 'pr+release', tests: 'unit' } }),
      projectMap: async () => ({ findings: [] }),
    },
    slotsDir: path.join(root, 'locks'),
  });
  const s = await ob.start({ name: 'Widgets', repo: GITHUB });
  await until(ob, s.projectId, (x) => x.status === 'ready' && x.fork?.status === 'suggested', 'ready with the suggestion');
  await ob.fork(s.projectId);
  const { folder } = projects.readProject(projectsDir, s.projectId);
  return { origin: realGit(['remote', 'get-url', 'origin'], folder).trim(), probes };
}

test('#198 Create a fork with SSH that works: origin is the fork\'s SSH URL', async (t) => {
  const { origin } = await forked(t, { sshWorks: true });
  assert.equal(origin, 'git@github.com:me/widgets.git');
});

test('#198 Create a fork: the fork\'s SSH URL is probed with git ls-remote through the onboarding\'s git', async (t) => {
  const { probes } = await forked(t, { sshWorks: true });
  assert.equal(probes.includes('git@github.com:me/widgets.git'), true, `probes: ${probes.join(', ')}`);
});

test('#198 Create a fork with SSH refused: origin is the fork\'s HTTPS URL', async (t) => {
  const { origin } = await forked(t, { sshWorks: false });
  assert.equal(origin, 'https://github.com/me/widgets.git');
});
