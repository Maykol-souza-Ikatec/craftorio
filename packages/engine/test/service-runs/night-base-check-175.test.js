// #175 the whole suite at the Night watch's end, and the run that merged a red change
// (packages/engine/service/areas/base-health.js afterNightEnded, packages/engine/domains/project/base-health.js
// mergedSince). Seam as test/service-runs/base-health-stage-749.test.js: the project's repo has no test
// command, so a check that reaches the suite ends `error` after one 'running' push.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService, gitRepo } = require('../service/helpers');

const loadArea = () => require('../../service/areas/base-health');
const { mergedSince } = require('../../domains/project/base-health');

let saved;
test.beforeEach(() => {
  saved = { locks: process.env.CRAFTORIO_LOCKS_DIR, inherit: process.env.CRAFTORIO_SUITE_SLOT };
  delete process.env.CRAFTORIO_SUITE_SLOT;
  saved.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'night175-locks-'));
  process.env.CRAFTORIO_LOCKS_DIR = saved.dir;
});
test.afterEach(() => {
  for (const [k, v] of [['CRAFTORIO_LOCKS_DIR', saved.locks], ['CRAFTORIO_SUITE_SLOT', saved.inherit]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  fs.rmSync(saved.dir, { recursive: true, force: true, maxRetries: 3 });
});

async function setup(t, onRed) {
  const { service, api } = makeService(t);
  if (onRed) api['settings:set']({ baseCheck: { onRed } });
  const repo = gitRepo(t);
  const project = await api['projects:create']({ name: 'night175', folder: repo.dir });
  const pushes = [];
  const ctx = {
    ws: service.workspace(), active: new Map(), isReleaseRun: () => false, notify: () => {},
    events: { emit: (channel, payload) => pushes.push({ channel, payload }) },
  };
  const gitIn = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  return { area: loadArea()(ctx), project, repo, pushes, gitIn };
}

test('#175 the Night watch\'s end starts no check while Settings › Execution › Base check is off', async (t) => {
  const { area } = await setup(t);
  assert.deepEqual(area.afterNightEnded(), []);
});

test('#175 the Night watch\'s end runs the whole suite on each git project\'s base', async (t) => {
  const { area, project, pushes, gitIn } = await setup(t, 'issue');
  const checks = area.afterNightEnded();
  assert.equal(checks.length, 1, 'one check per git project');
  const r = await checks[0];
  assert.equal(r.commit, gitIn('rev-parse', 'HEAD'), 'on the base tip (main)');
  assert.equal(pushes.filter((x) => x.channel === 'baseCheck:changed' && x.payload?.projectId === project.id && x.payload?.status === 'running').length, 1, 'the suite ran once');
});

test('#175 without a base_branch the Night watch checks the repository\'s default branch (origin/HEAD), not the checked-out one', async (t) => {
  const { area, gitIn } = await setup(t, 'issue');
  gitIn('branch', '-m', 'main', 'master');
  const masterTip = gitIn('rev-parse', 'HEAD');
  gitIn('update-ref', 'refs/remotes/origin/master', masterTip);
  gitIn('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master');
  gitIn('checkout', '-q', '-b', 'feature');
  gitIn('commit', '-q', '--allow-empty', '-m', 'on feature');
  assert.notEqual(gitIn('rev-parse', 'HEAD'), masterTip);
  const checks = area.afterNightEnded();
  assert.equal(checks.length, 1, 'one check per git project');
  const r = await checks[0];
  assert.equal(r.commit, masterTip, `on master's tip, the default branch: ${JSON.stringify({ commit: r.commit, status: r.status, error: r.error })}`);
});

test('#175 mergedSince names the runs whose local merge is a commit since the last green one', async (t) => {
  const { repo, gitIn } = await setup(t);
  const green = gitIn('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(repo.dir, 'a.txt'), 'a\n');
  gitIn('add', '.');
  gitIn('commit', '-m', 'a');
  const merged = gitIn('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(repo.dir, 'b.txt'), 'b\n');
  gitIn('add', '.');
  gitIn('commit', '-m', 'b');
  const red = gitIn('rev-parse', 'HEAD');
  const runs = () => [
    { runId: 'run-old', localMerge: { commit: green } },
    { runId: 'run-merged', localMerge: { commit: merged } },
    { runId: 'run-none', localMerge: null },
  ];
  assert.deepEqual(await mergedSince(repo.dir, { lastGreen: green, commit: red, runs }), ['run-merged']);
  assert.deepEqual(await mergedSince(repo.dir, { lastGreen: null, commit: red, runs }), [], 'no last green commit: unknown');
  assert.deepEqual(await mergedSince(repo.dir, { lastGreen: green, commit: red }), [], 'no runs: unknown');
});
