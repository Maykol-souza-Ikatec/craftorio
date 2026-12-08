// #439 the project's Merge automático (#422) reaches the run whatever inputs its workflow declares. The roadmap's
// start (service/seed-runs.js overlayParams) adds `auto_merge` = { enabled, method } to the run's inputs when the
// project turns it on; the bundled workflows (feature, fix, refactor…) do not declare it, and the run must still
// merge its green PR with the project's method. The #422 tests build `ctx.inputs` by hand, so they never saw it
// dropped. Seam: a WorkflowRun built on a bundled workflow (mock, not started) with the inputs the roadmap gives,
// its PR monitor step polled once with a green card through the run's two machine seams (`probe`, `prCommand`).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const PR = { url: 'https://github.com/acme/widgets/pull/9', number: 9 };
const GREEN = { state: 'ready', detail: 'ready to merge (all 1 checks passed)', ci: { status: 'passed', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] } };

// the run as the roadmap starts it: its required inputs plus, setting on, what seed-runs adds for the project
function roadmapRun(t, file, autoMerge) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-merge-439-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const inputs = { task: 'Merge the night\'s PRs', repo_path: runsDir, project_path: runsDir, mode: 'remote', base_branch: 'main', ...(autoMerge ? { auto_merge: autoMerge } : {}) };
  const run = new WorkflowRun({ file: path.join(ROOT, 'workflows', file), inputs, mock: true, runsDir, skillsDirs: [] });
  const commands = [];
  run.machine = { ...run.machine, transitionFault: () => {}, prCommand: async ({ cli, args }) => { commands.push([cli, ...(args || [])]); return { exit_code: 0, output: '' }; } };
  run.probe = async () => GREEN;
  run.emitEvent = () => {};
  const output = { pr_url: PR.url, pr_number: PR.number, conflict: false, ci_status: 'success' };
  run.ctx.steps = { ...run.ctx.steps, ci: { output }, pr_open: { output } };
  const step = run.wf.steps.find((s) => s.id === 'pr_monitor');
  assert.ok(step, `${file} has a pr_monitor step`);
  return { run, step, commands };
}
const mergeCommands = (commands) => commands.filter((c) => c[1] === 'pr' && c[2] === 'merge');

for (const file of ['feature.yaml', 'fix.yaml', 'refactor.yaml']) {
  test(`#439 ${file}: Merge automático on, the run's PR monitor merges the green PR with the project's method`, async (t) => {
    const { run, step, commands } = roadmapRun(t, file, { enabled: true, method: 'squash' });
    await run.pollPrMonitor(step, {});
    const merges = mergeCommands(commands);
    assert.equal(merges.length, 1, `one merge command (got ${JSON.stringify(commands)})`);
    assert.ok(merges[0].includes('--squash'), 'with the project\'s method');
    assert.ok(!merges[0].includes('--admin'), 'never --admin');
  });

  test(`#439 ${file}: Merge automático off, the green PR waits (no merge command)`, async (t) => {
    const { run, step, commands } = roadmapRun(t, file, null);
    const next = await run.pollPrMonitor(step, {});
    assert.equal(next, null);
    assert.deepEqual(mergeCommands(commands), []);
  });
}
