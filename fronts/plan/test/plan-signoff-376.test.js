// #376 Plan sign-off follows design frame C5b: the roadmap stage the accept makes follows the plan's recommendation.
// Today every issue becomes its own roadmap item ("Feature · N execuções", one execution and one PR per issue); a
// plan that recommends one PR for all its steps gets ONE item holding all its issues (one execution, one PR).
// Acceptance tests written before the code, for the engine side (#331's plan-signoff-331.test.js and
// plan-signoff-channel-331.test.js keep the rest); the screen's part (DocsSignoff.executionMode, the choices it
// sends) is docs-signoff-376.test.js.
//
// The contract (the developer implements exactly this):
// - packages/engine/fronts/plan/domains/plan-signoff.js: placePlanIssues({ …#331's args, execution? }) and
//   placeOnRoadmap({ …, execution? }) take execution: 'each' (the default, #331's one item per issue) | 'together'
//   (one roadmap item, running `workflow`, whose issues are all the created ones, in their order). Stage 'new' makes a
//   stage holding that one item; 'next' adds that one item to the next open stage (its own items kept); 'none' leaves
//   the roadmap untouched as before. Anything else is an error ("Unknown execution mode").
// - packages/engine/fronts/plan/channels/plan-signoff.js: docs:signoff-choose's choices gain `execution`
//   ('each' | 'together', optional: missing → 'each'), kept in the record (record.choices.execution) and used when
//   file_issues' end places the issues and by docs:place-issues (Try again / Put on the roadmap).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { itemIssues } = require('@craftorio/engine/domains/backlog/issues');

const PROJECT = 'proj';
const REPO = 'https://github.com/o/r';
const WORKFLOW = 'software-development.yaml';
const issue = (number, title) => ({ number, title, url: `${REPO}/issues/${number}` });
const CREATED = [issue(10, 'Resumo do mês: Contas do resumo'), issue(11, 'Resumo do mês: Tela e item do menu'), issue(12, 'Resumo do mês: Documentação e versão')];
const SYNCED = [issue(1, 'Running work'), issue(2, 'Waiting work'), issue(3, 'Planned work')];

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fakeGh() {
  return async (cli, args) => {
    if (args[0] === 'label' && args[1] === 'list') return JSON.stringify([{ name: 'epic' }]);
    if (args[0] === 'issue' && args[1] === 'create') return `${REPO}/issues/99\n`;
    if (args.join(' ').includes('--jq .id')) return '12345';
    return '';
  };
}

// each item of a stage as the list of its issues' numbers (an item = one execution, one PR)
const itemsOf = (stage) => stage.items.map((x) => itemIssues(x).map((i) => Number(i.number)));

async function place(t, over = {}) {
  const domain = require('@craftorio/engine/fronts/plan/domains/plan-signoff');
  return domain.placePlanIssues({
    roadmapDir: over.roadmapDir, projectId: PROJECT, platform: 'github', repo: REPO, issues: CREATED,
    epic: { title: 'Resumo do mês' }, epics: [], stage: 'new', workflow: WORKFLOW,
    epicDir: tmp(t, 'signoff376-epic-'), exec: fakeGh(), ...over,
  });
}

// ---- placePlanIssues ------------------------------------------------------------------------------------

test('#376 placePlanIssues: execution "together" makes ONE roadmap item holding every created issue', async (t) => {
  const dir = tmp(t, 'signoff376-roadmap-');
  const res = await place(t, { roadmapDir: dir, stage: 'new', execution: 'together' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 1);
  assert.deepEqual(itemsOf(after.stages[0]), [[10, 11, 12]]);
  assert.equal(after.stages[0].items[0].workflow, WORKFLOW);
  assert.equal(after.stages[0].items[0].status, 'planned');
  assert.equal(res.stage.number, 1);
});

test('#376 placePlanIssues: execution "each" (the default) keeps one item per issue', async (t) => {
  const dir = tmp(t, 'signoff376-roadmap-');
  await place(t, { roadmapDir: dir, stage: 'new', execution: 'each' });
  assert.deepEqual(itemsOf(roadmaps.readRoadmap(dir, PROJECT).stages[0]), [[10], [11], [12]]);
});

test('#376 placePlanIssues: "together" into the next open stage adds one item, the stage\'s own kept', async (t) => {
  const dir = tmp(t, 'signoff376-roadmap-');
  const r = roadmaps.saveStages(dir, PROJECT, [
    { name: 'Now', items: [{ workflow: WORKFLOW, issues: [1] }, { workflow: WORKFLOW, issues: [2] }] },
    { name: 'Later', items: [{ workflow: WORKFLOW, issues: [3] }] },
  ], { issues: SYNCED });
  roadmaps.markStarted(dir, PROJECT, r.stages[0].items[0].id, { runId: 'run-1' });
  roadmaps.setState(dir, PROJECT, 'running', { simulated: true });
  const res = await place(t, { roadmapDir: dir, stage: 'next', execution: 'together' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 2);
  assert.deepEqual(itemsOf(after.stages[1]), [[3], [10, 11, 12]]);
  assert.equal(res.stage.number, 2);
  assert.equal(after.state, 'running');
});

test('#376 placePlanIssues: an unknown execution mode is refused', async (t) => {
  const dir = tmp(t, 'signoff376-roadmap-');
  const err = await place(t, { roadmapDir: dir, stage: 'new', execution: 'sometimes' }).then(() => null, (e) => e);
  assert.notEqual(err, null, 'an unknown execution mode was accepted');
  assert.match(String(err?.message), /execution/i);
});

// ---- the channel: the choice kept and used ----------------------------------------------------------------

const ITEM = '2026-12-06-resumo-do-mes';
const RUN = '20261207-110000-aaaa1111';
const FILED = CREATED.map((i) => ({ ...i, action: 'created' }));

function service(t) {
  const root = tmp(t, 'signoff376-channel-');
  const ws = { runs: path.join(root, 'runs'), backlog: path.join(root, 'backlog'), projects: path.join(root, 'projects'), settings: path.join(root, 'settings.json') };
  fs.mkdirSync(ws.runs, { recursive: true });
  fs.mkdirSync(ws.backlog, { recursive: true });
  const events = new EventEmitter();
  const active = new Map();
  const channels = require('@craftorio/engine/fronts/plan/channels/plan-signoff')({ ws, events, active });
  const call = (name, args) => channels.find((c) => c.channel === name).fn(args);
  active.set(RUN, { runId: RUN, projectId: PROJECT, mock: true, wf: { metadata: { name: 'write-doc' } }, inputs: { item: ITEM, title: 'Resumo do mês' } });
  const finish = () => events.emit('run:event', { type: 'step.finished', step_id: 'file_issues', run_id: RUN, output: { filed: FILED } });
  const record = () => call('docs:plan-signoff', { projectId: PROJECT, item: ITEM, runId: RUN });
  return { ws, call, finish, record, roadmap: () => roadmaps.readRoadmap(ws.backlog, PROJECT) };
}

test('#376 channel: the choice "together" is kept and the issues land as one roadmap item', async (t) => {
  const s = service(t);
  await s.call('docs:signoff-choose', { runId: RUN, choices: { epic: { title: 'Resumo do mês' }, stage: 'new', language: 'pt-BR', execution: 'together' } });
  s.finish();
  const rec = await s.record();
  assert.equal(rec.choices?.execution, 'together');
  assert.equal(rec.error, undefined);
  assert.deepEqual(itemsOf(s.roadmap().stages[0]), [[10, 11, 12]]);
});

test('#376 channel: left out at sign-off, "Put on the roadmap" keeps the plan\'s one item', async (t) => {
  const s = service(t);
  await s.call('docs:signoff-choose', { runId: RUN, choices: { epic: { title: 'Resumo do mês' }, stage: 'none', language: 'pt-BR', execution: 'together' } });
  s.finish();
  await s.record();
  assert.equal(s.roadmap().stages.length, 0);
  await s.call('docs:place-issues', { projectId: PROJECT, runId: RUN });
  assert.deepEqual(itemsOf(s.roadmap().stages[0]), [[10, 11, 12]]);
});
