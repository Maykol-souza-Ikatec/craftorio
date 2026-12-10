// #99: "Create new project" (packages/engine/service/areas/project-onboarding.js create()) puts the repository in
// <reposDir>/<slug>, like an import; the project's record stays <projectsDir>/<slug>.json. Acceptance tests, written
// before the code, driven as project-onboarding-create-632.test.js.
//
// Contract assumed here:
// - create({ name, starts, remote: null, answers }) on an onboarding made with { projectsDir, reposDir }: the record
//   <projectsDir>/<slug>.json whose folder is <reposDir>/<slug> (git init there, README + .gitignore), and no
//   <projectsDir>/<slug> folder.
// - a non-empty <reposDir>/<slug> with no record of that id (an imported clone of the same name) is refused before
//   anything is written: a client error naming the folder (…repos/<slug>), no record, the folder as it was.
// - a project made before #99 (its record's folder <projectsDir>/<slug>) keeps that folder: status() restores it
//   and its jobs run on that folder; the run side's project lookup (packages/engine/service/seed-runs.js projectOf,
//   used by projects:inputHints for the run defaults) answers that folder.
// git runs for real (an isolated config, a fixed identity); the jobs and the remote are fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, execFileSync } = require('child_process');

const projects = require('../../domains/project/projects');
const seedRuns = require('../../service/seed-runs');
const { createOnboarding } = require('../../service/areas/project-onboarding');

const ANSWERS = { mode: 'local', ci: 'release', release: 'milestone' };
const SIGNED_IN = async () => ({ installed: true, signedIn: true });

function tmp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-99-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

// git with no system / global config of this machine and a fixed identity
function gitEnv(root) {
  const config = path.join(root, 'empty.gitconfig');
  if (!fs.existsSync(config)) fs.writeFileSync(config, '');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' };
}

function realGit(root) {
  const env = gitEnv(root);
  const git = (args, cwd) => new Promise((resolve, reject) => {
    execFile('git', ['-c', 'core.autocrlf=false', ...args], { cwd, env, encoding: 'utf8', windowsHide: true }, (e, out, err) => {
      if (e) { e.message = `${e.message}\n${err || ''}`; reject(e); } else resolve(out);
    });
  });
  return { git, env };
}

function inspect(env, folder, args) {
  try {
    return execFileSync('git', args, { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
  } catch { return null; }
}

// fake jobs recording the folder each one was given
function fakeJobs() {
  const folders = [];
  const job = (result) => async (input) => { folders.push(input?.folder ?? null); return result; };
  return { folders, jobs: { facts: job({ commits: 0, authors: 0 }), profile: job({ profile: { merge: 'local' } }), projectMap: job({ findings: [] }), ranking: job({ list: [] }) } };
}

function setup(t) {
  const root = tmp(t);
  const { git, env } = realGit(root);
  const projectsDir = path.join(root, 'projects');
  const reposDir = path.join(root, 'repos');
  const jobs = fakeJobs();
  const ob = createOnboarding({
    projectsDir, reposDir, git, cli: SIGNED_IN, jobs: jobs.jobs,
    slotsDir: path.join(root, 'locks'), emit: () => {}, remote: async () => ({ ok: false, error: 'not asked' }),
  });
  return { ob, root, projectsDir, reposDir, env, jobFolders: jobs.folders };
}

const create = (ob, over = {}) => ob.create({ name: 'My App', starts: 'readme', remote: null, answers: { ...ANSWERS }, ...over });

// a project as created before #99: a git repository in <projectsDir>/<slug>, its record pointing there
function oldLayoutProject({ projectsDir, env }, onboarding) {
  const id = 'old-notes';
  const folder = path.join(projectsDir, id);
  fs.mkdirSync(folder, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: folder, env, stdio: 'ignore', windowsHide: true });
  fs.writeFileSync(path.join(projectsDir, `${id}.json`), JSON.stringify({ name: 'Old Notes', description: '', folder, repo: null, status: 'ready', onboarding, createdAt: '2026-01-01T00:00:00.000Z' }, null, 2));
  return { id, folder };
}

// ---- criterion 1: the repository in repos/ -------------------------------------------------------------------

test('#99 create: the project\'s folder is <reposDir>/<slug>', async (t) => {
  const { ob, projectsDir, reposDir } = setup(t);
  const s = await create(ob);
  assert.equal(s.projectId, 'my-app');
  assert.equal(path.resolve(projects.readProject(projectsDir, 'my-app').folder), path.resolve(reposDir, 'my-app'));
});

test('#99 create: the repository (one commit, README.md) is in <reposDir>/<slug>', async (t) => {
  const { ob, reposDir, env } = setup(t);
  await create(ob);
  const folder = path.join(reposDir, 'my-app');
  assert.equal(inspect(env, folder, ['rev-list', '--count', 'HEAD']), '1');
  assert.equal(fs.existsSync(path.join(folder, 'README.md')), true);
});

test('#99 create: the record stays in projectsDir and no <projectsDir>/<slug> folder is made', async (t) => {
  const { ob, projectsDir } = setup(t);
  await create(ob);
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app.json')), true);
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app')), false);
});

// ---- criterion 2: a clash with a folder already in repos/ ------------------------------------------------------

function withClone(reposDir) {
  const folder = path.join(reposDir, 'my-app');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'keep.txt'), 'imported');
  return folder;
}

test('#99 create: a non-empty <reposDir>/<slug> with no such project is a client error naming repos/<slug>', async (t) => {
  const { ob, reposDir } = setup(t);
  withClone(reposDir);
  await assert.rejects(create(ob), (e) => e.status === 400 && /repos[\\/]my-app/.test(String(e.message)) && String(e.message).includes('my-app'));
});

test('#99 create: the refused clash writes no record in projectsDir', async (t) => {
  const { ob, projectsDir, reposDir } = setup(t);
  withClone(reposDir);
  await create(ob).catch(() => null);
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app.json')), false);
  assert.deepEqual(projects.listProjects(projectsDir).map((p) => p.id), []);
});

test('#99 create: the refused clash leaves the repos folder as it was (no .git, its file kept)', async (t) => {
  const { ob, reposDir } = setup(t);
  const folder = withClone(reposDir);
  await create(ob).catch(() => null);
  assert.deepEqual(fs.readdirSync(folder), ['keep.txt']);
  assert.equal(fs.readFileSync(path.join(folder, 'keep.txt'), 'utf8'), 'imported');
});

// ---- criterion 3: projects made before #99 keep their folder ------------------------------------------------------

test('#99 an old-layout project (folder <projectsDir>/<slug>): status() opens it ready', async (t) => {
  const ctx = setup(t);
  const old = oldLayoutProject(ctx, { step: 'review', picks: {}, finished: true });
  const s = await ctx.ob.status(old.id);
  assert.equal(s.projectId, old.id);
  assert.equal(s.status, 'ready');
});

test('#99 an old-layout project with its onboarding unfinished: its jobs run on the record\'s folder', async (t) => {
  const ctx = setup(t);
  const old = oldLayoutProject(ctx, { step: 'repository', picks: {}, finished: false });
  await ctx.ob.status(old.id);
  for (let i = 0; i < 100 && ctx.jobFolders.length === 0; i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.ok(ctx.jobFolders.length > 0, 'a job ran');
  assert.deepEqual([...new Set(ctx.jobFolders.map((f) => path.resolve(String(f))))], [path.resolve(old.folder)]);
});

test('#99 an old-layout project: the run side\'s project lookup (seed-runs projectOf) answers the record\'s folder', (t) => {
  const ctx = setup(t);
  const old = oldLayoutProject(ctx, { step: 'review', picks: {}, finished: true });
  const p = seedRuns.projectOf({ ws: { projects: ctx.projectsDir } }, old.id);
  assert.equal(path.resolve(p.folder), path.resolve(old.folder));
});
