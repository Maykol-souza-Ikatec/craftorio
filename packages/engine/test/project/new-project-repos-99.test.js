// #99: a new project's repository lives in <workspace>/repos/<slug>, like an imported one; its record (<slug>.json)
// stays in <workspace>/projects/. Acceptance tests, written before the code, on
// packages/engine/domains/project/projects.js createProject (fresh, as the onboarding's create() calls it).
//
// Contract assumed here:
// - createProject(projectsDir, { name }, { reposDir, fresh: true }) with no repo and no folder: folder is
//   <reposDir>/<slug>, the record <projectsDir>/<slug>.json, and no <projectsDir>/<slug> folder is made.
// - a non-empty <reposDir>/<slug> with no record of that id (an imported clone of the same name) is refused before
//   anything is written; the error names the folder (…repos/<slug>); the folder is left as it was.
// - a project made before #99 (its record's folder <projectsDir>/<slug>, a git repository) reads and lists with
//   that same folder.
// A temp workspace, real git with an isolated config for the old-layout fixture, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const projects = require('../../domains/project/projects');

function tmp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'new-project-repos-99-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function workspace(t) {
  const root = tmp(t);
  return { root, projectsDir: path.join(root, 'projects'), reposDir: path.join(root, 'repos') };
}

// git with no system / global config of this machine
function gitInit(root, folder) {
  const config = path.join(root, 'empty.gitconfig');
  if (!fs.existsSync(config)) fs.writeFileSync(config, '');
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config };
  fs.mkdirSync(folder, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: folder, env, stdio: 'ignore', windowsHide: true });
}

// a project as created before #99: its repository in <projectsDir>/<slug>, its record pointing there
function oldLayoutProject(root, projectsDir, id = 'old-notes') {
  const folder = path.join(projectsDir, id);
  gitInit(root, folder);
  fs.writeFileSync(path.join(projectsDir, `${id}.json`), JSON.stringify({ name: 'Old Notes', description: '', folder, repo: null, createdAt: '2026-01-01T00:00:00.000Z' }, null, 2));
  return { id, folder };
}

// an imported clone with the same slug as the new project: <reposDir>/<slug> with a file in it, no record
function existingClone(reposDir, slug = 'my-app') {
  const folder = path.join(reposDir, slug);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'keep.txt'), 'imported');
  return folder;
}

// ---- criterion 1: the repository in repos/, the record in projects/ ----------------------------------------

test('#99 createProject (fresh, reposDir): the folder is <reposDir>/<slug>', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  const p = await projects.createProject(projectsDir, { name: 'My App' }, { reposDir, fresh: true });
  assert.equal(path.resolve(p.folder), path.resolve(reposDir, 'my-app'));
});

test('#99 createProject (fresh, reposDir): the record stays <projectsDir>/<slug>.json, read with the repos folder', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  await projects.createProject(projectsDir, { name: 'My App' }, { reposDir, fresh: true });
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app.json')), true);
  assert.equal(path.resolve(projects.readProject(projectsDir, 'my-app').folder), path.resolve(reposDir, 'my-app'));
});

test('#99 createProject (fresh, reposDir): no <projectsDir>/<slug> code folder is made', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  await projects.createProject(projectsDir, { name: 'My App' }, { reposDir, fresh: true });
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app')), false);
});

// ---- criterion 2: a clash with a folder already in repos/ ----------------------------------------------------

test('#99 createProject (fresh, reposDir): a non-empty <reposDir>/<slug> is refused, the error names repos/<slug>', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  existingClone(reposDir);
  await assert.rejects(
    projects.createProject(projectsDir, { name: 'My App' }, { reposDir, fresh: true }),
    (e) => /repos[\\/]my-app/.test(String(e?.message)),
  );
});

test('#99 createProject (fresh, reposDir): the refused clash writes no record and leaves the repos folder as it was', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  const folder = existingClone(reposDir);
  await projects.createProject(projectsDir, { name: 'My App' }, { reposDir, fresh: true }).catch(() => null);
  assert.equal(fs.existsSync(path.join(projectsDir, 'my-app.json')), false);
  assert.deepEqual(fs.readdirSync(folder), ['keep.txt']);
  assert.equal(fs.readFileSync(path.join(folder, 'keep.txt'), 'utf8'), 'imported');
});

// ---- criterion 3: projects made before #99 keep their folder ---------------------------------------------------

test('#99 an old-layout project (folder <projectsDir>/<slug>) reads with that folder, a git repository', (t) => {
  const { root, projectsDir } = workspace(t);
  const old = oldLayoutProject(root, projectsDir);
  const p = projects.readProject(projectsDir, old.id);
  assert.equal(path.resolve(p.folder), path.resolve(old.folder));
  assert.equal(p.exists, true);
  assert.equal(p.isGit, true);
});

test('#99 an old-layout project lists with that folder', (t) => {
  const { root, projectsDir } = workspace(t);
  const old = oldLayoutProject(root, projectsDir);
  const listed = projects.listProjects(projectsDir).map((p) => [p.id, path.resolve(p.folder || '')]);
  assert.deepEqual(listed, [[old.id, path.resolve(old.folder)]]);
});

// ---- projects:create (not fresh) with reposDir, no folder and no repository ---------------------------------
// The channel projects:create always passes reposDir; only the wizard's new project (fresh) goes to repos/. A
// project with neither folder nor repository keeps the documented empty <projectsDir>/<id>/ (projects.js header).

test('#99 createProject (not fresh, reposDir, no folder nor repo): its folder is <projectsDir>/<slug>', async (t) => {
  const { projectsDir, reposDir } = workspace(t);
  const p = await projects.createProject(projectsDir, { name: 'Plain Notes' }, { reposDir });
  assert.equal(path.resolve(p.folder), path.resolve(projectsDir, 'plain-notes'));
  assert.equal(fs.existsSync(path.join(reposDir, 'plain-notes')), false);
});
