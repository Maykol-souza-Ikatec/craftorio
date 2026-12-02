// #132 acceptance, written before the code: a refactor issue goes on the roadmap ENABLED, like any other item.
// Until now Send to Refactor (refactor:addToRoadmap with `file`, the onboarding's review), Add to roadmap now
// (refactor:addToRoadmap) and a finding's "Create issue and prioritize" (architecture:createIssue with
// prioritize) planned it in a disabled stage named "Refactor (waiting for your OK)" / "Refactor (aguardando seu
// OK)" kept last (#435, #36). Expected now: an enabled stage (a new one at the end, or where the cadence puts
// it), no stage marked `waiting` nor disabled is created, the item keeps its Refactor workflow and inputs; a
// stage already saved as waiting keeps working (the owner turns it on) and is not joined by new items; the
// owner can still disable any stage by hand (#284).
// Same setup as refactor-waiting-stage-435.test.js: makeService (simulation only, no network, no real CLI),
// the host's fileIssue stands in for gh/glab, the project is a scratch git repository with a synced backlog.
// Observable state only: the roadmap file (roadmap.js readRoadmap) and the channels' answers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const arch = require('@craftorio/engine/domains/oracle/oracle-architecture');
const proposals = require('@craftorio/engine/domains/refactor/refactor-proposals');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 432;
const URL_OF = (n) => `https://github.com/o/r/issues/${n}`;
const WAITING_NAME = /waiting|aguardando|your OK|seu OK/i;

test.afterEach(() => I18n.setLanguage('en'));

async function setup(t, { lang } = {}) {
  let next = FIRST_ISSUE;
  const drafts = [];
  const fileIssue = async (draft) => { drafts.push(draft); const number = next++; return { number, url: URL_OF(number) }; };
  const { service, api } = makeService(t, { fileIssue });
  const ws = service.workspace();
  await api['settings:set']({ prioritizeMode: 'quick' }); // #161: these tests cover the quick rule, not the Product Owner's queue
  const { dir } = gitRepo(t);
  const p = await api['projects:create']({ name: 'demo', folder: dir });
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: 'https://github.com/o/r', issues: [5, 6, 7, 8, 432, 433, 434].map(roadmapIssue) }));
  if (lang) {
    api['settings:set']({ language: { interface: lang } });
    assert.equal(I18n.getLanguage(), lang, `the interface is ${lang}`);
  }
  const projectId = p.id;
  const refactorRoot = path.join(ws.root, 'refactor');
  const reportId = arch.saveReport(path.join(ws.root, 'architecture'), projectId, {
    date: '2026-10-20T10:00:00.000Z', head: null, branch: 'main', costUsd: 0, simulated: true,
    report: { summary: 'A small project.', areas: [], findings: [finding('a.txt'), finding('b.txt')] },
  }).id;
  const roadmap = () => roadmaps.readRoadmap(ws.backlog, projectId);
  // the three entry points
  const prioritize = (findingIndex = 0) => api['architecture:createIssue']({ projectId, reportId, findingIndex, prioritize: true });
  const propose = (target) => api['refactor:add']({ projectId, target, improvement: `Split ${target}`, evidence: `${target} changes with every fix` });
  const addNow = async (issue, target = 'src/part1.js', more = {}) => {
    const a = await propose(target);
    proposals.updateProposal(refactorRoot, projectId, a.id, { issue });
    return api['refactor:addToRoadmap']({ projectId, id: a.id, ...more });
  };
  const sendToRefactor = async (target = 'src/part1.js') => {
    const a = await propose(target);
    return api['refactor:addToRoadmap']({ projectId, id: a.id, file: true });
  };
  const writeRoadmap = (state, stages) => fs.writeFileSync(path.join(ws.backlog, `${projectId}.roadmap.json`), JSON.stringify({
    state, simulated: false, error: null, pausedBy: null, scope: null, updatedAt: null, stages,
  }));
  return { api, ws, projectId, reportId, drafts, roadmap, prioritize, addNow, sendToRefactor, writeRoadmap };
}

function finding(file) {
  return { kind: 'god-file', title: `god-file in ${file}`, severity: 'high', files: [{ path: file }], evidence: `Evidence in ${file}`, refactor: `Split ${file}` };
}

// a roadmap item as the roadmap file stores it
const item = (n, status, workflow = 'fixture-issue.yaml') => ({
  id: `item-${n}`, workflow, workflowName: 'Fixture', inputs: {}, mock: false, number: n, url: URL_OF(n), title: `Issue ${n}`, body: '',
  issues: [{ number: n, url: URL_OF(n), title: `Issue ${n}` }], status, runId: null, runs: [], error: null,
});

const numbersOf = (x) => (x.issues || []).map((i) => Number(i.number));
const stageIndexOf = (r, n) => r.stages.findIndex((s) => (s.items || []).some((x) => numbersOf(x).includes(n)));
const itemOf = (r, n) => r.stages.flatMap((s) => s.items || []).find((x) => numbersOf(x).includes(n));
const disabledCount = (r) => r.stages.filter((s) => s.disabled).length;
const waitingCount = (r) => r.stages.filter((s) => s.waiting || WAITING_NAME.test(s.name || '')).length;

// the stage that holds issue `n`: enabled, not marked waiting, not named so
function assertEnabledStage(r, n) {
  const at = stageIndexOf(r, n);
  assert.equal(at >= 0, true, `#${n} is on the roadmap`);
  const s = r.stages[at];
  assert.equal(!!s.disabled, false, `the stage of #${n} ("${s.name}") is enabled`);
  assert.equal(!!s.waiting, false, `the stage of #${n} is not marked waiting`);
  assert.equal(WAITING_NAME.test(s.name || ''), false, `the stage of #${n} is not named as waiting: "${s.name}"`);
  return at;
}

// the item keeps its Refactor workflow and its inputs, planned, nothing started
function assertRefactorItem(r, n) {
  const x = itemOf(r, n);
  assert.equal(x.workflow, 'refactor.yaml');
  assert.equal(x.workflowName, 'Refactor');
  assert.equal(JSON.stringify(x.inputs || {}), '{}');
  assert.equal(x.status, 'planned');
  assert.equal(x.runId ?? null, null);
}

// ---- each entry point, on an empty roadmap ----------------------------------------------------------------

test('#132 Create issue and prioritize puts the refactor issue in an enabled stage, no waiting stage created', async (t) => {
  const w = await setup(t);
  const { filed } = await w.prioritize(0);
  assert.equal(filed.issue, FIRST_ISSUE);
  assert.equal(!!filed.waiting, false, 'the answer does not say waiting');
  const r = w.roadmap();
  assert.equal(r.stages.length, 1);
  assertEnabledStage(r, FIRST_ISSUE);
  assert.equal(disabledCount(r), 0, 'no disabled stage');
  assert.equal(waitingCount(r), 0, 'no waiting stage');
  assertRefactorItem(r, FIRST_ISSUE);
});

test('#132 Add to roadmap now puts the refactor issue in an enabled stage, no waiting stage created', async (t) => {
  const w = await setup(t);
  const out = await w.addNow(5);
  assert.equal(!!out.waiting, false, 'the answer does not say waiting');
  assert.equal(out.stage, 1);
  const r = w.roadmap();
  assert.equal(r.stages.length, 1);
  assertEnabledStage(r, 5);
  assert.equal(disabledCount(r), 0, 'no disabled stage');
  assert.equal(waitingCount(r), 0, 'no waiting stage');
  assertRefactorItem(r, 5);
});

test('#132 Send to Refactor (Add to roadmap with file) files the issue and puts it in an enabled stage, no waiting stage created', async (t) => {
  const w = await setup(t);
  const out = await w.sendToRefactor();
  assert.equal(w.drafts.length, 1, 'one issue filed');
  assert.equal(out.proposal.issue, FIRST_ISSUE);
  assert.equal(!!out.waiting, false, 'the answer does not say waiting');
  const r = w.roadmap();
  assert.equal(r.stages.length, 1);
  assertEnabledStage(r, FIRST_ISSUE);
  assert.equal(disabledCount(r), 0, 'no disabled stage');
  assert.equal(waitingCount(r), 0, 'no waiting stage');
  assertRefactorItem(r, FIRST_ISSUE);
});

test('#132 pt-BR interface: Create issue and prioritize creates no "Refactor (aguardando seu OK)" stage', async (t) => {
  const w = await setup(t, { lang: 'pt-BR' });
  await w.prioritize(0);
  const r = w.roadmap();
  assertEnabledStage(r, FIRST_ISSUE);
  assert.equal(r.stages.some((s) => /aguardando/i.test(s.name || '')), false, `names: ${r.stages.map((s) => s.name).join(' | ')}`);
  assert.equal(disabledCount(r), 0);
});

test('#132 two prioritized findings: both in enabled stages, still no disabled stage', async (t) => {
  const w = await setup(t);
  await w.prioritize(0);
  await w.prioritize(1);
  const r = w.roadmap();
  assertEnabledStage(r, 432);
  assertEnabledStage(r, 433);
  assert.equal(disabledCount(r), 0);
  assert.equal(waitingCount(r), 0);
});

// ---- an existing roadmap ------------------------------------------------------------------------------------

test('#132 a roadmap whose stages are done: the refactor issue goes in a new enabled stage at the end; the done roadmap waits for Start', async (t) => {
  const w = await setup(t);
  w.writeRoadmap('done', [
    { id: 's1', name: 'One', note: '', items: [item(5, 'done')] },
    { id: 's2', name: 'Two', note: '', items: [item(6, 'done')] },
  ]);
  await w.addNow(7);
  const r = w.roadmap();
  assert.equal(r.stages.length, 3, 'one new stage');
  assert.deepEqual(r.stages.slice(0, 2).map((s) => s.id), ['s1', 's2'], 'the stages before are unchanged');
  const at = assertEnabledStage(r, 7);
  assert.equal(at, 2, 'appended at the end');
  assert.equal(disabledCount(r), 0);
  assertRefactorItem(r, 7);
  assert.equal(r.state, 'planned', 'an enabled stage added to a done roadmap: it waits for Start (#654)');
});

// a done roadmap with a stage the owner disabled by hand (#284) still holding a planned item, between two done
// stages: the refactor issue never joins a finished stage; it goes in a new enabled stage at the end (review #132)
const doneAroundDisabled = () => [
  { id: 's1', name: 'One', note: '', items: [item(5, 'done')] },
  { id: 's2', name: 'Two', note: '', disabled: true, items: [item(6, 'planned')] },
  { id: 's3', name: 'Three', note: '', items: [item(8, 'done')] },
];

for (const [entry, act, n] of [
  ['Add to roadmap now', (w) => w.addNow(7), 7],
  ['Create issue and prioritize', (w) => w.prioritize(0), FIRST_ISSUE],
]) {
  test(`#132 ${entry} on a done roadmap with a hand-disabled stage in the middle: a new enabled stage at the end, the roadmap waits for Start`, async (t) => {
    const w = await setup(t);
    w.writeRoadmap('done', doneAroundDisabled());
    await act(w);
    const r = w.roadmap();
    assert.equal(r.stages.length, 4, 'one new stage');
    assert.deepEqual(r.stages.slice(0, 3).map((s) => s.id), ['s1', 's2', 's3'], 'the stages before are kept');
    assert.deepEqual(r.stages[2].items.map((x) => x.number), [8], 'the done stage is not joined');
    assert.equal(assertEnabledStage(r, n), 3, 'appended at the end');
    assert.equal(r.stages[1].disabled, true, 'the hand-disabled stage stays disabled (#284)');
    assertRefactorItem(r, n);
    assert.equal(r.state, 'planned', 'the done roadmap waits for Start (#654)');
  });
}

test('#132 a roadmap with a planned stage: Create issue and prioritize lands in an enabled stage, no stage gets disabled', async (t) => {
  const w = await setup(t);
  w.writeRoadmap('paused', [
    { id: 's1', name: 'One', note: '', items: [item(5, 'done')] },
    { id: 's2', name: 'Two', note: '', items: [item(6, 'planned')] },
  ]);
  await w.prioritize(0);
  const r = w.roadmap();
  assertEnabledStage(r, FIRST_ISSUE);
  assert.equal(disabledCount(r), 0);
  assert.equal(waitingCount(r), 0);
  assert.equal(stageIndexOf(r, 6) >= 0, true, 'the planned item stays');
});

// ---- a stage already saved as waiting (before #132) ------------------------------------------------------

test('#132 a stage saved as waiting before is not joined: the new refactor issue goes to an enabled stage, the old one stays as it was', async (t) => {
  const w = await setup(t);
  w.writeRoadmap('paused', [
    { id: 's1', name: 'One', note: '', items: [item(5, 'done')] },
    { id: 'sw', name: 'Refactor (waiting for your OK)', note: '', disabled: true, waiting: true, items: [item(6, 'planned', 'refactor.yaml')] },
  ]);
  await w.addNow(7);
  const r = w.roadmap();
  const at = assertEnabledStage(r, 7);
  assert.notEqual(r.stages[at].id, 'sw', 'not in the old waiting stage');
  const old = r.stages.find((s) => s.id === 'sw');
  assert.equal(old.disabled, true, 'the old waiting stage stays disabled');
  assert.equal(old.waiting, true, 'and marked waiting');
  assert.equal(old.name, 'Refactor (waiting for your OK)');
  assert.deepEqual(old.items.flatMap(numbersOf), [6]);
});

test('#132 the owner turns on a stage saved as waiting before (roadmap:save): it is enabled and drops the suffix', async (t) => {
  const w = await setup(t);
  w.writeRoadmap('paused', [
    { id: 's1', name: 'One', note: '', items: [item(5, 'done')] },
    { id: 'sw', name: 'Refactor (aguardando seu OK)', note: '', disabled: true, waiting: true, items: [item(6, 'planned', 'refactor.yaml')] },
  ]);
  const stored = w.roadmap().stages;
  await w.api['roadmap:save']({ projectId: w.projectId, stages: stored.map((s) => (s.id === 'sw' ? { ...s, disabled: false } : s)) });
  const s = w.roadmap().stages.find((x) => x.id === 'sw');
  assert.equal(!!s.disabled, false);
  assert.equal(!!s.waiting, false);
  assert.equal(s.name, 'Refactor');
});

// ---- the owner can still disable any stage by hand (#284) ----------------------------------------------

test('#132 #284 the owner disables the refactor stage by hand: it stays disabled under its name, and the next refactor goes to an enabled stage', async (t) => {
  const w = await setup(t);
  await w.addNow(5, 'src/part1.js');
  const before = w.roadmap();
  const at = stageIndexOf(before, 5);
  const name = before.stages[at].name;
  assert.equal(WAITING_NAME.test(name || ''), false, `the refactor stage is not named as waiting: "${name}"`);
  await w.api['roadmap:save']({ projectId: w.projectId, stages: before.stages.map((s, n) => (n === at ? { ...s, disabled: true } : s)) });
  const disabled = w.roadmap().stages[stageIndexOf(w.roadmap(), 5)];
  assert.equal(disabled.disabled, true, 'disabled by hand');
  assert.equal(disabled.name, name, 'its name is unchanged');
  await w.addNow(6, 'src/part2.js');
  const r = w.roadmap();
  assertEnabledStage(r, 6);
  assert.notEqual(stageIndexOf(r, 6), stageIndexOf(r, 5), 'not in the stage the owner disabled');
  assert.equal(r.stages[stageIndexOf(r, 5)].disabled, true, 'the stage disabled by hand stays disabled');
});

// ---- what the screens read ------------------------------------------------------------------------------

test('#132 the report says where a prioritized finding went, not waiting', async (t) => {
  const w = await setup(t);
  await w.prioritize(0);
  const view = await w.api['architecture:report']({ projectId: w.projectId, reportId: w.reportId });
  const [f] = view.findings;
  assert.equal(f.filed?.issue, FIRST_ISSUE);
  assert.equal(f.filed?.stage, 1);
  assert.equal(!!f.filed?.waiting, false);
});

test('#132 refactor:proposals: a proposal added to the roadmap is not in a waiting stage', async (t) => {
  const w = await setup(t);
  await w.addNow(5);
  const list = await w.api['refactor:proposals']({ projectId: w.projectId });
  const p = list.find((x) => Number(x.issue) === 5);
  assert.equal(p.roadmapStage, 1);
  assert.equal(p.roadmapStatus, 'planned');
  assert.equal(p.roadmapWaiting, false);
});
