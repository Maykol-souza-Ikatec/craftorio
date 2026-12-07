// #396: a Fix run's worktree is created detached (worktree.js) and fix.yaml's develop prompt never reads
// run_branch, so nothing puts it on a branch before the developer's first turn (#188 prepareRunBranch). A
// developer that commits its work on that detached HEAD must pass `develop` on visit 1: the run's branch is
// created at its commit, instead of failing the step with "not on a branch (detached HEAD)" and wasting a turn.
// A detached HEAD with nothing committed still fails (develop-commit-116.test.js).
// Seam: a mock run in a throwaway repository with a real linked worktree (worktree-helpers.js); the
// developer's answer is scripted through run.sendToAgent and plays its git work on the worktree.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { fixture, git, commit } = require('./worktree-helpers');
const { tempWorkflow } = require('./engine-helpers');
const { WorkflowRun } = require('../engine/workflow');

const LIMIT = { timeout: 90000 };

// like fix.yaml's develop step: a writing developer whose prompt never reads run_branch
const WF = [
  'apiVersion: craftorio/v1',
  'kind: Workflow',
  'metadata:',
  '  name: fixture-develop-detached-396',
  'inputs:',
  '  repo_path: { type: string, required: true }',
  'orchestrator:',
  '  worktree: { repo: "{{ inputs.repo_path }}", base: main }',
  'providers:',
  '  ai: { type: claude-code, command: claude }',
  'defaults:',
  '  working_dir: "{{ worktree_dir }}"',
  'agents:',
  '  developer: { provider: ai, model: m, session: ephemeral, capabilities: { tools: [read, edit, write, bash:git] } }',
  '  reviewer: { provider: ai, model: m, session: ephemeral, capabilities: { tools: [read, bash:git] } }',
  'steps:',
  '  - id: develop',
  '    agent: developer',
  '    prompt: "Fix the bug on the run\'s branch, with its regression test."',
  '    output_schema: { type: object, required: [branch, committed, summary], properties: { branch: { type: string }, committed: { type: boolean }, summary: { type: string } } }',
  '  - id: review',
  '    agent: reviewer',
  '    prompt: "Review the change."',
  '    transitions:',
  '      - { when: "true", goto: end }',
  '',
].join('\n');

test('#396: a developer that commits on the detached worktree passes develop on visit 1, on a named branch', LIMIT, async (t) => {
  const f = fixture(t, 'canonical');
  const { file } = tempWorkflow(t, WF);
  const run = new WorkflowRun({ file, inputs: { repo_path: f.repo }, mock: true, runsDir: path.join(f.tmp, 'runs'), worktreesDir: f.worktrees, skillsDirs: [] });
  const events = [];
  let dir = null;
  let visits = 0;
  let detachedAtTurn = null;
  let committed = null;
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'worktree.ready') dir = ev.work_dir || ev.dir;
  });
  run.sendToAgent = async (agent) => {
    if (agent !== 'developer') return { text: 'ok' };
    visits += 1;
    detachedAtTurn = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD') === 'HEAD';
    // the developer commits where it stands (the detached HEAD) and answers
    commit(dir, 'fix-396.txt', 'fixed\n');
    committed = git(dir, 'rev-parse', 'HEAD');
    return { text: '```json\n' + JSON.stringify({ branch: 'HEAD', committed: true, summary: 'fixed' }) + '\n```' };
  };
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  const notCommitted = events.filter((e) => e.type === 'log' && e.kind === 'develop_not_committed');
  const developed = events.filter((e) => e.type === 'step.finished' && e.step_id === 'develop').at(-1);

  assert.equal(detachedAtTurn, true, 'the precondition of #396: the worktree is detached at the first develop turn');
  assert.deepEqual(notCommitted.map((e) => e.message), [], 'develop did not fail for a detached HEAD');
  assert.equal(finished?.status, 'success', finished?.error);
  assert.equal(visits, 1, 'one developer turn, none wasted');
  assert.ok(events.some((e) => e.type === 'step.started' && e.step_id === 'review'), 'the run moved on to review');
  const branch = developed?.output?.branch;
  assert.ok(branch && branch !== 'HEAD', `develop records a named branch: ${branch}`);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), branch, 'the worktree is on that branch');
  assert.equal(git(dir, 'rev-parse', branch), committed, 'the branch holds the developer\'s commit');
});
