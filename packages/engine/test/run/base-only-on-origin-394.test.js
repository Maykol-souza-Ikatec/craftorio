// #394: a local workflow (orchestrator.worktree.remote: false) whose base branch exists only on origin
// (packages/engine/engine/worktree.js baseRef). Throwaway repositories in os.tmpdir() (test/worktree-helpers.js):
// `origin` (bare), `repo` (the workspace clone, only `main` as a local branch) and `other` (someone pushing
// `develop` to origin). Written before the fix: the worktree started from HEAD (main) and the local merge
// then refused, "the local branch "develop" does not exist".
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fixture, git, commit, logger } = require('../worktree-helpers');
const { prepareWorktree, mergeLocally } = require('../../engine/worktree');
const { WorkflowRun } = require('../../engine/workflow');

// `develop` pushed to origin by someone else, never fetched as a local branch in `repo`
function developOnlyOnOrigin(t) {
  const f = fixture(t, 'canonical');
  git(f.other, 'checkout', '-q', '-b', 'develop');
  const develop = commit(f.other, 'd.txt', 'd\n', 'develop work');
  git(f.other, 'push', '-q', 'origin', 'develop');
  return { ...f, develop };
}

test('#394 local workflow: a base only on origin starts the worktree from origin/<base> and the local merge succeeds', async (t) => {
  const f = developOnlyOnOrigin(t);
  const { lines, log } = logger();
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), log, remote: false });
  assert.equal(info.commit, f.develop, `the worktree starts from origin/develop's commit\n${lines.join('\n')}`);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), f.develop, 'the local develop is created from origin/develop');
  assert.ok(lines.some((l) => /created local branch "develop" from origin\/develop/.test(l)), lines.join('\n'));

  git(info.dir, 'checkout', '-q', '-b', 'test/394');
  const work = commit(info.dir, 't.txt', 't\n', 'tests');
  const merged = await mergeLocally({ repo: f.repo, dir: info.dir, base: 'develop', log });
  assert.equal(merged.commit, work);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), work, 'develop fast-forwarded to the run\'s branch');
});

test('#394 local workflow: an existing local <base> is never moved to origin/<base>', async (t) => {
  const f = developOnlyOnOrigin(t);
  git(f.repo, 'branch', 'develop', 'main'); // a local develop behind origin/develop
  const local = git(f.repo, 'rev-parse', 'refs/heads/develop');
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), remote: false, compareBase: false });
  assert.equal(info.commit, local);
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/develop'), local);
});

test('#394 local workflow: a base that exists neither locally nor on origin fails before any work, naming the branch', async (t) => {
  const f = fixture(t, 'canonical');
  await assert.rejects(
    prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-394'), remote: false }),
    /"develop"/,
  );
});

// ---- merge_blocked (workflows/test.yaml) when the local base is missing: Approve cannot pass, said so ----
const I18n = require('@craftorio/shared/i18n');
const { loadWorkflow } = require('../../engine/workflow');
const { render } = require('../../engine/run/templates');
const { methods: transitions } = require('../../engine/run/transitions');

test('#394 merge: a missing local base fails with code base_missing, carried into action_error', async (t) => {
  const f = developOnlyOnOrigin(t);
  const err = await mergeLocally({ repo: f.repo, dir: f.repo, base: 'develop' }).then(() => null, (e) => e);
  assert.equal(err?.code, 'base_missing', String(err?.message));
  const run = { ctx: {}, worktree: null, emitEvent: () => {} };
  assert.equal(await transitions.recoverFromActionError.call(run, { id: 'merge_blocked' }, { on_error: 'merge_blocked' }, err), 'merge_blocked');
  assert.equal(run.ctx.action_error.code, 'base_missing');
});

test('#394 merge_blocked (test.yaml): a missing base says Approve fails again and names the way out', (t) => {
  t.after(() => I18n.setLanguage('en'));
  const gate = loadWorkflow(path.join(__dirname, '..', '..', '..', '..', 'workflows', 'test.yaml')).steps.find((s) => s.id === 'merge_blocked');
  const inputs = { base_branch: 'develop' };
  const missing = render(gate.message, { inputs, action_error: { message: 'local merge: the local branch "develop" does not exist.', code: 'base_missing' } });
  assert.match(missing, /Approve fails again until the local branch develop exists/);
  assert.match(missing, /origin\/develop/);
  assert.match(missing, /Reject/);
  assert.doesNotMatch(missing, /try the merge again/);
  const other = render(gate.message, { inputs, action_error: { message: 'local merge: conflicts' } });
  assert.match(other, /Approve: try the merge again/);
  assert.doesNotMatch(other, /fails again/);
  I18n.setLanguage('pt-BR');
  assert.match(render(gate.message, { inputs, action_error: { message: 'x', code: 'base_missing' } }), /Aprovar falha de novo até o branch local develop existir/);
});

// ---- through the engine: a mock run of a local workflow (orchestrator.worktree.remote: false) ----
const LOCAL_WORKFLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-local-394
inputs:
  repo_path: { type: string, required: true }
  base_branch: { type: string, default: develop }
orchestrator:
  worktree:
    repo: "{{ inputs.repo_path }}"
    base: "{{ inputs.base_branch }}"
    remote: false
defaults:
  working_dir: "{{ worktree_dir }}"
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "work in {{ worktree_dir }}"
`;

async function runLocal(f) {
  const file = path.join(f.tmp, 'local-394.yaml');
  fs.writeFileSync(file, LOCAL_WORKFLOW);
  const run = new WorkflowRun({ file, inputs: { repo_path: f.repo }, mock: true, runsDir: path.join(f.tmp, 'runs'), worktreesDir: f.worktrees });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, true));
  });
  await run.start();
  return { events, finished: events.find((e) => e.type === 'workflow.finished') };
}

test('#394 engine: a local run whose base exists only on origin works from origin/<base>\'s commit', { timeout: 60000 }, async (t) => {
  const f = developOnlyOnOrigin(t);
  const { events, finished } = await runLocal(f);
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(events.find((e) => e.type === 'worktree.ready')?.commit, f.develop);
});

test('#394 engine: a local run whose base exists nowhere fails before its first agent step, naming the branch', { timeout: 60000 }, async (t) => {
  const f = fixture(t, 'canonical');
  const { events, finished } = await runLocal(f);
  assert.equal(finished.status, 'failed');
  assert.match(String(finished.error), /"develop"/);
  assert.ok(!events.some((e) => e.type === 'session.message_sent' || e.type === 'step.started'), events.map((e) => e.type).join(', '));
});
