// Steps of fronts/build/features/run-pr-checks-wait-184.feature (#184): a Remote run waiting on its pull
// request's checks, none registered yet, says so on its Merge station and its status; a project whose CI
// does not run on pull requests goes straight to the PR monitor. The reasons of the setup are in the
// feature's comment. #402: a PR with a failed job whose log is not available yet while another job still
// runs leaves the run waiting, its Merge station saying "waiting for the failed job's log". Reuses "the app is open" (fixtures.js), "the app is open with the pull request #{int}
// open on the platform" (roadmap-waiting-merge.steps.js), the Start panel's steps and "the run is running"
// (run.steps.js), the PR monitor's (pr-monitor.steps.js). Locators are roles and data-testid only
// (skills/ui-conventions).
//
// What the Run screen exposes (the renderer's contract for these steps):
// - data-testid="run-station" (run-header.js, exists): one per station of the stations row; the Merge
//   station's pill, while the step ci polls a PR with no check registered (its last step.probe: probe
//   pr_checks, state none, action poll), reads "waiting for the PR's checks (none yet)" instead of "Running".
// - data-testid="run-screen-status" (features/support/run-screen.js, exists): the run's status pill on the
//   tab row reads the same words then; its data-status stays "running".

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, Then } = require('../../../../features/steps/fixtures');
const { runScreenStatus } = require('../../../../features/support/run-screen');
const { startedRuns, workflowBase } = require('../../../../features/support/started-runs');
const workflows = require('../../../../features/support/workflows');

// a simulated Feature run in Remote mode (mock delays scaled down) reaches Merge in well under this
const MERGE_TIMEOUT = 150000;

// feature.yaml's Mode options by their label
const MODES = { Local: workflows.LOCAL, 'Remote (pull request)': workflows.REMOTE, 'Fork + PR': workflows.FORK };

const station = (page, name) => page.getByTestId('run-station').filter({ visible: true }).filter({ hasText: name }).first();

// ---- the run and the project --------------------------------------------------------------------

// #402 (#397's case): the PR watcher's snapshot of a PR whose job "test" failed while job "e2e" still runs,
// and the failed job's log is not available yet. The simulated pr_checks probe returns an object item of
// the sequence as the probe result (assumption for the developer); the watcher must not wake the agent
// (status pending) and the Merge station says "waiting for the failed job's log".
const FAILED_JOB_WHILE_ANOTHER_RUNS = {
  state: 'failed',
  detail: 'checks failed: test',
  snapshot: {
    state: 'open', head: 'a1', base: { ref: 'main', head: 'b1' }, behind: false, conflict: false,
    jobs: [
      { id: '1', name: 'test', status: 'completed', conclusion: 'failure', log_available: false, log: null },
      { id: '2', name: 'e2e', status: 'in_progress', conclusion: null, log_available: false, log: null },
    ],
    comments: [],
  },
};

// Started as the Start panel starts one (window.api.startRun), with the simulation scenario
// mockSequences.probes: every pr_checks poll of the step ci answers the given probe results, then shown on
// the Run screen (window.showRun).
async function startRemoteRunWithCiProbes(e2e, mode, ciProbes) {
  expect(MODES[mode], `a Mode of feature.yaml (${Object.keys(MODES).join(', ')})`).toBeTruthy();
  const page = e2e.window;
  const project = e2e.project;
  const res = await page.evaluate(async ({ file, inputs, projectId, folder, ci }) => {
    try {
      const out = await window.api.startRun({
        file, mock: true, projectId,
        inputs: { task: 'Add a /health endpoint', repo_path: folder, ...inputs },
        mockSequences: { probes: { ci } },
      });
      return { runId: out?.runId || null, answer: out };
    } catch (e) { return { thrown: String(e?.message || e) }; }
  }, { file: workflows.FEATURE.file, inputs: MODES[mode], projectId: project.id, folder: project.folder || project.repo, ci: ciProbes });
  expect(res.thrown, 'window.api.startRun rejected').toBeFalsy();
  expect(res.runId, `the run started (${JSON.stringify(res.answer)})`).toBeTruthy();
  e2e.startedRunId = res.runId;
  await page.evaluate((runId) => window.showRun(runId, { running: true }), res.runId);
}

// every pr_checks poll answers "none" (no check registered yet)
Given('a simulated Feature run in {string} mode is open whose pull request has no check registered yet', async ({ e2e }, mode) => {
  await startRemoteRunWithCiProbes(e2e, mode, ['none']);
});

// every pr_checks poll answers the snapshot of a failed job while another job still runs (#402)
Given('a simulated Feature run in {string} mode is open whose pull request has a failed job while another job still runs', async ({ e2e }, mode) => {
  await startRemoteRunWithCiProbes(e2e, mode, [FAILED_JOB_WHILE_ANOTHER_RUNS]);
});

// A GitHub Actions workflow on pushes to the branch only: no pull_request trigger, so no check ever
// shows on a PR. Written in the demo project's checkout, where the repository's CI definitions are read.
Given('the demo project\'s CI runs only on pushes to {string}, not on pull requests', async ({ e2e }, branch) => {
  const folder = e2e.project?.folder;
  expect(folder, 'the demo project has a checkout folder').toBeTruthy();
  const dir = path.join(folder, '.github', 'workflows');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ci.yml'), [
    'name: CI',
    'on:',
    '  push:',
    `    branches: [${branch}]`,
    'jobs:',
    '  test:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - run: npm test',
    '',
  ].join('\n'));
});

// ---- what the run shows -------------------------------------------------------------------------

Then('the run\'s {string} station says {string}', async ({ e2e }, name, text) => {
  await expect(station(e2e.window, name)).toContainText(text, { timeout: MERGE_TIMEOUT });
});

Then('the run\'s {string} station does not say {string}', async ({ e2e }, name, text) => {
  const st = station(e2e.window, name);
  await expect(st).toBeVisible();
  await expect(st).not.toContainText(text);
});

Then('the run\'s status says {string}', async ({ e2e }, text) => {
  const status = runScreenStatus(e2e.window);
  await expect(status).toContainText(text, { timeout: MERGE_TIMEOUT });
  await expect(status).toHaveAttribute('data-status', 'running');
});

// the run's events (<scratch>/workspace/runs/<id>/events.jsonl) hold no pr_checks probe: nothing waited
// for checks on its PR
Then('the run did not poll its pull request\'s checks', async ({ e2e }) => {
  // the latest Feature run: the one this scenario started (the demo workspace may hold older ones)
  const runs = startedRuns(e2e).filter((ev) => workflowBase(ev.workflow) === workflows.FEATURE.name)
    .sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  expect(runs.length, 'the Feature run this scenario started').toBeGreaterThan(0);
  const file = path.join(e2e.scratch, 'workspace', 'runs', runs[runs.length - 1].dir, 'events.jsonl');
  const probes = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
    .map((line) => { try { return JSON.parse(line); } catch { return null; } })
    .filter((ev) => ev?.type === 'step.probe' && ev.probe === 'pr_checks');
  expect(probes, 'pr_checks probes in the run\'s events').toEqual([]);
});
