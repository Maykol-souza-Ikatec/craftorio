// #861: `type: push_base` (push_main in Local mode), the engine's push of the local base after the
// local merge. The step is run on a plain run state with a fake machine adapter (a system boundary:
// git and the user's repository), as test/release-rounds-internals-324-325.test.js does for
// release_version. Never fails the run; its output keeps pushed / summary; a push that cannot go
// leaves a warning in the run's chat: the reason, then each command on a line of its own.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const { WorkflowRun } = require('../../engine/workflow');

const STEP = { id: 'push_main', type: 'push_base' };

function state({ pushBase, merged = true, rewindBase = async () => ({ ok: true, onto: 'b'.repeat(40) }) } = {}) {
  const events = [];
  const calls = [];
  const rewinds = [];
  const s = {
    mock: false,
    machine: { simulated: false, pushBase: async (a) => { calls.push(a); return pushBase(a); }, rewindBase: async (a) => { rewinds.push(a); return rewindBase(a); } },
    worktree: { repo: '/ws/repos/finance-app', base: 'main' },
    ctx: merged ? { local_merge: { branch: 'feat/x', base: 'main', commit: 'abc' } } : {},
    emitEvent: (type, data) => events.push({ type, ...data }),
  };
  return { s, events, calls, rewinds };
}
const run = (s) => WorkflowRun.prototype.runPushBaseStep.call(s, STEP);
const logs = (events) => events.filter((e) => e.type === 'log' && e.step_id === 'push_main').map((e) => [e.level, e.message]);

test('#861 push_base: a fast-forward of the user\'s folder ends pushed, with the count and the target in the summary and an info line', async () => {
  const { s, events, calls } = state({ pushBase: async () => ({ pushed: true, how: 'fast-forward', target: '/Users/r/finance-app', commits: [{ sha: '1' }, { sha: '2' }], issues: [861] }) });
  const out = await run(s);
  assert.deepEqual(calls, [{ repo: '/ws/repos/finance-app', base: 'main' }]);
  assert.equal(out.pushed, true);
  assert.equal(out.summary, 'Fast-forwarded 2 commits of main to /Users/r/finance-app.');
  assert.equal(out.target, '/Users/r/finance-app');
  assert.deepEqual(logs(events).map(([l]) => l), ['info']);
  assert.deepEqual(s.ctx.local_push && [s.ctx.local_push.pushed, s.ctx.local_push.target], [true, '/Users/r/finance-app']);
});

test('#861 push_base: a normal push says Pushed (singular for one commit)', async () => {
  const { s } = state({ pushBase: async () => ({ pushed: true, how: 'push', target: 'https://github.com/o/r.git', commits: [{ sha: '1' }] }) });
  const out = await run(s);
  assert.equal(out.summary, 'Pushed 1 commit of main to https://github.com/o/r.git.');
});

test('#861 push_base: uncommitted changes there end not pushed; the summary has each command once; the chat gets the reason then one warning per command', async () => {
  const commands = ['git -C "/Users/r/finance-app" fetch "/ws/repos/finance-app" main', 'git -C "/Users/r/finance-app" merge --ff-only FETCH_HEAD'];
  const reason = '/Users/r/finance-app has uncommitted changes on main: commit or stash them first. Nothing changed in /Users/r/finance-app.';
  const { s, events } = state({ pushBase: async () => ({ pushed: false, how: 'fast-forward', target: '/Users/r/finance-app', reason, commands, commits: [{ sha: '1' }] }) });
  const out = await run(s);
  assert.equal(out.pushed, false);
  assert.ok(out.summary.startsWith(reason), out.summary);
  for (const c of commands) assert.equal(out.summary.split(c).length - 1, 1, `the summary has "${c}" once`);
  assert.deepEqual(out.commands, commands);
  const lines = logs(events);
  assert.equal(lines.length, 3);
  assert.ok(lines.every(([l]) => l === 'warn'));
  assert.ok(lines[0][1].startsWith(reason), lines[0][1]);
  assert.deepEqual(lines.slice(1).map(([, m]) => m), commands);
  assert.deepEqual([s.ctx.local_push.pushed, s.ctx.local_push.target, s.ctx.local_push.reason], [false, '/Users/r/finance-app', reason]);
});

const MOVED = { pushed: false, rejected: true, moved: true, how: 'push', target: 'https://github.com/o/r.git', reason: 'origin/main moved: the push was rejected.', commits: [{ sha: '1' }] };

test('#370 push_base: origin moved: the local main goes back on origin/main and the output is moved (with onto) for resolve_merge', async () => {
  const { s, events, rewinds } = state({ pushBase: async () => MOVED });
  const out = await run(s);
  assert.deepEqual(rewinds, [{ repo: '/ws/repos/finance-app', base: 'main', branch: 'feat/x' }]);
  assert.equal(out.pushed, false);
  assert.equal(out.rejected, true);
  assert.deepEqual([out.cause, out.moved, out.onto, out.failed], ['moved', true, 'b'.repeat(40), undefined]);
  assert.match(out.summary, /origin\/main moved during the run/);
  assert.match(out.summary, /bbbbbbbb/);
  assert.deepEqual(logs(events).map(([l]) => l), ['warn']);
  assert.equal(s.ctx.local_push.moved_onto, 'b'.repeat(40));
});

test('#370 push_base: once pushed after that rebase, the summary says main had moved, onto which commit, and that it pushed', async () => {
  let push = MOVED;
  const { s, events } = state({ pushBase: async () => push });
  await run(s);
  push = { pushed: true, how: 'push', target: 'https://github.com/o/r.git', commits: [{ sha: '1' }, { sha: '2' }] };
  const out = await run(s);
  assert.equal(out.pushed, true);
  assert.equal(out.rebased_onto, 'b'.repeat(40));
  assert.equal(out.summary, 'main had moved: rebased onto bbbbbbbb and pushed. Pushed 2 commits of main to https://github.com/o/r.git.');
  assert.deepEqual(logs(events).map(([l]) => l), ['warn', 'info']);
  assert.equal(s.ctx.local_push.moved_onto, undefined, 'a later push of the run starts clean');
});

test('#370 push_base: origin moved but the local main cannot go back on it: failed with the reason, never a retry', async () => {
  const { s } = state({ pushBase: async () => MOVED, rewindBase: async () => ({ ok: false, reason: 'The local main has commits that are not on feat/x. The local main was left as it was.' }) });
  const out = await run(s);
  assert.deepEqual([out.pushed, out.cause, out.moved, out.failed], [false, 'moved', false, true]);
  assert.match(out.summary, /has commits that are not on feat\/x/);
});

test('#370 push_base: an error from git (auth, network, a protected branch) never fails the step: not pushed, failed, the reason in the summary', async () => {
  const { s, events, rewinds } = state({ pushBase: async () => { throw new Error('fatal: could not read from remote\nmore'); } });
  const out = await run(s);
  assert.equal(out.pushed, false);
  assert.deepEqual([out.cause, out.failed, out.moved], ['error', true, undefined]);
  assert.match(out.summary, /Could not push main: fatal: could not read from remote/);
  assert.equal(out.summary.includes('more'), false, 'only the first line of the error');
  assert.deepEqual(logs(events).map(([l]) => l), ['warn']);
  assert.equal(rewinds.length, 0, 'the local main is not touched');
});

test('#370 result.md: the Push line says when main had moved and the push needed a rebase', () => {
  const { renderResultSummary } = require('../../domains/evidence/result-summary');
  const summary = 'main had moved: rebased onto bbbbbbbb and pushed. Pushed 2 commits of main to https://github.com/o/r.git.';
  const md = renderResultSummary('/runs/r', { status: 'success', local_merge: { base: 'main', commit: 'c'.repeat(40) }, steps: { push_main: { output: { kind: 'push_base', pushed: true, summary } } } });
  assert.ok(md.includes(`- Push: ${summary}`), md);
  const unmerged = renderResultSummary('/runs/r', { status: 'success', steps: { push_main: { output: { kind: 'push_base', pushed: false, summary: 'Nothing pushed: a simulated run merges nothing locally.' } } } });
  assert.equal(unmerged.includes('- Push:'), false, 'no Push line without a local merge');
});

test('#370 push_base: a pushed run, nothing to push or no remote is neither moved nor failed', async () => {
  for (const r of [{ pushed: true, how: 'push', commits: [{ sha: '1' }] }, { pushed: false, commits: [] }, { pushed: false, noRemote: true, commits: [] }]) {
    const { s } = state({ pushBase: async () => r });
    const out = await run(s);
    assert.deepEqual([out.moved, out.failed], [undefined, undefined], JSON.stringify(r));
  }
});

test('#861 push_base: no local merge (a simulated run, or nothing merged): nothing is pushed and git is not called', async () => {
  const { s, calls } = state({ merged: false, pushBase: async () => ({ pushed: true }) });
  const out = await run(s);
  assert.equal(out.pushed, false);
  assert.equal(typeof out.summary, 'string');
  assert.match(out.summary, /Nothing pushed/);
  assert.equal(calls.length, 0);
});
