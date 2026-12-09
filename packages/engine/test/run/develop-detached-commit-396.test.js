// #396: a Fix run's worktree is created detached (worktree.js) and fix.yaml's develop prompt never reads
// run_branch, so nothing puts it on a branch before the developer's first turn (#188 prepareRunBranch). A
// developer that commits its work on that detached HEAD must pass `develop` on visit 1: the run's branch is
// created at its commit, instead of failing the step with "not on a branch (detached HEAD)" and wasting a turn.
// Its uncommitted files still fail the step; a detached HEAD with nothing committed still fails
// (develop-commit-116.test.js).
// Seam: a mock run in a throwaway repository with a real linked worktree (worktree-helpers.js); the
// developer's answer is scripted through run.sendToAgent and plays its git work on the worktree.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fixture, git, commit } = require('../worktree-helpers');
const { tempWorkflow } = require('../engine-helpers');
const { WorkflowRun } = require('../../engine/workflow');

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

// develop(dir): the developer's git work on the worktree, at each visit
async function runScripted(t, develop) {
  const f = fixture(t, 'canonical');
  const { file } = tempWorkflow(t, WF);
  const run = new WorkflowRun({ file, inputs: { repo_path: f.repo }, mock: true, runsDir: path.join(f.tmp, 'runs'), worktreesDir: f.worktrees, skillsDirs: [] });
  const events = [];
  const r = { dir: null, visits: 0, detachedAtTurn: null, committed: null };
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'worktree.ready') r.dir = ev.work_dir || ev.dir;
  });
  run.sendToAgent = async (agent) => {
    // the worktree as the next step sees it (a successful run removes it at the end)
    if (agent === 'reviewer' && !r.atReview) r.atReview = { branch: git(r.dir, 'rev-parse', '--abbrev-ref', 'HEAD'), head: git(r.dir, 'rev-parse', 'HEAD') };
    if (agent !== 'developer') return { text: 'ok' };
    r.visits += 1;
    if (r.visits === 1) r.detachedAtTurn = git(r.dir, 'rev-parse', '--abbrev-ref', 'HEAD') === 'HEAD';
    develop(r.dir);
    r.committed = git(r.dir, 'rev-parse', 'HEAD');
    return { text: '```json\n' + JSON.stringify({ branch: 'HEAD', committed: true, summary: 'fixed' }) + '\n```' };
  };
  await run.start();
  r.events = events;
  r.finished = events.find((e) => e.type === 'workflow.finished');
  r.notCommitted = events.filter((e) => e.type === 'log' && e.kind === 'develop_not_committed');
  r.developed = events.filter((e) => e.type === 'step.finished' && e.step_id === 'develop').at(-1);
  r.ran = (id) => events.some((e) => e.type === 'step.started' && e.step_id === id);
  return r;
}

test('#396: a developer that commits on the detached worktree passes develop on visit 1, on a named branch', LIMIT, async (t) => {
  // the developer commits where it stands (the detached HEAD)
  const r = await runScripted(t, (d) => commit(d, 'fix-396.txt', 'fixed\n'));
  assert.equal(r.detachedAtTurn, true, 'the precondition of #396: the worktree is detached at the first develop turn');
  assert.deepEqual(r.notCommitted.map((e) => e.message), [], 'develop did not fail for a detached HEAD');
  assert.equal(r.finished?.status, 'success', r.finished?.error);
  assert.equal(r.visits, 1, 'one developer turn, none wasted');
  assert.equal(r.ran('review'), true, 'the run moved on to review');
  const branch = r.developed?.output?.branch;
  assert.ok(branch && branch !== 'HEAD', `develop records a named branch: ${branch}`);
  assert.equal(r.atReview?.branch, branch, 'the worktree is on that branch at review');
  assert.equal(r.atReview?.head, r.committed, 'the branch holds the developer\'s commit');
});

test('#396: a developer that commits on the detached worktree but leaves a file uncommitted still fails, naming it', LIMIT, async (t) => {
  const r = await runScripted(t, (d) => {
    commit(d, 'fix-396.txt', 'fixed\n');
    fs.writeFileSync(path.join(d, 'left-396.txt'), 'left out\n');
  });
  assert.equal(r.finished?.status, 'failed');
  assert.match(String(r.finished?.error), /did not commit: uncommitted changes in left-396\.txt/);
  assert.equal(r.ran('review'), false);
});
