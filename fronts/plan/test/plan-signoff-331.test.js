// #331 Plan sign-off: the issues filed from an accepted plan go under an epic (as its sub-issues) and onto the
// Roadmap at the stage the person chose at sign-off (fronts/plan/views/docs/docs-signoff.js, design frame C5b;
// the view's pure part is docs-signoff-331.test.js). Acceptance tests written before the code, for the engine side:
// the NEW module packages/engine/fronts/plan/domains/plan-signoff.js, which the service runs once write-doc's
// file_issues step (workflows/write-doc.yaml) has filed the plan's issues.
//
// The contract (the developer implements exactly this):
// placePlanIssues({ roadmapDir, projectId, platform, repo, issues, epic, epics, stage, workflow, epicDir,
//                   issuesLanguage?, exec? }) → Promise<{ epic: { id, number, title, url }, linked: number[],
//                   stage: { id, number } | null }>
//   - issues: the created issues [{ number, url, title }] (file_issues' `filed`, action 'created');
//   - epic / epics / platform / repo / epicDir / issuesLanguage / exec: as packages/engine/domains/backlog/epics.js
//     applyEpic's (epic: { id } of one of `epics`, or { title, goal? } for a new one; epicDir is applyEpic's `dir`;
//     exec(cli, args) the CLI boundary, faked here): the epic is created when new, and every issue is linked to it
//     as a sub-issue (GitHub: `gh api .../sub_issues` POST); `linked` lists their numbers;
//   - roadmapDir / projectId: the project's roadmap (packages/engine/domains/roadmap/roadmap.js, readRoadmap);
//     workflow: the workflow file each new roadmap item runs (e.g. software-development.yaml);
//   - stage 'new': a new stage holding the issues, after every existing stage (so after the current one of a
//     running roadmap); 'next': the issues join the next open stage (the first enabled, non-release stage after
//     the current one whose items have not started: no runId), never the current or a started stage; a new
//     stage after the current one when there is none; 'none': the roadmap is left untouched (stage: null);
//   - returned stage: the stage's id and its number (packages/shared/roadmap-model.js stageNumber);
//   - nothing starts by itself: the roadmap's state is kept (a running one goes on running, the new items wait
//     their turn, `planned` with no run); a roadmap that was not running is not started; the other stages and
//     their items are unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { itemIssues } = require('@craftorio/engine/domains/backlog/issues');

const load = () => require('@craftorio/engine/fronts/plan/domains/plan-signoff');

const PROJECT = 'proj';
const REPO = 'https://github.com/o/r';
const WORKFLOW = 'software-development.yaml';
const issue = (number, title) => ({ number, title, url: `${REPO}/issues/${number}` });
const CREATED = [issue(10, 'Monthly summary: Summary calculations'), issue(11, 'Monthly summary: Screen and menu entry'), issue(12, 'Monthly summary: Docs and version')];
const SYNCED = [issue(1, 'Running work'), issue(2, 'Waiting work'), issue(3, 'Planned work')];
const EPICS = [{ id: '#9', number: 9, title: 'Monthly summary', url: `${REPO}/issues/9`, kind: 'issue' }];

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// The CLI boundary: gh answers as GitHub does; every call is recorded.
function fakeGh() {
  const calls = [];
  const exec = async (cli, args) => {
    calls.push([cli, ...args]);
    if (args[0] === 'label' && args[1] === 'list') return JSON.stringify([{ name: 'epic' }]);
    if (args[0] === 'issue' && args[1] === 'create') return `${REPO}/issues/99\n`;
    if (args.join(' ').includes('--jq .id')) return '12345';
    return '';
  };
  return { exec, calls };
}

const numbersOf = (stage) => stage.items.flatMap((x) => itemIssues(x).map((i) => i.number)).sort((a, b) => a - b);
const snapshot = (stage) => JSON.stringify({ id: stage.id, items: stage.items.map((x) => ({ id: x.id, status: x.status, runId: x.runId, issues: itemIssues(x).map((i) => i.number) })) });

// stage 1: issue 1 started (a run), issue 2 still planned; stage 2: issue 3 planned; the roadmap runs
function runningRoadmap(dir) {
  const r = roadmaps.saveStages(dir, PROJECT, [
    { name: 'Now', items: [{ workflow: WORKFLOW, issues: [1] }, { workflow: WORKFLOW, issues: [2] }] },
    { name: 'Later', items: [{ workflow: WORKFLOW, issues: [3] }] },
  ], { issues: SYNCED });
  roadmaps.markStarted(dir, PROJECT, r.stages[0].items[0].id, { runId: 'run-1' });
  return roadmaps.setState(dir, PROJECT, 'running', { simulated: true });
}

async function place(t, over = {}) {
  const gh = fakeGh();
  const res = await load().placePlanIssues({
    roadmapDir: over.roadmapDir, projectId: PROJECT, platform: 'github', repo: REPO, issues: CREATED,
    epic: { title: 'Monthly summary', goal: 'The month at a glance' }, epics: [], stage: 'new', workflow: WORKFLOW,
    epicDir: tmp(t, 'signoff-epic-'), exec: gh.exec, ...over,
  });
  return { res, calls: gh.calls };
}

// ---- Epic ----------------------------------------------------------------------------------------------

test('#331 placePlanIssues: a new epic is created and the plan\'s issues are linked to it as sub-issues', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const { res, calls } = await place(t, { roadmapDir: dir, stage: 'none' });
  assert.equal(res.epic.number, 99);
  assert.equal(res.epic.title, 'Monthly summary');
  assert.deepEqual([...res.linked].sort((a, b) => a - b), [10, 11, 12]);
  const creates = calls.filter((c) => c[0] === 'gh' && c[1] === 'issue' && c[2] === 'create');
  assert.equal(creates.length, 1); // the epic only: the issues were filed before
  assert.ok(creates[0].includes('Monthly summary'));
  assert.equal(calls.filter((c) => c.join(' ').includes('sub_issues') && c.includes('POST')).length, 3);
});

test('#331 placePlanIssues: the intent\'s existing epic takes the issues, no new epic is created', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const { res, calls } = await place(t, { roadmapDir: dir, stage: 'none', epic: { id: '#9' }, epics: EPICS });
  assert.equal(res.epic.number, 9);
  assert.deepEqual([...res.linked].sort((a, b) => a - b), [10, 11, 12]);
  assert.ok(!calls.some((c) => c[1] === 'issue' && c[2] === 'create'));
  assert.equal(calls.filter((c) => c.join(' ').includes('sub_issues') && c.includes('POST')).length, 3);
});

test('#331 placePlanIssues: no issue filed does nothing: no epic, no platform call, the roadmap untouched', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const { res, calls } = await place(t, { roadmapDir: dir, stage: 'new', issues: [] });
  assert.deepEqual({ epic: res.epic, linked: [...res.linked], stage: res.stage }, { epic: null, linked: [], stage: null });
  assert.equal(calls.length, 0);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('#331 placePlanIssues: a sub-issue link failing after the new epic was created carries the epic in the error', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const gh = fakeGh();
  const exec = async (cli, args) => {
    if (args.join(' ').includes('sub_issues')) throw new Error('gh: HTTP 502');
    return gh.exec(cli, args);
  };
  const err = await place(t, { roadmapDir: dir, stage: 'new', exec }).then(() => null, (e) => e);
  assert.equal(err === null, false, 'the failure is reported');
  assert.match(String(err.message), /502/);
  assert.equal(err.epic?.number, 99, 'a retry must not create a second epic');
});

// ---- Roadmap stage -------------------------------------------------------------------------------------

test('#331 placePlanIssues: "new stage" adds a stage with the issues after the existing ones, nothing starts', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const before = roadmaps.saveStages(dir, PROJECT, [{ name: 'Now', items: [{ workflow: WORKFLOW, issues: [1] }] }], { issues: SYNCED });
  const { res } = await place(t, { roadmapDir: dir, stage: 'new' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 2);
  assert.equal(snapshot(after.stages[0]), snapshot(before.stages[0]));
  assert.deepEqual(numbersOf(after.stages[1]), [10, 11, 12]);
  assert.deepEqual(res.stage, { id: after.stages[1].id, number: 2 });
  assert.equal(after.state, 'planned');
  assert.ok(after.stages[1].items.every((x) => x.workflow === WORKFLOW && x.status === 'planned' && !x.runId));
});

test('#331 placePlanIssues: every filed issue goes in ONE roadmap item, so the plan ships in one run and one pull request', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  await place(t, { roadmapDir: dir, stage: 'new' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  const stage = after.stages[after.stages.length - 1];
  assert.equal(stage.items.length, 1);
  assert.deepEqual(itemIssues(stage.items[0]).map((i) => i.number), [10, 11, 12]);
});

test('#331 placePlanIssues: an empty roadmap gets stage 1 and stays planned', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const { res } = await place(t, { roadmapDir: dir, stage: 'next' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 1);
  assert.deepEqual(numbersOf(after.stages[0]), [10, 11, 12]);
  assert.equal(res.stage.number, 1);
  assert.notEqual(after.state, 'running');
});

test('#331 placePlanIssues: "next open stage" on a running roadmap joins the stage after the current one', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const before = runningRoadmap(dir);
  const { res } = await place(t, { roadmapDir: dir, stage: 'next' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 2);
  assert.equal(snapshot(after.stages[0]), snapshot(before.stages[0])); // the current stage is untouched
  assert.equal(after.stages[1].id, before.stages[1].id);
  assert.deepEqual(numbersOf(after.stages[1]), [3, 10, 11, 12]); // the stage's own item kept
  assert.deepEqual(res.stage, { id: before.stages[1].id, number: 2 });
  assert.equal(after.state, 'running');
});

test('#331 placePlanIssues: "next open stage" never joins the running stage: a new stage after it', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  let r = roadmaps.saveStages(dir, PROJECT, [{ name: 'Now', items: [{ workflow: WORKFLOW, issues: [1] }, { workflow: WORKFLOW, issues: [2] }] }], { issues: SYNCED });
  roadmaps.markStarted(dir, PROJECT, r.stages[0].items[0].id, { runId: 'run-1' });
  r = roadmaps.setState(dir, PROJECT, 'running', { simulated: true });
  const { res } = await place(t, { roadmapDir: dir, stage: 'next' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 2);
  assert.equal(snapshot(after.stages[0]), snapshot(r.stages[0]));
  assert.deepEqual(numbersOf(after.stages[1]), [10, 11, 12]);
  assert.equal(res.stage.number, 2);
  assert.equal(after.state, 'running');
});

// ---- Running roadmap -----------------------------------------------------------------------------------

test('#331 placePlanIssues: on a running roadmap a new stage goes after the current one and nothing starts by itself', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const before = runningRoadmap(dir);
  const { res } = await place(t, { roadmapDir: dir, stage: 'new' });
  const after = roadmaps.readRoadmap(dir, PROJECT);
  assert.equal(after.stages.length, 3);
  assert.equal(snapshot(after.stages[0]), snapshot(before.stages[0]));
  assert.equal(snapshot(after.stages[1]), snapshot(before.stages[1]));
  assert.deepEqual(numbersOf(after.stages[2]), [10, 11, 12]);
  assert.equal(res.stage.number, 3);
  assert.equal(after.state, 'running');
  assert.equal(after.pausedBy, null);
  assert.ok(after.stages[2].items.every((x) => x.status === 'planned' && !x.runId && !(x.runs || []).length));
  assert.equal(roadmaps.currentStage(after), 0); // still the stage that was running
});

// ---- Not on the roadmap now ----------------------------------------------------------------------------

test('#331 placePlanIssues: "not on the roadmap now" leaves the roadmap untouched, the epic still takes the issues', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  runningRoadmap(dir);
  const file = path.join(dir, `${PROJECT}.roadmap.json`);
  const bytes = fs.readFileSync(file, 'utf8');
  const { res } = await place(t, { roadmapDir: dir, stage: 'none' });
  assert.equal(res.stage, null);
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  assert.deepEqual([...res.linked].sort((a, b) => a - b), [10, 11, 12]);
});

test('#331 placePlanIssues: "not on the roadmap now" writes no roadmap for a project without one', async (t) => {
  const dir = tmp(t, 'signoff-roadmap-');
  const { res } = await place(t, { roadmapDir: dir, stage: 'none' });
  assert.equal(res.stage, null);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('#331 latestPlaced skips run folders runDir refuses (a PO turn folder without events), never throws', () => {
  const runsDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'signoff-runs-'));
  fs.mkdirSync(path.join(runsDir, 'po-craftorio-20261205-203832'));
  const runDir = (name) => { if (name.startsWith('po-')) throw new Error(`Run not found: ${name}`); return path.join(runsDir, name); };
  const out = load().latestPlaced({ runsDir, runDir, projectId: 'p', items: ['x'] });
  assert.equal(out.size, 0);
});
