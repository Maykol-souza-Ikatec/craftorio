// #159: a whole mock run of workflows/security.yaml for the integration tests (slow/security-*-159.slow.test.js).
// Registers no test (test/test-suite-layout-305-306.test.js). The workflow is loaded when the run is built
// (the file is written after the tests: tests first).
// runSecurity(t, { inputs, mockSequences, answer, worktrees, onEvent, resume, after }) → { events, transitions, visited, gates, finished, repo, runsDir, runId }
// (resume: WorkflowRun's resume option; after: the earlier result whose repository and runs folder it reuses)
// (onEvent(ev): called on each event as it happens, e.g. to look at the worktree when a step starts)
// - the repository: a copy of the template one (helpers/git-fixture.js), the run in Local mode by default;
// - mockSequences: the run's (merged over verdict approved and a passing suite); the final check's recorded
//   tool outputs go in mockSequences.security_rerun.final_check (security-demo.js demoOutputs()'s shape);
// - answer(ev): what a gate gets: 'stop' stops the run there, { choice, note } or a choice id / boolean;
//   undefined: the gate's first choice (or approved), as --auto-approve.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');
const { Recorder } = require('../../engine/recorder');
const { repoFromTemplate } = require('./git-fixture');
const { runUntilStall } = require('./run-watch');

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'security.yaml');

async function runSecurity(t, { inputs = {}, mockSequences = {}, answer = () => undefined, worktrees = false, onEvent = () => {}, resume = null, after = null } = {}) {
  process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
  // #188 after: an earlier runSecurity's result, to resume it (same repository, runs and worktrees folders)
  const repo = after ? after.repo : repoFromTemplate(t);
  const runsDir = after ? after.runsDir : fs.mkdtempSync(path.join(os.tmpdir(), 'security-159-runs-'));
  if (!after) t.after(() => fs.rmSync(runsDir, { recursive: true, force: true, maxRetries: 5 }));
  // #188 worktrees: true → the run works in a worktree of its own (as the app's runs), under runsDir
  const worktreesDir = worktrees ? path.join(runsDir, 'worktrees') : undefined;
  const run = new WorkflowRun({
    ...(worktreesDir ? { worktreesDir } : {}),
    ...(resume ? { resume } : {}),
    file: WORKFLOW,
    inputs: { task: 'Fix the security finding', repo_path: repo, mode: 'local', check_command: 'node --version', secret_scan: 'off', ...inputs },
    mock: true,
    runsDir,
    mockSequences: { verdict: ['approved'], ...mockSequences, suite: { suite: ['pass'], ...(mockSequences.suite || {}) } },
  });
  const events = [];
  // #188 with worktrees the events go to the run's events.jsonl too, so a test can resume it (supervisor.resumeSpec)
  const rec = worktrees ? new Recorder(run.runDir) : null;
  run.on('event', (ev) => {
    if (rec) rec.write(ev);
    events.push(ev);
    onEvent(ev);
    if (ev.type !== 'approval.requested') return;
    const said = answer(ev);
    if (said === 'stop') { setImmediate(() => run.stop()); return; }
    const choices = ev.choices || [];
    const choice = said && typeof said === 'object' ? said.choice : said;
    const value = choice !== undefined ? choice : (choices.length ? choices[0].id : true);
    setImmediate(() => run.resolveApproval(ev.approval_id, value, 'user', (said && said.note) || ''));
  });
  await runUntilStall(run, { stallMs: 15000 }).catch((e) => { events.push({ type: 'test.stalled', error: e.message }); });
  const transitions = events.filter((e) => e.type === 'step.transition').map((e) => `${e.from}>${e.to}`);
  return {
    events, repo, transitions, runsDir, runId: run.runId,
    visited: [...new Set(events.filter((e) => e.type === 'step.started').map((e) => e.step_id))],
    gates: events.filter((e) => e.type === 'approval.requested'),
    finished: events.find((e) => e.type === 'workflow.finished') || null,
    stalled: events.find((e) => e.type === 'test.stalled') || null,
  };
}

module.exports = {
  runSecurity,
};
