// #425: a branch that still has a work-in-progress commit never lands. Run on a plain run state with a fake (or a
// real-git) machine adapter, as test/run/push-base-step-861.test.js does:
//   - wipGuardOutput / agentAnswerUnlessWip (run/checkout.js): pr-pipeline's ci and pr_open (`wip_guard`) skip the
//     agent's turn when the run's commits hold a WIP one ({ wip_commits: true, wip }), only in a workflow with a
//     clean_history step (`squash_history`);
//   - mergeWorktreeLocally (run/transitions.js): the local merge refuses WIP commits only in such a workflow;
//   - actionErrorRoute: a local merge refused for WIP commits (code wip_commits) goes back to the history step;
//   - squashRunHistory: the clean_history step's output gets `history`.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');
const worktree = require('../../engine/worktree');
const { commit, fixture, git } = require('../worktree-helpers');

const CLEAN = { id: 'clean_history', squash_history: true };
const CI = { id: 'ci', wip_guard: true };
const WIP = [{ sha: '0123456789abcdef', subject: 'wip interview screens' }];

function state({ steps = [CLEAN, CI], wip = WIP, machine = {}, dir = '/ws/worktrees/run1' } = {}) {
  const events = [];
  const calls = [];
  const s = Object.create(WorkflowRun.prototype);
  Object.assign(s, {
    mock: false,
    machine: { simulated: true, wipCommits: async (a) => { calls.push(a); return wip; }, ...machine },
    worktree: { repo: '/ws/repos/app', dir, base: 'main' },
    wf: { orchestrator: {}, steps },
    ctx: { inputs: {}, vars: {} },
    abort: { signal: { aborted: false } },
    emitEvent: (type, data) => events.push({ type, ...data }),
  });
  return { s, events, calls };
}
const warnings = (events) => events.filter((e) => e.type === 'log' && e.level === 'warn').map((e) => e.message);

// ---- wip_guard -------------------------------------------------------------------------------------

test('#425 wip_guard: a WIP commit on the branch skips the turn of ci with wip_commits, and says so in the chat', async () => {
  const { s, events } = state();
  const out = await s.wipGuardOutput(CI);
  assert.deepEqual(out, { wip_commits: true, wip: WIP });
  const [line] = warnings(events);
  assert.match(line, /^ci: 1 work-in-progress commit/);
  assert.match(line, /01234567 "wip interview screens"/);
});

test('#425 wip_guard: no WIP commit, a step without wip_guard, or a workflow without clean_history lets the turn run', async () => {
  assert.equal(await state({ wip: [] }).s.wipGuardOutput(CI), null);
  assert.equal(await state().s.wipGuardOutput({ id: 'pr_open' }), null);
  const noClean = state({ steps: [CI] });
  assert.equal(await noClean.s.wipGuardOutput(CI), null);
  assert.equal(noClean.calls.length, 0, 'the commits are not even read');
  assert.equal(await state({ dir: '' }).s.wipGuardOutput(CI), null, 'no worktree');
});

test('#425 wip_guard: the commits cannot be read → the turn runs (never blocks on a git error)', async () => {
  const { s } = state({ machine: { wipCommits: async () => { throw new Error('not a git repository'); } } });
  assert.equal(await s.wipGuardOutput(CI), null);
});

test('#425 agentAnswerUnlessWip: with a WIP commit the agent is never called; without one its answer is the step\'s', async () => {
  const asked = [];
  const guarded = state();
  guarded.s.agentStepAnswer = async (step) => { asked.push(step.id); return { ci_status: 'success' }; };
  assert.deepEqual(await guarded.s.agentAnswerUnlessWip(CI, {}), { wip_commits: true, wip: WIP });
  assert.deepEqual(asked, []);
  const clean = state({ wip: [] });
  clean.s.agentStepAnswer = async (step) => { asked.push(step.id); return { ci_status: 'success' }; };
  assert.deepEqual(await clean.s.agentAnswerUnlessWip(CI, {}), { ci_status: 'success' });
  assert.deepEqual(asked, ['ci']);
});

test('#425 wip_guard on a real Remote branch: the engine WIP commit is found, the teammate\'s merged one on origin/main is not', async (t) => {
  const f = fixture(t);
  commit(f.other, 'theirs.txt', 'theirs\n', 'feat(api): draft, wip (#9)');
  git(f.other, 'push', '-q', 'origin', 'main');
  git(f.repo, 'fetch', '-q', 'origin');
  git(f.repo, 'switch', '-q', '-c', 'feat/x', 'origin/main');
  commit(f.repo, 'a.txt', 'changed\n', 'feat(engine): history step (#425)');
  const saved = commit(f.repo, 'b.txt', 'saved\n', 'WIP: uncommitted work of run 20261207-220000-abcd1234');
  const { s } = state({ dir: f.repo, machine: { simulated: false, wipCommits: worktree.wipCommits } });
  s.worktree.remote = true;
  const out = await s.wipGuardOutput({ id: 'pr_open', wip_guard: true });
  assert.deepEqual(out?.wip.map((c) => c.sha), [saved]);
});

// ---- the local merge -------------------------------------------------------------------------------

test('#425 merge: local refuses WIP commits only in a workflow with a clean_history step', async () => {
  for (const [steps, refuse] of [[[CLEAN, { id: 'push_main' }], true], [[{ id: 'verify_change' }], false]]) {
    const merges = [];
    const { s } = state({ steps, machine: { mergeLocal: async (a) => { merges.push(a.refuseWip); return { skipped: true, output: 'simulated' }; } } });
    await s.mergeWorktreeLocally();
    assert.deepEqual(merges, [refuse], steps.map((x) => x.id).join(','));
  }
});

test('#425 mergeLocally with refuseWip off (a workflow with no history step) lands a branch with a WIP commit', async (t) => {
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await worktree.prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'feat/x');
  const tip = commit(dir, 'w.txt', 'w\n', 'wip interview screens');
  await worktree.mergeLocally({ repo: f.repo, dir, base: 'main', refuseWip: false });
  assert.equal(git(f.repo, 'rev-parse', 'main'), tip);
});

test('#425 actionErrorRoute: a merge refused for WIP commits goes back to clean_history, whatever on_error says', () => {
  const wip = Object.assign(new Error('local merge: feat/x still has 1 work-in-progress commit(s)'), { code: 'wip_commits' });
  const t = { merge: 'local', on_error: 'resolve_merge', recover: true };
  const { s } = state({ steps: [CLEAN, { id: 'merge_blocked' }, { id: 'resolve_merge' }] });
  assert.deepEqual(s.actionErrorRoute({ id: 'merge_blocked' }, t, wip), { on_error: 'clean_history' });
  // the merge of clean_history itself keeps its own route (never a loop on itself)
  assert.deepEqual(s.actionErrorRoute(CLEAN, t, wip), { on_error: 'resolve_merge', recover: true });
  // any other error, or a workflow with no history step: the transition's on_error
  assert.deepEqual(s.actionErrorRoute({ id: 'merge_blocked' }, t, new Error('conflict')), { on_error: 'resolve_merge', recover: true });
  const plain = state({ steps: [{ id: 'merge_blocked' }] }).s;
  assert.deepEqual(plain.actionErrorRoute({ id: 'merge_blocked' }, t, wip), { on_error: 'resolve_merge', recover: true });
  assert.equal(plain.actionErrorRoute({ id: 'merge_blocked' }, { merge: 'local' }, wip), null, 'no route: the error ends the step');
  assert.equal(s.actionErrorRoute({ id: 'merge_blocked' }, t, Object.assign(wip, { fatal: true })), null, 'a fatal error is never rerouted');
});

// ---- squash_history --------------------------------------------------------------------------------

test('#425 squashRunHistory: the clean_history output gets history; a cleaned branch emits worktree.history_cleaned', async () => {
  const commits = [{ message: 'feat(engine): clean (#425)' }];
  const got = [];
  const { s, events } = state({ machine: { cleanHistory: async (a) => { got.push(a.commits); return { status: 'cleaned', branch: 'feat/x', before: 'aaa', after: 'bbb', replaced: 4, commits: 1 }; } } });
  const out = await s.squashRunHistory(CLEAN, { status: 'ready', commits, summary: 's' });
  assert.deepEqual(got, [commits]);
  assert.deepEqual(out, { status: 'ready', commits, summary: 's', history: { status: 'cleaned', before: 'aaa', after: 'bbb', replaced: 4 } });
  assert.deepEqual(events.filter((e) => e.type === 'worktree.history_cleaned').map((e) => [e.step_id, e.branch, e.replaced]), [['clean_history', 'feat/x', 4]]);
});

test('#425 squashRunHistory: a refusal or a git error is history refused with the reason; another step is untouched', async () => {
  const refused = state({ machine: { cleanHistory: async () => ({ status: 'refused', reason: 'a clean commit has no message' }) } }).s;
  assert.deepEqual((await refused.squashRunHistory(CLEAN, { commits: [] })).history, { status: 'refused', reason: 'a clean commit has no message' });
  const broken = state({ machine: { cleanHistory: async () => { throw new Error('fatal: bad object\nmore'); } } }).s;
  assert.deepEqual((await broken.squashRunHistory(CLEAN, { commits: [] })).history, { status: 'refused', reason: 'fatal: bad object' });
  const out = { ci_status: 'success' };
  assert.equal(await refused.squashRunHistory(CI, out), out);
});
