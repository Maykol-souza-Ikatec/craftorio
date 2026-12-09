// #184 acceptance, written before the code: the Ways of working profile's `ci` (none | release | pr+release,
// packages/engine/service/areas/workflow-interview.js ciOf) reads what triggers each CI file, not words in it.
//
// Spec (the interface these tests assume): require('../../service/areas/workflow-interview')(ctx)
//   .workflowInterview({ projectId }) -> { profile, ... } under CRAFTORIO_SIMULATION_ONLY=1 (as in #844), its
//   profile.ci from the project's files:
// - none: no CI file; release: CI files, none of them run on pull/merge requests; pr+release: one does.
// - a GitHub workflow runs on PRs when its `on:` has pull_request, pull_request_target, or a push whose branch
//   filter matches a run's branch (a push with no branch filter does; `branches: [main]` only does not).
// - .gitlab-ci.yml runs on MRs when a job's rules test `$CI_PIPELINE_SOURCE == "merge_request_event"`, or its
//   `only:` lists merge_requests.
// - a comment or a `${{ github.event.pull_request... }}` expression is not a trigger.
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
const LIMIT = { timeout: 120000 };

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function simulation(t, value) {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  process.env.CRAFTORIO_SIMULATION_ONLY = value;
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
}

// a one-commit repository with these files ({ relative path: text })
function repoWith(t, files) {
  const dir = tmp(t, 'wfi-184-repo-');
  const cfg = path.join(tmp(t, 'wfi-184-gitcfg-'), 'config');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "scripts": { "test": "node --test" } }\n');
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  return dir;
}

async function ciOf(t, files) {
  simulation(t, '1');
  const ws = setupWorkspace(tmp(t, 'wfi-184-ws-'), { persist: false });
  seeds.seedSeeds(seeds.BUNDLED_SEEDS_DIR, ws.seeds);
  const project = await projects.createProject(ws.projects, { name: 'demo', folder: repoWith(t, files) });
  const ctx = { ws, host: { appVersion: '9.9.9', isPackaged: false }, oracleService: () => { throw new Error('no model under simulation'); }, events: { emit: () => {} }, notify: () => {} };
  const out = await loadArea()(ctx).workflowInterview({ projectId: project.id });
  return out.profile.ci;
}

const GH = '.github/workflows/ci.yml';
const JOB = ['jobs:', '  test:', '    runs-on: ubuntu-latest', '    steps:', '      - run: npm test', ''].join('\n');

test('#184 a workflow run only by hand, pull_request named in a comment and an expression: release, not pr+release', LIMIT, async (t) => {
  const yml = [
    '# CI does not run on pull_request: it is too costly; run it by hand on a pull request branch.',
    'name: CI',
    'on: workflow_dispatch',
    'jobs:',
    '  test:',
    '    runs-on: ubuntu-latest',
    "    if: github.event_name != 'pull_request'",
    '    steps:',
    '      - run: echo "PR ${{ github.event.pull_request.number }}"',
    '      - run: npm test',
    '',
  ].join('\n');
  assert.equal(await ciOf(t, { [GH]: yml }), 'release');
});

test('#184 a workflow on pull_request (a map with a base branch filter): pr+release', LIMIT, async (t) => {
  const yml = ['name: CI', 'on:', '  pull_request:', '    branches: [main]', JOB].join('\n');
  assert.equal(await ciOf(t, { [GH]: yml }), 'pr+release');
});

test('#184 a workflow on [push, pull_request_target]: pr+release', LIMIT, async (t) => {
  const yml = ['name: CI', 'on: [push, pull_request_target]', JOB].join('\n');
  assert.equal(await ciOf(t, { [GH]: yml }), 'pr+release');
});

test('#184 a workflow on push with no branch filter runs on a run\'s branch: pr+release', LIMIT, async (t) => {
  const yml = ['name: CI', 'on: push', JOB].join('\n');
  assert.equal(await ciOf(t, { [GH]: yml }), 'pr+release');
});

test('#184 a workflow on push to main only (and by hand): release', LIMIT, async (t) => {
  const yml = ['name: CI', 'on:', '  push:', '    branches: [main]', '  workflow_dispatch:', JOB].join('\n');
  assert.equal(await ciOf(t, { [GH]: yml }), 'release');
});

test('#184 one release-only workflow and one on pull_request: pr+release', LIMIT, async (t) => {
  const release = ['name: Release', 'on:', '  push:', '    tags: ["v*"]', JOB].join('\n');
  const pr = ['name: CI', 'on: [pull_request]', JOB].join('\n');
  assert.equal(await ciOf(t, { '.github/workflows/release.yml': release, '.github/workflows/pr.yml': pr }), 'pr+release');
});

test('#184 .gitlab-ci.yml with a job whose rules run on merge_request_event: pr+release', LIMIT, async (t) => {
  const yml = [
    'stages: [test]',
    'test:',
    '  stage: test',
    '  script: npm test',
    '  rules:',
    "    - if: '$CI_PIPELINE_SOURCE == \"merge_request_event\"'",
    '',
  ].join('\n');
  assert.equal(await ciOf(t, { '.gitlab-ci.yml': yml }), 'pr+release');
});

test('#184 .gitlab-ci.yml with only: [merge_requests]: pr+release', LIMIT, async (t) => {
  const yml = ['test:', '  script: npm test', '  only: [merge_requests]', ''].join('\n');
  assert.equal(await ciOf(t, { '.gitlab-ci.yml': yml }), 'pr+release');
});

test('#184 .gitlab-ci.yml naming merge_request only in a comment (jobs on main and tags): release', LIMIT, async (t) => {
  const yml = [
    '# No merge_request pipelines here: merge_request_event would cost too many minutes.',
    'test:',
    '  script: npm test',
    '  rules:',
    '    - if: \'$CI_COMMIT_BRANCH == "main"\'',
    '    - if: $CI_COMMIT_TAG',
    '',
  ].join('\n');
  assert.equal(await ciOf(t, { '.gitlab-ci.yml': yml }), 'release');
});

test('#184 no CI file: none (unchanged)', LIMIT, async (t) => {
  assert.equal(await ciOf(t, { 'README.md': 'pull_request and merge_request in a README are no CI\n' }), 'none');
});
