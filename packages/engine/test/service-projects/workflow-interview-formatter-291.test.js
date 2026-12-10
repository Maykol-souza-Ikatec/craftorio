// #291 (onboarding step 3): the free profile names the repository's formatter (`formatter: 'prettier'`) when it holds
// a Prettier config (.prettierrc*, prettier.config.*, a `prettier` key in package.json), the fact step 3's style
// adjustment reads (domains/project/project-onboarding.js typeAdjustments). Seam: workflowInterview({ projectId })
// under CRAFTORIO_SIMULATION_ONLY=1 (no model), as workflow-interview-free-profile-640.test.js sets it up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const projects = require('../../domains/project/projects');
const seeds = require('../../domains/seed/seeds');

const loadArea = () => require('../../service/areas/workflow-interview');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function simulation(t) {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
}

// a one-commit repository holding `files` ({ <relative path>: <content> })
function gitRepo(t, files) {
  const dir = tmp(t, 'wfi-291-repo-');
  const cfg = path.join(tmp(t, 'wfi-291-gitcfg-'), 'config');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  return dir;
}

async function profileOf(t, files) {
  simulation(t);
  const ws = setupWorkspace(tmp(t, 'wfi-291-ws-'), { persist: false });
  seeds.seedSeeds(seeds.BUNDLED_SEEDS_DIR, ws.seeds);
  const project = await projects.createProject(ws.projects, { name: 'demo', folder: gitRepo(t, files) });
  const ctx = { ws, host: { appVersion: '9.9.9', isPackaged: false }, oracleService: () => { throw new Error('no model under simulation'); }, events: { emit: () => {} }, notify: () => {} };
  const out = await loadArea()(ctx).workflowInterview({ projectId: project.id });
  return out.profile;
}

const PKG = '{ "scripts": { "test": "node --test" } }\n';

test('#291 a .prettierrc file makes the profile name prettier as the formatter', async (t) => {
  const profile = await profileOf(t, { 'package.json': PKG, '.prettierrc.json': '{ "semi": false }\n' });
  assert.equal(profile.formatter, 'prettier');
});

test('#291 a prettier.config.* file in a sub-folder makes the profile name prettier', async (t) => {
  const profile = await profileOf(t, { 'package.json': PKG, 'web/prettier.config.js': 'module.exports = {};\n' });
  assert.equal(profile.formatter, 'prettier');
});

test('#291 a prettier key in package.json makes the profile name prettier', async (t) => {
  const profile = await profileOf(t, { 'package.json': '{ "scripts": { "test": "node --test" }, "prettier": { "semi": false } }\n' });
  assert.equal(profile.formatter, 'prettier');
});

test('#291 no Prettier config (and a package.json that is not JSON) leaves the formatter out of the profile', async (t) => {
  const plainRepo = await profileOf(t, { 'package.json': PKG, 'README.md': 'prettier is mentioned here only\n' });
  const broken = await profileOf(t, { 'package.json': '{ not json' });
  assert.deepEqual(['formatter' in plainRepo, 'formatter' in broken], [false, false]);
});
