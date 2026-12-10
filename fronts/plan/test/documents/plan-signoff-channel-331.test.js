// #331 Plan sign-off, the engine's channels (packages/engine/fronts/plan/channels/plan-signoff.js): the choices kept
// before the accept (docs:signoff-choose), the placement at the end of write-doc's file_issues step (the run's
// events), the record read by the Documents screen (docs:plan-signoff) and "Try again" / "Put on the roadmap"
// (docs:place-issues). The service is faked at its edges (the run's events, the live runs, the workspace's folders);
// the runs are simulated (CRAFTORIO_SIMULATION_ONLY: no platform call), so a created epic is seen through the body
// file applyEpic keeps in the run's folder (`*-epic-<slug>.md`, one per epic created).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { itemIssues } = require('@craftorio/engine/domains/backlog/issues');

const load = () => require('@craftorio/engine/fronts/plan/channels/plan-signoff');

const PROJECT = 'proj';
const ITEM = 'monthly-summary';
const RUN = '20261206-110000-aaaa1111';
const OLDER = '20261206-100000-bbbb2222';
const REPO = 'https://github.com/o/r';
const FILED = [10, 11, 12].map((n) => ({ number: n, title: `Monthly summary: step ${n}`, url: `${REPO}/issues/${n}`, action: 'created' }));
const CHOICES = { epic: { title: 'Monthly summary' }, stage: 'new', language: 'en' };

function service(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'signoff-channel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = { runs: path.join(root, 'runs'), backlog: path.join(root, 'backlog'), projects: path.join(root, 'projects'), settings: path.join(root, 'settings.json') };
  fs.mkdirSync(ws.runs, { recursive: true });
  fs.mkdirSync(ws.backlog, { recursive: true });
  const events = new EventEmitter();
  const active = new Map();
  const channels = load()({ ws, events, active });
  const call = (name, args) => channels.find((c) => c.channel === name).fn(args);
  const start = (runId, item = ITEM) => {
    active.set(runId, { runId, projectId: PROJECT, mock: true, wf: { metadata: { name: 'write-doc' } }, inputs: { item, title: 'Monthly summary' } });
  };
  const finish = (runId, ev) => events.emit('run:event', { type: 'step.finished', step_id: 'file_issues', run_id: runId, ...ev });
  const record = (runId) => call('docs:plan-signoff', { projectId: PROJECT, item: ITEM, runId });
  const epicsMade = (runId) => { try { return fs.readdirSync(path.join(ws.runs, runId)).filter((f) => /-epic-/.test(f)).length; } catch { return 0; } };
  const roadmap = () => roadmaps.readRoadmap(ws.backlog, PROJECT);
  return { ws, events, active, call, start, finish, record, epicsMade, roadmap };
}

const numbersOf = (stage) => stage.items.flatMap((x) => itemIssues(x).map((i) => i.number)).sort((a, b) => a - b);

async function chosen(s, runId = RUN, choices = CHOICES) {
  s.start(runId);
  await s.call('docs:signoff-choose', { runId, choices });
}

test('#331 channel: at file_issues\' end the created issues go under one new epic and into a new roadmap stage', async (t) => {
  const s = service(t);
  await chosen(s);
  s.finish(RUN, { output: { filed: FILED } });
  const rec = await s.record(RUN);
  assert.deepEqual(rec.result.created.map((c) => c.number), [10, 11, 12]);
  assert.equal(typeof rec.result.epic.number, 'number');
  assert.equal(rec.result.stage.number, 1);
  assert.equal(rec.error, undefined);
  assert.equal(s.epicsMade(RUN), 1);
  assert.deepEqual(numbersOf(s.roadmap().stages[0]), [10, 11, 12]);
});

test('#331 channel: a failed file_issues visit places nothing, the next visit with issues created does', async (t) => {
  const s = service(t);
  await chosen(s);
  s.finish(RUN, { error: true, output: { filed: FILED.slice(0, 1) } });
  const first = await s.record(RUN);
  assert.equal(first.result, undefined);
  assert.equal(s.epicsMade(RUN), 0);
  assert.equal(s.roadmap().stages.length, 0);
  s.finish(RUN, { output: { filed: FILED } });
  const second = await s.record(RUN);
  assert.deepEqual(second.result.created.map((c) => c.number), [10, 11, 12]);
  assert.equal(s.epicsMade(RUN), 1);
});

for (const [name, filed] of [['no issue filed', []], ['only issues that already existed', FILED.map((i) => ({ ...i, action: 'existing' }))]]) {
  test(`#331 channel: ${name}: no epic, no stage, the record keeps no result`, async (t) => {
    const s = service(t);
    await chosen(s);
    s.finish(RUN, { output: { filed } });
    const rec = await s.record(RUN);
    assert.equal(rec.result, undefined);
    assert.equal(s.epicsMade(RUN), 0);
    assert.equal(s.roadmap().stages.length, 0);
  });
}

test('#331 channel: the roadmap failing after the epic keeps the issues, the epic and the error; Try again places them without a second epic', async (t) => {
  const s = service(t);
  fs.rmSync(s.ws.backlog, { recursive: true, force: true });
  fs.writeFileSync(s.ws.backlog, 'not a folder'); // the roadmap cannot be written
  await chosen(s);
  s.finish(RUN, { output: { filed: FILED } });
  const failed = await s.record(RUN);
  assert.equal(typeof failed.error, 'string');
  assert.ok(failed.error.length > 0);
  assert.deepEqual(failed.result.created.map((c) => c.number), [10, 11, 12]);
  assert.equal(typeof failed.result.epic.number, 'number');
  assert.equal(failed.result.stage, null);
  assert.equal(s.epicsMade(RUN), 1);

  fs.rmSync(s.ws.backlog, { force: true });
  fs.mkdirSync(s.ws.backlog);
  const again = await s.call('docs:place-issues', { projectId: PROJECT, runId: RUN });
  assert.equal(again.error, undefined);
  assert.equal(again.result.epic.number, failed.result.epic.number);
  assert.equal(again.result.stage.number, 1);
  assert.equal(s.epicsMade(RUN), 1); // the epic once
  assert.deepEqual(numbersOf(s.roadmap().stages[0]), [10, 11, 12]);
});

test('#331 channel: issues left out of the roadmap go into a new stage on "Put on the roadmap"', async (t) => {
  const s = service(t);
  await chosen(s, RUN, { ...CHOICES, stage: 'none' });
  s.finish(RUN, { output: { filed: FILED } });
  const left = await s.record(RUN);
  assert.equal(left.result.stage, null);
  assert.equal(s.roadmap().stages.length, 0);
  const put = await s.call('docs:place-issues', { projectId: PROJECT, runId: RUN });
  assert.equal(put.result.stage.number, 1);
  assert.deepEqual(numbersOf(s.roadmap().stages[0]), [10, 11, 12]);
  assert.equal(s.epicsMade(RUN), 1);
});

test('#331 channel: the record says the run no longer goes on once it ended', async (t) => {
  const s = service(t);
  await chosen(s);
  assert.equal((await s.record(RUN)).live, true);
  s.active.delete(RUN);
  const rec = await s.record(RUN);
  assert.equal(rec.live, false);
  assert.equal(rec.result, undefined);
});

test('#331 channel: without a run, the item\'s latest placed sign-off, skipping a newer one with no result', async (t) => {
  const s = service(t);
  await chosen(s, OLDER);
  s.finish(OLDER, { output: { filed: FILED } });
  await s.record(OLDER);
  await chosen(s, RUN); // a second sign-off of the same plan, its issues not filed (the run stopped)
  s.active.delete(RUN);
  const latest = await s.call('docs:plan-signoff', { projectId: PROJECT, item: ITEM, runId: null });
  assert.equal(latest.runId, OLDER);
  assert.deepEqual(latest.result.created.map((c) => c.number), [10, 11, 12]);
});

// ---- the duplicate trap (rehearsal 2026-12-06): once the sign-off filed the issues, docs:list knows them ----------

const DATED = '2026-12-06-exportar-para-csv';
const PLAN_MD = ['---', `item: ${DATED}`, 'stage: plan', 'status: accepted', 'translation: plan.pt-BR.md', '---', '',
  '# Plan: Exportar para CSV', '', '## Order of work', '', '1. **CSV builder** (R2). Create `src/csv.js`.', '2. Export button', '3. Docs and version', ''].join('\n');

// the project `proj` whose documents (docs/work) hold the item's accepted plan, and the Documents channel on the same service
function withPlan(s) {
  const repo = path.join(path.dirname(s.ws.runs), 'repo');
  fs.mkdirSync(path.join(repo, 'docs', 'work', DATED), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'work', DATED, 'plan.md'), PLAN_MD);
  fs.mkdirSync(s.ws.projects, { recursive: true });
  fs.writeFileSync(path.join(s.ws.projects, `${PROJECT}.json`), JSON.stringify({ id: PROJECT, name: 'Proj', folder: repo }));
  const docsChannels = require('@craftorio/engine/fronts/plan/channels/docs')({ ws: s.ws, events: s.events, active: s.active });
  return () => docsChannels.find((c) => c.channel === 'docs:list').fn({ projectId: PROJECT }).find((it) => it.item === DATED);
}

test('#331 channel: once the sign-off filed the issues, docs:list gives them and the card offers no "Create the issues"', async (t) => {
  const DocModel = require('@craftorio/shared/doc-model');
  const s = service(t);
  const row = withPlan(s);
  const before = DocModel.itemState(row());
  assert.equal(before.state, 'plan-ready');
  // #369 the card opens the plan: creating the issues runs inside it (its sign-off), never from the list
  assert.deepEqual(before.actions, ['open-plan']);

  s.start(RUN, DATED);
  await s.call('docs:signoff-choose', { runId: RUN, choices: CHOICES });
  s.finish(RUN, { output: { filed: FILED } });
  await s.record(RUN);
  s.active.delete(RUN); // the run ended after file_issues

  const after = row();
  assert.deepEqual(after.issues.map((i) => i.number), [10, 11, 12]);
  assert.equal(after.roadmap, true);
  const state = DocModel.itemState(after);
  assert.equal(state.state, 'plan-on-roadmap');
  assert.equal(state.actions.includes('create-issues'), false);
  assert.equal(state.stages.plan.sub, '3');
});

test('#331 channel: issues left out of the roadmap at sign-off: the card offers Put on the Roadmap, not "Create the issues"', async (t) => {
  const DocModel = require('@craftorio/shared/doc-model');
  const s = service(t);
  const row = withPlan(s);
  s.start(RUN, DATED);
  await s.call('docs:signoff-choose', { runId: RUN, choices: { ...CHOICES, stage: 'none' } });
  s.finish(RUN, { output: { filed: FILED } });
  await s.record(RUN);
  s.active.delete(RUN);
  const after = row();
  assert.equal(after.roadmap, false);
  const state = DocModel.itemState(after);
  assert.equal(state.state, 'plan-accepted');
  assert.deepEqual(state.actions, ['roadmap', 'view-issues']);
});

test('#331 channel: without a run, no sign-off of the item answers null', async (t) => {
  const s = service(t);
  assert.equal(await s.call('docs:plan-signoff', { projectId: PROJECT, item: ITEM, runId: null }), null);
});
