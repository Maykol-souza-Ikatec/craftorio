// #439 the project's Merge automático (#422) reaches the run whatever inputs its workflow declares. The roadmap's
// start (service/seed-runs.js withProjectParams → overlayParams) adds `auto_merge` = { enabled, method } to the
// run's inputs when the project turns it on; the bundled workflows (feature, fix, refactor…) do not declare it, and
// the run must still merge its green PR with the project's method (run/setup.js resolveRunSettings → ctx.auto_merge).
// The #422 tests build the run's ctx by hand, so they never saw it dropped. Seam: the inputs from overlayParams
// (the roadmap's own call) for a project with the setting on/off, a WorkflowRun built on a bundled workflow (mock,
// not started) with them, its PR monitor step polled once with a green card through the run's two machine seams
// (`probe`, `prCommand`). A resume or a recovery reads the setting back from workflow.started (resumeSpec).
// The whole simulated runs: test/slow/auto-merge-roadmap-439.slow.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun, loadWorkflow } = require('../../engine/workflow');
const { overlayParams } = require('../../service/seed-runs');
const supervisor = require('../../domains/supervisor/supervisor');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const PR = { url: 'https://github.com/acme/widgets/pull/9', number: 9 };
const GREEN = { state: 'ready', detail: 'ready to merge (all 1 checks passed)', ci: { status: 'passed', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] } };

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-merge-439-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

// the run's inputs as the roadmap's start gives them: its own, then the project's layer (overlayParams)
function roadmapInputs(file, dir, autoMerge) {
  const project = { id: 'demo', name: 'demo', folder: dir, ...(autoMerge ? { autoMerge } : {}) };
  const own = { task: 'Merge the night\'s PRs', repo_path: dir, project_path: dir, mode: 'remote', base_branch: 'main' };
  return overlayParams({ project, wf: loadWorkflow(path.join(ROOT, 'workflows', file)) }, { file, inputs: { ...own }, typed: own, detected: {}, notices: [] });
}

function roadmapRun(t, file, autoMerge) {
  const dir = tmp(t);
  const run = new WorkflowRun({ file: path.join(ROOT, 'workflows', file), inputs: roadmapInputs(file, dir, autoMerge), mock: true, runsDir: dir, skillsDirs: [] });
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

test('#439 the project\'s method reaches the merge command (rebase)', async (t) => {
  const { run, step, commands } = roadmapRun(t, 'fix.yaml', { enabled: true, method: 'rebase' });
  await run.pollPrMonitor(step, {});
  assert.ok(mergeCommands(commands)[0]?.includes('--rebase'), JSON.stringify(commands));
});

test('#439 the setting is the run\'s own, not a workflow input: not in the run\'s inputs, recorded as run_settings', (t) => {
  const { run } = roadmapRun(t, 'feature.yaml', { enabled: true, method: 'squash' });
  assert.equal(run.inputs.auto_merge, undefined);
  assert.deepEqual(run.ctx.auto_merge, { enabled: true, method: 'squash' });
  const events = [];
  run.emitEvent = (type, data) => events.push({ type, ...data });
  run.recordStart();
  assert.deepEqual(events.find((e) => e.type === 'workflow.started')?.run_settings, { auto_merge: { enabled: true, method: 'squash' } });
});

test('#439 a resumed or recovered run keeps the setting its start recorded (resumeSpec)', (t) => {
  const dir = tmp(t);
  const started = { type: 'workflow.started', file: 'fix.yaml', inputs: { task: 'x', mode: 'remote' }, run_settings: { auto_merge: { enabled: true, method: 'merge' } } };
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${JSON.stringify(started)}\n`);
  const spec = supervisor.resumeSpec(dir, null);
  const run = new WorkflowRun({ file: path.join(ROOT, 'workflows', spec.file), inputs: { ...spec.inputs, repo_path: dir, project_path: dir }, mock: true, runsDir: dir, skillsDirs: [] });
  assert.deepEqual(run.ctx.auto_merge, { enabled: true, method: 'merge' });
});
