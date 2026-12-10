// #304 (phase 3 of #259 / #302): a project can keep its SDLC documents "local only", in the workspace, never in a
// repository of its own or another project's: the project record's `docs` { mode: 'local' } (cleanDocs in
// updateProject), resolved by docs-location.js to a folder inside the workspace; the Documents channel and the run
// inputs work on that folder as they do on a documents repository, the product repository untouched, nothing pushed.
// Acceptance tests written before the code.
//
// The interface these tests assume:
// - projects.js cleanDocs: { mode: 'local' } is kept as { mode: 'local' } (no `push`, never pushed); nothing set is
//   still no setting (the project's own repository).
// - docs-location.js docsLocation(projectsDir, id) for { mode: 'local' } → { mode: 'local', repo: <a folder inside
//   the workspace, the parent of projectsDir>, folder, docsProjectId: null, separate: true, push: false, source:
//   'settings' }: never inside the product's folder, one folder per project; the workspace folder is made by
//   updateProject when the setting is saved (a local git repository without a remote, so the Documents
//   channel's commits and the runs' worktrees work there as in a documents repository).
// - docsRunInputs(local) → docs_repo the local folder, docs_push 'no'.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeRepo } = require('../repo-workflow-fixtures-485');

const loadProjects = () => require('../../domains/project/projects');
const loadLocation = () => require('../../domains/project/docs-location');

const ITEM = '2026-12-03-demo';
const INTENT = ['---', `item: ${ITEM}`, 'stage: intent', 'status: draft', 'date: 2026-12-03', 'translation: intent.pt-BR.md', '---', '',
  '# Intent: Demo', '', '## Problem', '', 'Text.', ''].join('\n');
const INTENT_PT = INTENT.replace('translation: intent.pt-BR.md', 'source: intent.md').replace('# Intent: Demo', '# Intenção: Demo').replace('## Problem', '## Problema');

// a workspace root with its projects/ folder holding `records`
function workspace(t, records) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'docs-304-ws-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const projectsDir = path.join(root, 'projects');
  fs.mkdirSync(projectsDir);
  for (const r of records) fs.writeFileSync(path.join(projectsDir, `${r.id}.json`), JSON.stringify(r, null, 2));
  return { root, projectsDir };
}

const inside = (parent, child) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// git in the local folder with no machine config and a fixed identity
function gitIn(dir, args) {
  const cfg = path.join(path.dirname(dir), `.gitconfig-304-${path.basename(dir)}`);
  if (!fs.existsSync(cfg)) fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
}

// the product repository and a project `app` set to local documents, with the intent written in its local folder
function localProject(t) {
  const product = makeRepo(t, { 'README.md': '# app\n' });
  const ws = workspace(t, [{ id: 'app', name: 'App', folder: product.dir }]);
  loadProjects().updateProject(ws.projectsDir, 'app', { docs: { mode: 'local' } });
  const loc = loadLocation().docsLocation(ws.projectsDir, 'app');
  assert.equal(loc.mode, 'local', 'docsLocation answers the local mode');
  const at = path.join(loc.repo, ...String(loc.folder).split('/'), ITEM);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'intent.md'), INTENT);
  fs.writeFileSync(path.join(at, 'intent.pt-BR.md'), INTENT_PT);
  if (fs.existsSync(path.join(loc.repo, '.git'))) { gitIn(loc.repo, ['add', '-A']); gitIn(loc.repo, ['commit', '-q', '-m', 'intent']); }
  return { product, ws, loc };
}

// ---- the setting (cleanDocs) ---------------------------------------------------------------------------

test('#304 cleanDocs keeps the local mode', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  const docs = loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local' } }).docs;
  assert.equal(docs?.mode, 'local');
});

test('#304 cleanDocs: local documents never keep push', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  const docs = loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local', push: true } }).docs;
  assert.deepEqual([docs?.mode, docs?.push], ['local', undefined]);
});

test('#304 nothing set is still the project\'s own repository (existing behaviour)', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  loadProjects().updateProject(projectsDir, 'app', { docs: null });
  const loc = loadLocation().docsLocation(projectsDir, 'app');
  assert.deepEqual([loc.mode, loc.repo, loc.folder, loc.separate], ['project', '/x/app', 'docs/work', false]);
});

// ---- the location (docsLocation) -----------------------------------------------------------------------

test('#304 docsLocation: local documents are in a folder inside the workspace', (t) => {
  const { root, projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local' } });
  const loc = loadLocation().docsLocation(projectsDir, 'app');
  assert.deepEqual([loc.mode, typeof loc.repo === 'string' && inside(root, loc.repo)], ['local', true], `repo: ${loc.repo}`);
});

test('#304 docsLocation: the local folder is never inside the product\'s repository', (t) => {
  const { root, projectsDir } = workspace(t, []);
  const productDir = path.join(root, 'repos', 'app');
  fs.mkdirSync(productDir, { recursive: true });
  fs.writeFileSync(path.join(projectsDir, 'app.json'), JSON.stringify({ id: 'app', name: 'App', folder: productDir }));
  loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local' } });
  const loc = loadLocation().docsLocation(projectsDir, 'app');
  assert.equal(loc.mode, 'local');
  assert.equal(inside(productDir, loc.repo) || path.resolve(productDir) === path.resolve(String(loc.repo)), false, `repo: ${loc.repo}`);
});

test('#304 docsLocation: two local projects get two different folders', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }, { id: 'web', name: 'Web', folder: '/x/web' }]);
  const projects = loadProjects();
  projects.updateProject(projectsDir, 'app', { docs: { mode: 'local' } });
  projects.updateProject(projectsDir, 'web', { docs: { mode: 'local' } });
  const { docsLocation } = loadLocation();
  const [a, b] = [docsLocation(projectsDir, 'app'), docsLocation(projectsDir, 'web')];
  assert.deepEqual([a.mode, b.mode, a.repo === b.repo], ['local', 'local', false]);
});

test('#304 docsLocation: local documents are separate from the product and never pushed', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local', push: true } });
  const loc = loadLocation().docsLocation(projectsDir, 'app');
  assert.deepEqual([loc.mode, loc.separate, loc.push, loc.docsProjectId, loc.source], ['local', true, false, null, 'settings']);
});

test('#304 the local folder has no remote: nothing can be pushed from it', (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local' } });
  const loc = loadLocation().docsLocation(projectsDir, 'app');
  assert.equal(loc.mode, 'local');
  assert.equal(fs.existsSync(path.join(loc.repo, '.git')), true, 'the local folder is a local git repository (commits, worktrees)');
  assert.equal(gitIn(loc.repo, ['remote']), '');
});

// ---- the runs (docsRunInputs) --------------------------------------------------------------------------

test('#304 docsRunInputs: a run of a local project works on the local folder and pushes nothing', async (t) => {
  const { projectsDir } = workspace(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  loadProjects().updateProject(projectsDir, 'app', { docs: { mode: 'local' } });
  const { docsLocation, docsRunInputs } = loadLocation();
  const loc = docsLocation(projectsDir, 'app');
  assert.equal(loc.mode, 'local');
  const inputs = await docsRunInputs(loc);
  assert.deepEqual([inputs.docs_repo, inputs.docs_folder, inputs.docs_push], [loc.repo, loc.folder, 'no']);
});

// ---- the Documents screen (fronts/plan/channels/docs) ----------------------------------------------------

test('#304 the Documents channel lists the items of the local folder', (t) => {
  const { ws } = localProject(t);
  const channels = require('../../fronts/plan/channels/docs')({ ws: { projects: ws.projectsDir }, active: new Map() });
  const items = channels.find((c) => c.channel === 'docs:list').fn({ projectId: 'app' });
  assert.deepEqual(items.map((i) => i.item), [ITEM]);
});

test('#304 the Documents channel reads a document of the local folder', (t) => {
  const { ws } = localProject(t);
  const channels = require('../../fronts/plan/channels/docs')({ ws: { projects: ws.projectsDir }, active: new Map() });
  const doc = channels.find((c) => c.channel === 'docs:read').fn({ projectId: 'app', item: ITEM, doc: 'intent' });
  assert.match(String(doc.source.markdown), /# Intent: Demo/);
});

test('#304 accepting a local document writes the local folder only: the product repository is untouched', (t) => {
  const { product, ws, loc } = localProject(t);
  const productHead = product.head();
  const channels = require('../../fronts/plan/channels/docs')({ ws: { projects: ws.projectsDir }, active: new Map() });
  const accepted = channels.find((c) => c.channel === 'docs:accept').fn({ projectId: 'app', item: ITEM, doc: 'intent' });
  assert.equal(accepted.status, 'accepted');
  assert.match(fs.readFileSync(path.join(loc.repo, ...String(loc.folder).split('/'), ITEM, 'intent.md'), 'utf8'), /status: accepted/);
  assert.deepEqual([product.head() === productHead, product.git('status', '--porcelain')], [true, '']);
  assert.equal(fs.existsSync(path.join(product.dir, 'docs', 'work')), false);
});
