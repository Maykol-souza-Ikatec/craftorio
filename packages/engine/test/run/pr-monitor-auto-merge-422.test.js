// #422 the PR monitor merges a green PR/MR itself when the project's auto_merge option is on
// (fragments/pr-pipeline.yaml `pr_monitor`, packages/engine/engine/run/transitions.js pollPrMonitor). Acceptance
// tests, written before the code, on the engine's methods with a fake run (as pr-monitor-809.test.js): the PR is
// read through the fake `probe` and every platform command goes through the fake `machine.prCommand`, the run's
// two machine-adapter seams (the same runner the card's Merge uses, service/areas/runs.js prActions).
//
// The interface these tests assume (the developer implements it as named):
// - The project's option reaches the run as `ctx.auto_merge` (#439: a run setting, not a workflow input; the start
//   path is covered by auto-merge-run-inputs-439.test.js) = { enabled, method, require_review_score? }
//   (project-manifest.js parseManifest's normalised value). Absent / enabled false: the monitor never merges (#809).
// - The probe's answer (fetchPrMonitor's card) may carry `native_auto_merge: true` when the repository has the
//   platform's own auto-merge turned on: the monitor then requests it (`gh pr merge <n> --auto --<method>`)
//   instead of merging directly.
// - pollPrMonitor, with the option on:
//     green card        → one platform command through this.machine.prCommand({ cli, args }) → { exit_code, output }
//                         (the adapter's autoMergeCommand: `gh pr merge 9 --repo github.com/acme/widgets --squash`,
//                         never --admin); a direct merge that exits 0 ends the run (success) at once or on the next
//                         read that says merged; `auto_merge.state` 'merged'.
//     native, exit 0    → keeps waiting, `auto_merge.state` 'requested'.
//     non-zero exit     → keeps waiting (null, no endStatus), `auto_merge: { state: 'refused', reason: <message> }`.
//     CI still running  → no command, `auto_merge.state` 'waiting_checks'.
//     red check while a native auto-merge is requested → the adapter's cancelAutoMergeCommand
//                         (`gh pr merge 9 ... --disable-auto`), `auto_merge.state` 'cancelled', and the run goes to
//                         the CI fix path (a fix round queued, #811 prFix, or a next step other than 'end').
// - `auto_merge` is on each `pr.monitor` event the monitor emits (and on the step's output once it ends).
// Added after the code review (round 2):
//     red check, direct mode (no native auto-merge pending): the run goes to the CI fix path too, never ends.
//     Fork + PR (inputs.mode 'fork', #738) or a card whose merge_options.merge is false (the account cannot merge):
//                         no merge command at all.
//     require_review_score: the score is the run's `ctx.vars.review_score` (written by Craftorio's own review, #421);
//                         none yet or below the bar → no command, waiting_checks with a reason naming the score.
//     a runner that throws is a refusal (refused, its message), the run keeps waiting.
//     approvals missing → no command (never --admin); a GitLab MR merges with `glab mr merge <iid> ... --yes --squash`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const transitions = () => require('../../engine/run/transitions');
const FRAGMENT = path.join(__dirname, '..', '..', '..', '..', 'fragments', 'pr-pipeline.yaml');
const monitorStep = () => ({ ...(yaml.load(fs.readFileSync(FRAGMENT, 'utf8')).steps?.pr_monitor || {}), id: 'pr_monitor' });

const GH = { url: 'https://github.com/acme/widgets/pull/9', number: 9 };
const GREEN = { state: 'ready', detail: 'ready to merge (all 1 checks passed)', ci: { status: 'passed', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] } };
const RUNNING = { state: 'pending', detail: 'CI running', ci: { status: 'running', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: false, blockers: ['CI running'] } };
const FAILING = { state: 'failing', detail: 'CI failed (lint)', ci: { status: 'failed', failed: ['lint'] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: false, blockers: ['CI failed (lint)'] } };
const MERGED = { state: 'merged', detail: 'merged' };
const ON = { enabled: true, method: 'squash' };

// reads: the probe's answers in order (then GREEN; MERGED once a direct merge exited 0);
// commands: prCommand's answers in order ({ exit_code, output }, then exit 0)
// extra: more run inputs (mode 'fork'); vars: the run's variables (review_score); throws: prCommand throws instead
function fakeRun({ pr = GH, reads = [], commands = [], autoMerge = ON, extra = {}, vars = {}, throws = false } = {}) {
  const step = monitorStep();
  const seen = { probes: [], events: [], commands: [], agents: 0, gates: 0, actions: [] };
  const output = { pr_url: pr.url, pr_number: pr.number, conflict: false, ci_status: 'success' };
  const inputs = { mode: 'remote', base_branch: 'main', ...extra };
  const run = {
    ...transitions().methods,
    runId: 'run-422',
    wf: { steps: [step] },
    ctx: { inputs, auto_merge: autoMerge || null, steps: { ci: { output }, pr_open: { output } }, vars: { ...vars }, worktree_dir: '' },
    inputs: {},
    probeStats: {},
    abort: new AbortController(),
    machine: {
      transitionFault: () => {},
      prCommand: async ({ cli, args }) => {
        seen.commands.push([cli, ...(args || [])]);
        if (throws) throw new Error('spawn gh ENOENT');
        const r = commands.length ? commands.shift() : { exit_code: 0, output: '' };
        // the platform: a direct merge that exits 0 merged the PR, the next reads say so
        if (r.exit_code === 0 && args?.[1] === 'merge' && !args.includes('--auto') && !args.includes('--disable-auto')) seen.merged = true;
        return r;
      },
    },
    emitEvent: (type, data) => seen.events.push({ type, ...data }),
    probe: async (args) => {
      seen.probes.push(args.target);
      if (seen.merged) return MERGED;
      return reads.length ? reads.shift() : GREEN;
    },
    sendToAgent: async () => { seen.agents++; return { text: '' }; },
    requestApproval: async () => { seen.gates++; return { answer: 'stop' }; },
    setStatus: () => {},
    runAction: async (cmd) => { seen.actions.push(cmd); },
    loopWait: async (s) => s.id,
    notePreexistingFailures: () => {},
    recordEvidence: () => {},
    saveScenarios: () => {},
    logDecisions: () => {},
  };
  return { run, step, seen };
}
const monitorEvents = (seen) => seen.events.filter((e) => e.type === 'pr.monitor');
const lastAutoMerge = (seen, st) => st?.output?.auto_merge || monitorEvents(seen).filter((e) => e.auto_merge).at(-1)?.auto_merge || {};
const mergeCommands = (seen) => seen.commands.filter((c) => c[1] === 'pr' && c[2] === 'merge');
// polls until the step gives a next step, at most `times` reads
async function pollUntilNext(run, step, st, times) {
  let next = null;
  for (let i = 0; i < times && !next; i++) next = await run.pollPrMonitor(step, st);
  return next;
}

test('#422 auto_merge on: a green PR is merged by the monitor with the project\'s method, never --admin', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN] });
  await pollUntilNext(run, step, {}, 2);
  const m = mergeCommands(seen)[0] || [];
  assert.deepEqual([mergeCommands(seen).length, m[0], m[3], m.includes('--squash'), m.includes('--auto'), m.includes('--admin')], [1, 'gh', '9', true, false, false]);
});

test('#422 auto_merge on: the run ends as success once the monitor\'s merge landed, without an agent or gate', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN] });
  const next = await pollUntilNext(run, step, {}, 2);
  assert.deepEqual([next, run.endStatus?.status ?? 'success', seen.agents, seen.gates, run.prMonitor ?? null], ['end', 'success', 0, 0, null]);
});

test('#422 auto_merge on: the run says it merged the PR itself (auto_merge.state merged)', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN] });
  const st = {};
  await pollUntilNext(run, step, st, 2);
  assert.equal(lastAutoMerge(seen, st).state, 'merged');
});

test('#422 auto_merge on with method rebase: the monitor merges with --rebase', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: { enabled: true, method: 'rebase' } });
  await pollUntilNext(run, step, {}, 2);
  const m = mergeCommands(seen)[0] || [];
  assert.deepEqual([m.includes('--rebase'), m.includes('--squash')], [true, false]);
});

test('#422 auto_merge absent: a green PR is never merged by the monitor, the run keeps waiting (#809)', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: null });
  const next = await run.pollPrMonitor(step, {});
  assert.deepEqual([next, mergeCommands(seen).length, run.endStatus ?? null], [null, 0, null]);
});

test('#422 auto_merge disabled: a green PR is never merged by the monitor', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: { enabled: false, method: 'squash' } });
  const next = await run.pollPrMonitor(step, {});
  assert.deepEqual([next, mergeCommands(seen).length], [null, 0]);
});

test('#422 auto_merge on: CI still running → no merge command, the run waits for the checks (waiting_checks)', async () => {
  const { run, step, seen } = fakeRun({ reads: [RUNNING] });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  assert.deepEqual([next, mergeCommands(seen).length, lastAutoMerge(seen, st).state], [null, 0, 'waiting_checks']);
});

test('#422 auto_merge on: the platform refusing the merge keeps the run waiting and says why (refused, reason)', async () => {
  const msg = 'Pull request is not mergeable: review required';
  const { run, step, seen } = fakeRun({ reads: [GREEN], commands: [{ exit_code: 1, output: msg }] });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  const a = lastAutoMerge(seen, st);
  assert.deepEqual([next, run.endStatus ?? null, run.prMonitor, a.state, String(a.reason || '').includes(msg)], [null, null, 'pr_monitor', 'refused', true]);
});

test('#422 auto_merge on, the repository has native auto-merge: the monitor requests it (--auto) and keeps waiting (requested)', async () => {
  const { run, step, seen } = fakeRun({ reads: [{ ...GREEN, native_auto_merge: true }] });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  const m = mergeCommands(seen)[0] || [];
  assert.deepEqual([next, m.includes('--auto'), m.includes('--squash'), m.includes('--admin'), lastAutoMerge(seen, st).state], [null, true, true, false, 'requested']);
});

test('#422 auto_merge on: a red check while a native auto-merge is pending cancels it (gh pr merge --disable-auto)', async () => {
  const { run, step, seen } = fakeRun({ reads: [{ ...GREEN, native_auto_merge: true }, { ...FAILING, native_auto_merge: true }] });
  const st = {};
  await run.pollPrMonitor(step, st);
  await run.pollPrMonitor(step, st);
  const cancel = seen.commands.find((c) => c.includes('--disable-auto')) || [];
  assert.deepEqual([cancel[0], cancel[1], cancel[2], cancel[3], lastAutoMerge(seen, st).state], ['gh', 'pr', 'merge', '9', 'cancelled']);
});

test('#422 auto_merge on: after cancelling on a red check the run goes back to the CI fix path, never ends', async () => {
  const { run, step } = fakeRun({ reads: [{ ...GREEN, native_auto_merge: true }, { ...FAILING, native_auto_merge: true }] });
  const st = {};
  await run.pollPrMonitor(step, st);
  const next = await run.pollPrMonitor(step, st);
  const toFix = run.prFix?.phase === 'requested' || (typeof next === 'string' && next !== 'end');
  assert.deepEqual([toFix, run.endStatus ?? null], [true, null]);
});

// ---- added after the code review (round 2) ------------------------------------------------------------------------
test('#422 auto_merge on, direct mode: a check that turns red while waiting goes to the CI fix path, no merge, never ends', async () => {
  const { run, step, seen } = fakeRun({ reads: [RUNNING, FAILING] });
  const st = {};
  await run.pollPrMonitor(step, st);
  const next = await run.pollPrMonitor(step, st);
  const toFix = run.prFix?.phase === 'requested' || (typeof next === 'string' && next !== 'end');
  assert.deepEqual([toFix, mergeCommands(seen).length, run.endStatus ?? null], [true, 0, null]);
});

test('#422 auto_merge on, Fork + PR: a green upstream PR is never merged by the run (#738)', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN, GREEN], extra: { mode: 'fork' } });
  const next = await pollUntilNext(run, step, {}, 2);
  assert.deepEqual([next, mergeCommands(seen).length, run.endStatus ?? null], [null, 0, null]);
});

test('#422 auto_merge on: a green PR the account may not merge (merge_options.merge false) runs no merge command', async () => {
  const noRights = { ...GREEN, merge_options: { merge: false, bypass: false, close: false, blockers: [], ignores: [] } };
  const { run, step, seen } = fakeRun({ reads: [noRights, noRights] });
  const next = await pollUntilNext(run, step, {}, 2);
  assert.deepEqual([next, mergeCommands(seen).length, run.endStatus ?? null], [null, 0, null]);
});

test('#422 auto_merge on with require_review_score: no review score yet → no merge, waiting_checks naming the score', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: { ...ON, require_review_score: 80 } });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  const a = lastAutoMerge(seen, st);
  assert.deepEqual([next, mergeCommands(seen).length, a.state, /score/i.test(String(a.reason || ''))], [null, 0, 'waiting_checks', true]);
});

test('#422 auto_merge on with require_review_score: a review score below the bar → no merge', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: { ...ON, require_review_score: 80 }, vars: { review_score: 70 } });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  assert.deepEqual([next, mergeCommands(seen).length, lastAutoMerge(seen, st).state], [null, 0, 'waiting_checks']);
});

test('#422 auto_merge on with require_review_score: a review score at or above the bar → merged, the run ends', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], autoMerge: { ...ON, require_review_score: 80 }, vars: { review_score: 85 } });
  const next = await pollUntilNext(run, step, {}, 2);
  assert.deepEqual([mergeCommands(seen).length, next], [1, 'end']);
});

test('#422 auto_merge on: approvals missing → no merge command and never --admin, the run keeps waiting', async () => {
  const needsReview = { ...GREEN, state: 'open', detail: 'review required', review: { status: 'required', by: [] }, result: { ready: false, blockers: ['approvals missing'] } };
  const { run, step, seen } = fakeRun({ reads: [needsReview, needsReview] });
  const next = await pollUntilNext(run, step, {}, 2);
  assert.deepEqual([next, mergeCommands(seen).length, seen.commands.some((c) => c.includes('--admin'))], [null, 0, false]);
});

test('#422 auto_merge on: a merge command that throws is a refusal with its message, the run keeps waiting', async () => {
  const { run, step, seen } = fakeRun({ reads: [GREEN], throws: true });
  const st = {};
  const next = await run.pollPrMonitor(step, st);
  const a = lastAutoMerge(seen, st);
  assert.deepEqual([next, run.endStatus ?? null, a.state, String(a.reason || '').includes('ENOENT')], [null, null, 'refused', true]);
});

// ---- added after the code review (round 3): the automatic fix rounds ----------------------------------------------
const MAX_FIX_ROUNDS = require('@craftorio/shared/pr-card').FIX_ROUNDS;
const fixRequests = (seen) => seen.events.filter((e) => e.type === 'pr.fix' && e.status === 'requested');

test('#422 auto_merge on: a red head gets one automatic fix round; the same head red again gets no second one', async () => {
  const red = { ...FAILING, head: 'aaa111' };
  const { run, step, seen } = fakeRun({ reads: [red, red, red] });
  const st = {};
  for (let i = 0; i < 4; i++) await run.pollPrMonitor(step, st); // queue, send to the developer, read: no new commit, read
  assert.deepEqual([fixRequests(seen).length, fixRequests(seen)[0]?.by, mergeCommands(seen).length, run.endStatus ?? null], [1, 'auto-merge', 0, null]);
});

test('#422 auto_merge on: a new red head after a fix round gets its own automatic round', async () => {
  const { run, step, seen } = fakeRun({ reads: [{ ...FAILING, head: 'aaa111' }, { ...FAILING, head: 'bbb222' }] });
  const st = {};
  for (let i = 0; i < 3; i++) await run.pollPrMonitor(step, st); // queue (aaa), send, read bbb: fixed → queue (bbb)
  assert.deepEqual(fixRequests(seen).map((e) => e.round), [1, 2]);
});

test('#422 auto_merge on: past MAX_FIX_ROUNDS a red head gets no fix round and no gate, only a log, the run keeps waiting', async () => {
  const heads = Array.from({ length: MAX_FIX_ROUNDS + 1 }, (_, i) => ({ ...FAILING, head: `head${i}` }));
  const { run, step, seen } = fakeRun({ reads: heads });
  const st = {};
  let next = null;
  for (let i = 0; i < MAX_FIX_ROUNDS * 2 + 1; i++) next = await run.pollPrMonitor(step, st);
  const logged = seen.events.some((e) => e.type === 'log' && /no fix round sent/.test(String(e.message || '')));
  assert.deepEqual([fixRequests(seen).length, seen.gates, logged, next, run.endStatus ?? null, run.prMonitor], [MAX_FIX_ROUNDS, 0, true, null, null, 'pr_monitor']);
});

test('#422 auto_merge on: a green GitLab MR is merged with glab mr merge <iid> --yes --squash and the run ends', async () => {
  const GL = { url: 'https://gitlab.com/acme/widgets/-/merge_requests/7', number: 7 };
  const { run, step, seen } = fakeRun({ pr: GL, reads: [GREEN] });
  const next = await pollUntilNext(run, step, {}, 2);
  const m = seen.commands.find((c) => c[0] === 'glab' && c[1] === 'mr' && c[2] === 'merge') || [];
  assert.deepEqual([m[3], m.includes('--yes'), m.includes('--squash'), m.includes('--auto-merge'), m.includes('--admin'), next], ['7', true, true, false, false, 'end']);
});
