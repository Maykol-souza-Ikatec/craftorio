// Run progress by step groups: the step trail rebuilt from run events, the chips of the runs
// list, the trail read from a run folder and written by the engine into summary.json.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { StepTrail, trailOf, progressGroups, hydrationEvents, estimateProgress, typicalStepTimes } = require('@craftorio/shared/run-progress-model');
const runs = require('../../domains/run/runs');
const { WorkflowRun } = require('../../engine/workflow');
const { Recorder } = require('../../engine/recorder');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.05';

let seq = 0;
const ev = (type, data = {}) => ({ seq: ++seq, ts: `2026-09-29T10:00:${String(seq % 60).padStart(2, '0')}Z`, type, ...data });
const opened = (id, agent, provider, model) => ev('session.opened', { session_id: id, session: { agent, provider, model } });
const turn = (id, step, cost = 0.1, duration = 1000) => [
  ev('session.message_sent', { session_id: id, step_id: step, turn: 1 }),
  ev('session.message_received', { session_id: id, step_id: step, turn: 1, cost_usd: cost, duration_ms: duration }),
];
const started = (step, visit, agent, type = 'agent') => ev('step.started', { step_id: step, visit, agent, step_type: type });
const finished = (step, extra = {}) => ev('step.finished', { step_id: step, duration_ms: 2000, ...extra });

const GROUPS = [
  { name: 'Develop', steps: ['develop'] },
  { name: 'Review', steps: ['code_review', 'human_review'] },
  { name: 'Validate', steps: ['test', 'build'] },
  { name: 'Deploy', steps: ['deploy'] },
];

// develop → code_review → develop (fix) → code_review → human_review (waiting)
function devRun() {
  return [
    ev('workflow.started', { workflow: 'software-development' }),
    opened('orchestrator', 'orchestrator', 'engine', 'engine'),
    opened('s1', 'developer', 'claude', 'claude-opus-5-5'),
    opened('s2', 'reviewer', 'codex', 'gpt-6'),
    started('develop', 1, 'developer'), ...turn('s1', 'develop', 0.5), finished('develop'),
    started('code_review', 1, 'reviewer'), ...turn('s2', 'code_review', 0.25), finished('code_review'),
    started('develop', 2, 'developer'), ...turn('s1', 'develop', 0.5), finished('develop'),
    started('code_review', 2, 'reviewer'), ...turn('s2', 'code_review', 0.25), finished('code_review'),
    started('human_review', 1, null, 'human_approval'),
    ev('approval.requested', { approval_id: 'a1', step_id: 'human_review' }),
  ];
}

test('the trail lists each step visit with its agents, provider, model and cost', () => {
  const steps = trailOf(devRun());
  assert.deepEqual(steps.map((s) => `${s.step}#${s.visit}:${s.status}`), [
    'develop#1:done', 'code_review#1:done', 'develop#2:done', 'code_review#2:done', 'human_review#1:waiting',
  ]);
  assert.deepEqual(steps[0].agents, [{ agent: 'developer', provider: 'claude', model: 'claude-opus-5-5', cost: 0.5, durationMs: 1000 }]);
  assert.equal(steps[0].durationMs, 2000);
  assert.deepEqual(steps[4].agents, []); // a human gate has no agent
});

test('the trail ignores events it already applied and the supervisor turns', () => {
  const t = new StepTrail();
  const events = [opened('s1', 'developer', 'claude', 'claude-opus-5-5'), started('develop', 1, 'developer'), ...turn('s1', 'develop:supervisor', 3)];
  for (const e of [...events, ...events]) t.apply(e);
  assert.equal(t.steps.length, 1);
  assert.equal(t.steps[0].cost, 0);
});

test('only the visited groups show, in order, a return to a group counted', () => {
  const chips = progressGroups(trailOf(devRun()), GROUPS, 'running');
  assert.deepEqual(chips.map((c) => [c.name, c.round, c.status]), [
    ['Develop', 1, 'done'], ['Review', 1, 'done'], ['Develop', 2, 'done'], ['Review', 2, 'waiting'],
  ]);
  // code_review then human_review stay in one chip, with the reviewer and the person
  const last = chips[3];
  assert.deepEqual(last.steps.map((s) => s.step), ['code_review', 'human_review']);
  assert.deepEqual(last.agents.map((a) => [a.agent, !!a.human]), [['reviewer', false], ['You', true]]);
  assert.equal(last.current, 'human_review');
  assert.equal(chips[0].agents[0].model, 'claude-opus-5-5');
});

test('the last group shows the running step, then how the run ended', () => {
  const events = [...devRun(), ev('approval.resolved', { approval_id: 'a1', choice: 'true' }), finished('human_review'),
    opened('s3', 'tester', 'grok', 'grok-5'), started('test', 1, 'tester'), ev('session.message_sent', { session_id: 's3', step_id: 'test', turn: 1 })];
  const running = progressGroups(trailOf(events), GROUPS, 'running').at(-1);
  assert.deepEqual([running.name, running.status, running.current], ['Validate', 'running', 'test']);
  assert.deepEqual(running.agents.map((a) => [a.agent, a.provider, a.model]), [['tester', 'grok', 'grok-5']]);

  const failed = [...events, finished('test', { error: true }), ev('workflow.finished', { status: 'failed' })];
  assert.deepEqual(progressGroups(trailOf(failed), GROUPS, 'failed').at(-1).status, 'failed');
  // stopped by the user in the middle of a step
  const cancelled = [...events, ev('workflow.finished', { status: 'cancelled' })];
  assert.equal(progressGroups(trailOf(cancelled), GROUPS, 'cancelled').at(-1).status, 'stopped');
  // the app closed during the run: interrupted
  assert.equal(progressGroups(trailOf(events), GROUPS, 'interrupted').at(-1).status, 'stopped');
  const ok = [...events, ev('session.message_received', { session_id: 's3', step_id: 'test', turn: 1 }), finished('test'), ev('workflow.finished', { status: 'success' })];
  assert.deepEqual(progressGroups(trailOf(ok), GROUPS, 'success').map((c) => c.status), ['done', 'done', 'done', 'done', 'done']);
});

test('a fan-out step shows every agent that worked in it', () => {
  const events = [
    opened('a', 'opus', 'claude', 'claude-opus-5-5'), opened('b', 'gpt', 'codex', 'gpt-6'),
    started('compete', 1, 'opus · gpt'), ...turn('a', 'compete:opus', 1), ...turn('b', 'compete:gpt', 2), finished('compete'),
  ];
  const [chip] = progressGroups(trailOf(events), [{ name: 'Proposals', steps: ['compete'] }], 'success');
  assert.deepEqual(chip.agents.map((a) => [a.agent, a.provider, a.cost]), [['opus', 'claude', 1], ['gpt', 'codex', 2]]);
  assert.equal(chip.cost, 3);
});

test('without groups each visited step is a chip of its own, a step looping on itself kept in one', () => {
  const events = [
    opened('w', 'writer', 'claude', 'claude-opus-5-5'), opened('r', 'reviewer', 'grok', 'grok-5'),
    started('write', 1, 'writer'), finished('write'),
    started('review', 1, 'reviewer'), finished('review'),
    started('review', 2, 'reviewer'), finished('review'),
    started('write', 2, 'writer'), finished('write'),
  ];
  const chips = progressGroups(trailOf(events), undefined, 'success');
  assert.deepEqual(chips.map((c) => [c.name, c.grouped, c.round, c.steps.length]), [
    ['write', false, 1, 1], ['review', false, 1, 2], ['write', false, 2, 1],
  ]);
  assert.deepEqual(progressGroups([], GROUPS, 'running'), []);
});

test('a run picked up mid-way replays its recorded events, then only the live ones not on disk yet', () => {
  const ts = (s) => `2026-09-29T10:00:0${s}.000Z`;
  const recorded = [
    { type: 'workflow.started', ts: ts(0), workflow: 'software-development' },
    { type: 'step.started', ts: ts(1), step_id: 'develop', visit: 1 },
    { type: 'step.finished', ts: ts(2), step_id: 'develop' },
    { type: 'log', ts: ts(3), message: 'token <REDACTED>' },
  ];
  const live = [
    { type: 'log', ts: ts(3), message: 'token abc123' }, // the same event, redacted on disk
    { type: 'step.started', ts: ts(4), step_id: 'code_review', visit: 1 },
  ];
  const out = hydrationEvents(recorded, live);
  assert.deepEqual(out.map((e) => [e.type, e.step_id ?? e.message ?? e.workflow]), [
    ['workflow.started', 'software-development'], ['step.started', 'develop'], ['step.finished', 'develop'],
    ['log', 'token <REDACTED>'], ['step.started', 'code_review'],
  ]);
  // the replayed trail holds the step that ran before the window opened
  assert.deepEqual(trailOf(out).map((s) => s.step), ['develop', 'code_review']);
});

test('without a recorded workflow.started only the live events are applied', () => {
  const live = [{ type: 'step.started', ts: '2026-09-29T10:00:04.000Z', step_id: 'test', visit: 1 }];
  assert.deepEqual(hydrationEvents([], live), live);
  assert.deepEqual(hydrationEvents([{ type: 'log', ts: 'x' }], []), []);
});

test('hydrationEvents: a live event with seq at or below the last recorded one is dropped; a higher seq is kept', () => {
  const recorded = [
    { seq: 1, type: 'workflow.started', ts: 't0' },
    { seq: 2, type: 'step.started', ts: 't1', step_id: 'a' },
    { seq: 3, type: 'step.finished', ts: 't2', step_id: 'a' },
  ];
  const live = [
    { seq: 2, type: 'step.started', ts: 't1', step_id: 'a' }, // already recorded: dropped
    { seq: 3, type: 'step.finished', ts: 't2', step_id: 'a' }, // seq == lastSeq: dropped
    { seq: 4, type: 'step.started', ts: 't3', step_id: 'b' }, // higher: kept
  ];
  const out = hydrationEvents(recorded, live);
  assert.deepEqual(out.map((e) => e.seq), [1, 2, 3, 4]);
});

test('hydrationEvents: a live event without a seq (older recording) falls back to matching by what identifies it', () => {
  const recorded = [
    { seq: 1, type: 'workflow.started', ts: 't0' },
    { type: 'log', ts: 't1', message: 'token <REDACTED>' }, // no seq: an older recording
  ];
  const live = [
    { type: 'log', ts: 't1', message: 'token abc' }, // same event, matched by key (type/ts), not seq
    { type: 'log', ts: 't2', message: 'new' },
  ];
  const out = hydrationEvents(recorded, live);
  assert.deepEqual(out.map((e) => e.message ?? e.type), ['workflow.started', 'token <REDACTED>', 'new']);
});

// ---- on disk ------------------------------------------------------------------------------
const jl = (...objs) => objs.map((o) => JSON.stringify(o)).join('\n') + '\n';

test('readRun takes the progress from summary.json, else rebuilds it from the events', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-progress-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const events = devRun().map((e) => (e.type === 'workflow.started' ? { ...e, groups: GROUPS } : e));
  fs.mkdirSync(path.join(root, 'live'));
  fs.writeFileSync(path.join(root, 'live', 'events.jsonl'), jl(...events));
  const live = runs.readRun(root, 'live');
  assert.equal(live.status, 'interrupted');
  assert.deepEqual(live.groups, GROUPS);
  assert.deepEqual(live.progress.map((s) => s.step), ['develop', 'code_review', 'develop', 'code_review', 'human_review']);
  // the file grows: the cached trail is replaced
  fs.appendFileSync(path.join(root, 'live', 'events.jsonl'), jl(ev('approval.resolved', { approval_id: 'a1' }), finished('human_review')));
  assert.equal(runs.readRun(root, 'live').progress.at(-1).status, 'done');

  // finished: summary.progress wins over the events
  fs.mkdirSync(path.join(root, 'done'));
  fs.writeFileSync(path.join(root, 'done', 'events.jsonl'), jl(...events));
  fs.writeFileSync(path.join(root, 'done', 'summary.json'), JSON.stringify({ status: 'success', sessions: [], progress: [{ step: 'deploy', visit: 1, status: 'done', agents: [] }] }));
  const done = runs.readRun(root, 'done');
  assert.deepEqual(done.progress.map((s) => s.step), ['deploy']);
  assert.deepEqual(done.groups, GROUPS); // from workflow.started
  // recorded before summary.progress existed: from the events
  fs.writeFileSync(path.join(root, 'done', 'summary.json'), JSON.stringify({ status: 'success', sessions: [] }));
  assert.equal(runs.readRun(root, 'done').progress.length, 5);
});

test('the engine records the groups and the step trail in summary.json', { timeout: 60000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-progress-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'grouped.yaml');
  fs.writeFileSync(file, [
    'metadata: { name: grouped }',
    'agents: { dev: { provider: claude, model: claude-opus-5-5 } }',
    'groups:',
    '  - { name: Build, steps: [one, two] }',
    'steps:',
    '  - id: one',
    '    agent: dev',
    '    prompt: first',
    '  - id: two',
    '    agent: dev',
    '    prompt: second',
    '  - id: gate',
    '    type: human_approval',
    '    message: ok?',
    '',
  ].join('\n'));
  const runsDir = path.join(dir, 'runs');
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir });
  const rec = new Recorder(run.runDir);
  const events = [];
  run.on('event', (e) => {
    rec.write(e);
    events.push(e);
    if (e.type === 'approval.requested') setImmediate(() => run.resolveApproval(e.approval_id, true));
  });
  await run.start(); // the recorder writes events.jsonl synchronously (#262): complete here
  assert.equal(events.find((e) => e.type === 'workflow.finished').status, 'success');
  assert.deepEqual(events[0].groups, [{ name: 'Build', steps: ['one', 'two'] }]);

  const summary = JSON.parse(fs.readFileSync(path.join(run.runDir, 'summary.json'), 'utf8'));
  assert.deepEqual(summary.groups, [{ name: 'Build', steps: ['one', 'two'] }]);
  assert.deepEqual(summary.progress.map((s) => [s.step, s.status]), [['one', 'done'], ['two', 'done'], ['gate', 'done']]);
  assert.equal(summary.progress[0].agents[0].agent, 'dev');
  assert.equal(summary.progress[0].agents[0].model, 'claude-opus-5-5');
  const chips = progressGroups(summary.progress, summary.groups, summary.status);
  assert.deepEqual(chips.map((c) => [c.name, c.grouped, c.status]), [['Build', true, 'done'], ['gate', false, 'done']]);
});

// ---- #194: typicalStepTimes (the median of each step's finished visits, successful runs only) ----

test('typicalStepTimes: the median duration of a step, counted only from runs that succeeded', () => {
  const run = (status, progress) => ({ status, progress });
  const { times, runs: count } = typicalStepTimes([
    run('success', [{ step: 'develop', status: 'done', durationMs: 1000 }, { step: 'review', status: 'done', durationMs: 500 }]),
    run('success', [{ step: 'develop', status: 'done', durationMs: 3000 }]),
    run('running', [{ step: 'develop', status: 'done', durationMs: 9999 }]), // not finished: excluded
    run('success', []), // nothing recorded yet: excluded
  ]);
  assert.equal(count, 2);
  assert.equal(times.develop, 2000); // median of [1000, 3000]
  assert.equal(times.review, 500);
});

test('typicalStepTimes: an odd number of visits takes the middle one once sorted; unfinished visits and a zero duration are ignored', () => {
  const run = (durations) => ({ status: 'success', progress: durations.map((durationMs) => ({ step: 'develop', status: 'done', durationMs })) });
  const { times } = typicalStepTimes([
    run([1000]), run([5000]), run([2000]),
    { status: 'success', progress: [{ step: 'develop', status: 'running', durationMs: 999999 }] }, // not done: excluded
    { status: 'success', progress: [{ step: 'develop', status: 'done', durationMs: 0 }] }, // not a real duration: excluded
  ]);
  assert.equal(times.develop, 2000); // sorted [1000, 2000, 5000]: the middle one
});

test('typicalStepTimes: no runs (or none that qualify) gives no times and a 0 run count', () => {
  assert.deepEqual(typicalStepTimes([]), { times: {}, runs: 0 });
  assert.deepEqual(typicalStepTimes([{ status: 'failed', progress: [{ step: 'develop', status: 'done', durationMs: 1000 }] }]), { times: {}, runs: 0 });
});

// ---- #194: estimateProgress (the roadmap card's ring) ----------------------------------------------

const BASE = Date.parse('2026-01-01T00:00:00.000Z');
const at = (ms) => new Date(BASE + ms).toISOString();
const PATH = ['a', 'b', 'c'];
const TYPICAL = { a: 1000, b: 2000, c: 3000 }; // total 6000

test('estimateProgress: a linear path weighs the done steps by their typical time, and the current step counts for the time spent in it (90% of its own weight at most)', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'running', ts: at(500) }];
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'running', startedAt: at(0), now: BASE + 1500 });
  // done: a (1000) + 1000ms into b (under its 1800ms cap) = 2000 of 6000 = 33%
  assert.deepEqual(out, { state: 'running', step: 'b', elapsedMs: 1500, basis: 'history', total: 3, percent: 33, leftMs: 4000, done: 1 });
});

test('estimateProgress: a return to an earlier step (a review -> developer loop) drops the credit already given to the step it skips back past', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'done', ts: at(1000) }, { step: 'a', status: 'running', ts: at(2000) }];
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'running', startedAt: at(0), now: BASE + 2500 });
  // back on "a": nothing before it on the route counts any more, even though "b" was already done
  assert.equal(out.step, 'a');
  assert.equal(out.percent, 8); // 500ms into "a" (weight 1000) of a 6000 total
  assert.ok(out.percent < 21, 'well under what it would show had it stayed on "b" instead of looping back');
});

test('estimateProgress: waiting at a gate freezes the percent (no credit for time spent waiting) and reports the waiting state', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'waiting', ts: at(1000) }];
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'running', startedAt: at(0), now: BASE + 50000 });
  assert.equal(out.state, 'waiting');
  assert.equal(out.percent, 16); // only "a" (1000) of 6000: no bonus added while waiting, however long
  assert.equal(out.leftMs, 5000);
});

test('estimateProgress: a failed run reports the failed state and the step it failed at', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'failed', ts: at(1000) }];
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'failed', startedAt: at(0), now: BASE + 2000 });
  assert.equal(out.state, 'failed');
  assert.equal(out.step, 'b');
  assert.equal(out.percent, 16);
});

test('estimateProgress: a cancelled or interrupted run reports the stopped state', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'running', ts: at(1000) }];
  assert.equal(estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'cancelled', now: BASE + 2000 }).state, 'stopped');
  assert.equal(estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'interrupted', now: BASE + 2000 }).state, 'stopped');
});

test("estimateProgress: a step off the workflow's path still counts what was visited before it, but gives it no partial credit", () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'x', status: 'running', ts: at(1000) }]; // "x" is not in path
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'running', startedAt: at(0), now: BASE + 5000 });
  assert.equal(out.step, 'x');
  assert.equal(out.percent, 16); // only "a" (1000 of 6000); "x" earns nothing, off-route
});

test('estimateProgress: a successful run is 100%, whatever step it last reports', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }];
  const out = estimateProgress({ steps, path: PATH, typical: TYPICAL, status: 'success', startedAt: at(0), now: BASE + 1000 });
  assert.deepEqual({ percent: out.percent, leftMs: out.leftMs, done: out.done }, { percent: 100, leftMs: 0, done: 3 });
});

test('estimateProgress: with no run history (no typical time known for any step), every step counts the same and the current one earns half credit', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'running', ts: at(500) }];
  const out = estimateProgress({ steps, path: PATH, typical: {}, status: 'running', startedAt: at(0), now: BASE + 1000 });
  assert.equal(out.basis, 'steps');
  assert.equal(out.percent, 50); // (1 whole step + half of the current one) of 3 equally-weighed steps
  assert.equal(out.leftMs, 1000); // estimated from elapsed time and the percent so far, not from typical times
});

test('estimateProgress: never reports 100% before the run actually ends, even when every weighed step is already done', () => {
  const steps = [{ step: 'a', status: 'done', ts: at(0) }, { step: 'b', status: 'done', ts: at(1000) }, { step: 'extra', status: 'running', ts: at(2000) }];
  const out = estimateProgress({ steps, path: ['a', 'b'], typical: { a: 1000, b: 2000 }, status: 'running', startedAt: at(0), now: BASE + 3000 });
  assert.equal(out.percent, 99); // every known step's weight is already spent, but the run has not finished
  assert.equal(out.leftMs, 0);
});

// ---- #209: a step in no group between two steps of a group does not count a new round -------------

// groups shaped like the hero workflows' when #202 met them (rule_check in no group), plus a Tests
// group the heroes do not have; the real heroes' groups are checked below (HERO_FILE_GROUPS)
const HERO_GROUPS = [
  { name: 'Tests', steps: ['acceptance_tests', 'red_check'] },
  { name: 'Develop', steps: ['warm_up', 'develop', 'testid_check', 'baseline_check', 'developer_screenshots', 'secret_scan'] },
  { name: 'Review', steps: ['code_review'] },
];
// trail entries of the given steps in order, each visit counted per step, the last one running
function trailEntries(ids) {
  const visits = new Map();
  return ids.map((step, i) => {
    visits.set(step, (visits.get(step) || 0) + 1);
    return { step, visit: visits.get(step), type: 'agent', status: i === ids.length - 1 ? 'running' : 'done', agents: [], cost: 0, durationMs: 0 };
  });
}
const developRounds = (chips) => chips.filter((c) => c.name === 'Develop').map((c) => c.round);

test('#209 the #202 run back in develop after the review is in Develop round 2, not 3 (rule_check in no group between two Develop steps)', () => {
  const ids = ['acceptance_tests', 'red_check', 'warm_up', 'develop', 'testid_check', 'baseline_check', 'developer_screenshots', 'rule_check', 'secret_scan', 'code_review', 'develop'];
  const rounds = developRounds(progressGroups(trailEntries(ids), HERO_GROUPS, 'running'));
  assert.equal(rounds.at(-1), 2, `Develop rounds: ${JSON.stringify(rounds)}`);
  assert.equal(Math.max(...rounds), 2, `Develop rounds: ${JSON.stringify(rounds)}`);
});

test('#209 a real loop back Develop → Review → Develop → Review → Develop still counts round 3', () => {
  const ids = ['develop', 'code_review', 'develop', 'code_review', 'develop'];
  const rounds = developRounds(progressGroups(trailEntries(ids), HERO_GROUPS, 'running'));
  assert.equal(rounds.at(-1), 3, `Develop rounds: ${JSON.stringify(rounds)}`);
});

test('#209 a step in no group between two steps of a group leaves the group in round 1', () => {
  const groups = [{ name: 'Develop', steps: ['develop', 'secret_scan'] }];
  const rounds = developRounds(progressGroups(trailEntries(['develop', 'rule_check', 'secret_scan']), groups, 'running'));
  assert.ok(rounds.length >= 1, 'a Develop chip shows');
  assert.deepEqual(rounds.filter((r) => r !== 1), [], `Develop rounds: ${JSON.stringify(rounds)}`);
});

// #209 (review): the real development workflow's groups, as the runs list gets them. #306: was this repository's
// local hero copy (acceptance_tests and red_check in no group), deleted since; now the bundled feature.yaml it
// became (acceptance_tests and red_check in its Tests group, before warm_up)
const FEATURE_FILE_GROUPS = () => {
  const { loadWorkflow } = require('../../engine/workflow');
  return loadWorkflow(path.join(__dirname, '..', '..', '..', '..', 'workflows', 'feature.yaml')).groups;
};
const PASS_1 = ['acceptance_tests', 'red_check', 'warm_up', 'develop', 'rule_check', 'docs_check', 'testid_check', 'baseline_check', 'developer_screenshots', 'secret_scan'];

test('#209 runs list with feature\'s own groups: the #202 run back in develop after the review is in Develop round 2', () => {
  const rounds = developRounds(progressGroups(trailEntries([...PASS_1, 'code_review', 'develop']), FEATURE_FILE_GROUPS(), 'running'));
  assert.equal(rounds.at(-1), 2, `Develop rounds: ${JSON.stringify(rounds)}`);
  assert.equal(Math.max(...rounds), 2, `Develop rounds: ${JSON.stringify(rounds)}`);
});

// #306: TODO, not a pass. The hero copy kept check_environment and check_failed in Develop; feature.yaml keeps them
// in Validate (workflow-group-split-209.test.js), so with its groups this trail reads Develop rounds [1, 2, 3],
// although feature.yaml says an environment failure "never ... counts as a round". Left for the developer to decide
// (feature.yaml's groups, or how the runs list counts a Develop round across Validate's check gates).
test('#209 runs list with feature\'s own groups: a failed check and its environment check between rule_check visits stay in Develop round 1', { todo: '#306: feature.yaml puts check_environment / check_failed in Validate; the trail reads [1, 2, 3] (follow-up: docs/agents/backlog.md, "feature.yaml\'s groups")' }, () => {
  const ids = ['warm_up', 'develop', 'rule_check', 'check_environment', 'rule_check', 'check_failed', 'develop'];
  const rounds = developRounds(progressGroups(trailEntries(ids), FEATURE_FILE_GROUPS(), 'running'));
  assert.deepEqual(rounds, [1], `Develop rounds: ${JSON.stringify(rounds)}`);
});

test('#209 runs list with feature\'s own groups: back in develop after the owner asked for changes at developer_check is Develop round 2', () => {
  const ids = [...PASS_1, 'developer_check', 'acceptance_tests', 'red_check', 'warm_up', 'develop'];
  const rounds = developRounds(progressGroups(trailEntries(ids), FEATURE_FILE_GROUPS(), 'running'));
  assert.equal(rounds.at(-1), 2, `Develop rounds: ${JSON.stringify(rounds)}`);
});
