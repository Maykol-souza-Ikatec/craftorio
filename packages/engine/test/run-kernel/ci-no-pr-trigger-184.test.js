// #184 acceptance, written before the code: the `ci` step (fragments/pr-pipeline.yaml, wait: pr_checks,
// grace 10m) of a repository whose CI does not run on pull requests ends at once instead of waiting 10 minutes
// for checks that never come and then paying an agent turn.
//
// Spec (the interface these tests assume): packages/engine/engine/run/transitions.js `methods.pollStep` on a fake
// run (as wait-parent-738.test.js), the fragment's real `ci` step, the run's worktree (ctx.worktree_dir, on the
// run's branch ctx.run_branch) a git repository with the CI files of each case:
// - the probe says `none` (no check on the PR/MR) and no workflow of the worktree triggers on the run's PR/branch
//   (no pull_request / pull_request_target, push to main only; GitLab: no merge-request rule; or no CI at all):
//   the step ends on that first poll, with no agent turn, its output saying "Not tested on CI: the repository's
//   CI does not run on pull requests", and the step's transitions take it to pr_monitor;
// - with a PR trigger the grace stays: `none` polls again without the agent before 10 minutes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { execFileSync } = require('child_process');
const { methods } = require('../../engine/run/transitions');
const { evalExpr } = require('../../engine/run/templates');

const FRAGMENT = path.join(__dirname, '..', '..', '..', '..', 'fragments', 'pr-pipeline.yaml');
const ciStep = () => ({ id: 'ci', agent: 'ci_pusher', ...yaml.load(fs.readFileSync(FRAGMENT, 'utf8')).steps.ci });
const BRANCH = 'craftorio/run-184';
const PR = 'https://github.com/acme/widgets/pull/42';
const NOT_TESTED = /Not tested on CI: the repository's CI does not run on pull requests/;
const NONE = { state: 'none', detail: 'no check registered on the head commit yet' };
const JOB = ['jobs:', '  test:', '    runs-on: ubuntu-latest', '    steps:', '      - run: npm test', ''].join('\n');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

// the run's worktree: a repository with these files, checked out on the run's branch
function worktree(t, files) {
  const dir = tmp(t, 'ci-184-wt-');
  const cfg = path.join(tmp(t, 'ci-184-gitcfg-'), 'config');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'README.md'), 'demo\n');
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  git('checkout', '-q', '-b', BRANCH);
  return dir;
}

function fakeRun(dir, states) {
  const probes = [];
  const events = [];
  const finished = [];
  const output = { pr_url: PR, pr_number: 42, ci_status: 'pending' };
  const run = {
    ...methods,
    ctx: {
      inputs: { mode: 'remote', base_branch: 'main', parent_pr: '', parent_branch: '', repo_path: dir, issue: '', task: 'the task' },
      worktree_dir: dir, run_branch: BRANCH, vars: {}, steps: { ci: { output, visits: 1 } },
    },
    worktree: { dir, workDir: dir, repo: dir, branch: BRANCH, base: 'main' },
    probeStats: {},
    abort: new AbortController(),
    emitEvent: (type, data) => events.push({ type, ...data }),
    logDecisions: () => {},
    probe: async (args) => { probes.push(args); return states.shift() || NONE; },
    loopWait: async (step) => step.id,
    // what the step ends with when the engine finishes it without an agent turn
    finishStep: async (step, st, out) => { finished.push(out); return 'finished'; },
  };
  const st = { output: { ...output }, iteration: 1, lastAgentAt: Date.now() };
  return { run, st, probes, events, finished };
}

// the first transition of the step whose `when` holds for this output (the engine's order)
function take(step, output) {
  const scope = { output, inputs: { mode: 'remote', base_branch: 'main', parent_pr: '', parent_branch: '' }, vars: {}, steps: { ci: { output } } };
  for (const tr of step.transitions || []) {
    let ok = false;
    try { ok = !tr.when || !!evalExpr(String(tr.when), scope); } catch { ok = false; }
    if (ok) return tr.goto;
  }
  return null;
}

// the step ended on its first poll, no agent turn, the PR not tested on CI, going to pr_monitor
async function assertEndsAtOnce(t, files) {
  const step = ciStep();
  const { run, st, probes, finished } = fakeRun(worktree(t, files), [NONE]);
  const next = await run.pollStep(step, st, Date.now());
  assert.notEqual(next, null, 'no agent turn: the engine ends the step itself');
  assert.notEqual(next, 'ci', 'no grace: the step does not poll again for checks that never come');
  assert.equal(run.probeStats.ci?.agent_calls || 0, 0, 'no agent call');
  assert.ok(probes.length <= 1, `one poll at most (${probes.length})`);
  const out = finished.length ? finished.at(-1) : st.output;
  assert.match(JSON.stringify(out), NOT_TESTED, `the step's output says the PR was not tested on CI: ${JSON.stringify(out)}`);
  if (finished.length) assert.equal(take(step, out), 'pr_monitor', `the ci step's transitions take ${JSON.stringify(out)} to pr_monitor`);
  else assert.equal(next, 'pr_monitor');
}

// the step polls again for its checks, with no agent turn and nothing finished
async function assertKeepsPolling(t, files, { sinceLastTurnMs = 0 } = {}) {
  const { run, st, finished } = fakeRun(worktree(t, files), [NONE]);
  st.lastAgentAt = Date.now() - sinceLastTurnMs;
  const next = await run.pollStep(ciStep(), st, Date.now());
  assert.equal(next, 'ci', 'polls again within the 10m grace');
  assert.equal(finished.length, 0, 'the step is not finished');
  assert.equal(run.probeStats.ci.agent_calls, 0, 'no agent call before the grace');
}

test('#184 GitHub workflows on push to main and by hand only: ci ends at once, not tested on CI, to pr_monitor', async (t) => {
  const yml = ['name: CI', '# runs on pull_request? no: by hand', 'on:', '  push:', '    branches: [main]', '  workflow_dispatch:', JOB].join('\n');
  await assertEndsAtOnce(t, { '.github/workflows/ci.yml': yml });
});

test('#184 .gitlab-ci.yml with no merge-request rule: ci ends at once, not tested on CI, to pr_monitor', async (t) => {
  const yml = ['test:', '  script: npm test', '  rules:', '    - if: \'$CI_COMMIT_BRANCH == "main"\'', ''].join('\n');
  await assertEndsAtOnce(t, { '.gitlab-ci.yml': yml });
});

test('#184 no CI file at all: ci ends at once, not tested on CI, to pr_monitor', async (t) => {
  await assertEndsAtOnce(t, {});
});

test('#184 guard: a workflow on pull_request keeps the 10m grace (polls, no agent turn)', async (t) => {
  const yml = ['name: CI', 'on: [pull_request]', JOB].join('\n');
  await assertKeepsPolling(t, { '.github/workflows/ci.yml': yml }, { sinceLastTurnMs: 9 * 60000 });
});

test('#184 guard: a workflow on push with a branch filter matching the run\'s branch keeps the grace', async (t) => {
  const yml = ['name: CI', 'on:', '  push:', "    branches: ['craftorio/**']", JOB].join('\n');
  await assertKeepsPolling(t, { '.github/workflows/ci.yml': yml });
});

test('#184 guard: .gitlab-ci.yml with a merge_request_event rule keeps the grace', async (t) => {
  const yml = ['test:', '  script: npm test', '  rules:', "    - if: '$CI_PIPELINE_SOURCE == \"merge_request_event\"'", ''].join('\n');
  await assertKeepsPolling(t, { '.gitlab-ci.yml': yml });
});
