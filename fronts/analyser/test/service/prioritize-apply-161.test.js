// #161: refactor:applyPrioritized (the Apply of the Product Owner's plan in its drawer) through makeService: each
// group becomes one roadmap item in its "Stage N" (a release entry before it not counted), its issues leave the
// queue, an issue the plan does not name stays queued, two groups asking the same new stage share it, and a plan
// made before a stage finished never lands in it. Simulation only: no model call (the plan is given as Apply sends
// it); host.fileIssue stands in for gh/glab. The queue's own acceptance tests are in prioritize-queue-161.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const arch = require('@craftorio/engine/domains/oracle/oracle-architecture');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';

const numbersOf = (x) => (x.issues || []).map((i) => Number(typeof i === 'object' ? i.number : i));
const stageOf = (r, n) => (r?.stages || []).findIndex((s) => (s.items || []).some((x) => numbersOf(x).includes(n)));
const itemOf = (r, n) => (r?.stages || []).flatMap((s) => s.items || []).find((x) => numbersOf(x).includes(n));
const planned = (n, status = 'planned') => ({ id: `i${n}`, number: n, issues: [{ number: n }], workflow: 'feature.yaml', status });

function finding(file) {
  return { kind: 'god-file', title: `god-file in ${file}`, severity: 'high', files: [{ path: file }], evidence: `Evidence in ${file}`, refactor: `Split ${file}` };
}

// a project with a synced backlog and a saved report of two findings (a.txt, b.txt), both prioritized: #432 and
// #433 wait for the Product Owner
async function queuedTwo(t) {
  let next = 432;
  const fileIssue = async () => { const number = next++; return { number, url: `${REPO}/issues/${number}` }; };
  const { service, api } = makeService(t, { fileIssue, repoVisibility: async () => 'private' });
  const ws = service.workspace();
  const { dir } = gitRepo(t);
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const projectId = p.id;
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: REPO, issues: [5, 6, 432, 433].map(roadmapIssue) }));
  const reportId = arch.saveReport(path.join(ws.root, 'architecture'), projectId, {
    date: '2026-10-20T10:00:00.000Z', head: null, branch: 'main', costUsd: 0, simulated: true,
    report: { summary: 'A small project.', areas: [], findings: [finding('a.txt'), finding('b.txt')] },
  }).id;
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  await call('architecture:createIssue', { reportId, findingIndex: 0, prioritize: true });
  await call('architecture:createIssue', { reportId, findingIndex: 1, prioritize: true });
  assert.equal((await call('refactor:prioritizedQueue')).count, 2, 'both queued');
  const roadmap = () => roadmaps.readRoadmap(ws.backlog, projectId);
  const setStages = (stages) => roadmaps.writeRoadmap(ws.backlog, projectId, { ...roadmap(), state: 'paused', stages });
  return { call, roadmap, setStages };
}

test('#161 Apply: a group of two queued issues becomes one Refactor item, and both leave the queue', async (t) => {
  const w = await queuedTwo(t);
  const out = await w.call('refactor:applyPrioritized', { groups: [{ issues: [432, 433], stage: 1, reason: 'Two god files, one run.' }] });
  assert.deepEqual(out.stages, [1]);
  const it = itemOf(w.roadmap(), 432);
  assert.ok(it, 'on the roadmap');
  assert.deepEqual(numbersOf(it).sort(), [432, 433], 'one item, one run');
  assert.match(it.workflow, /^refactor(\.ya?ml)?$/i);
  assert.equal((await w.call('refactor:prioritizedQueue')).count, 0);
});

test('#161 Apply: a queued issue the plan does not name stays waiting for the Product Owner', async (t) => {
  const w = await queuedTwo(t);
  await w.call('refactor:applyPrioritized', { groups: [{ issues: [432], stage: 1, reason: 'a' }] });
  assert.ok(stageOf(w.roadmap(), 432) >= 0);
  assert.equal(stageOf(w.roadmap(), 433), -1, 'not planned');
  const queue = await w.call('refactor:prioritizedQueue');
  assert.deepEqual(queue.issues.map((i) => Number(i.number)), [433]);
});

test('#161 Apply: two groups asking the same new stage share the one stage created', async (t) => {
  const w = await queuedTwo(t);
  w.setStages([{ id: 's1', name: 'One', items: [planned(5)] }]);
  const out = await w.call('refactor:applyPrioritized', { groups: [{ issues: [432], stage: 2, reason: 'a' }, { issues: [433], stage: 2, reason: 'b' }] });
  assert.deepEqual(out.stages, [2, 2]);
  const r = w.roadmap();
  assert.equal(r.stages.length, 2, 'one new stage, not two');
  assert.equal(stageOf(r, 432), 1);
  assert.equal(stageOf(r, 433), 1);
});

test('#161 Apply: with a release entry before it, the plan\'s "Stage 2" is the stage after the release', async (t) => {
  const w = await queuedTwo(t);
  w.setStages([
    { id: 's1', name: 'One', items: [planned(5)] },
    { kind: 'release', id: 'rel-161', name: '1.0.0', items: [], status: 'held' },
    { id: 's2', name: 'Two', items: [planned(6)] },
  ]);
  const out = await w.call('refactor:applyPrioritized', { groups: [{ issues: [432], stage: 2, reason: 'a' }] });
  assert.deepEqual(out.stages, [2]);
  const r = w.roadmap();
  const at = stageOf(r, 432);
  assert.equal(r.stages[at].name, 'Two', 'in the stage named Two, never in the release');
});

test('#161 Apply: a plan made before its stage finished places the group in a later stage, never the finished one', async (t) => {
  const w = await queuedTwo(t);
  w.setStages([{ id: 's1', name: 'One', items: [planned(5, 'done')] }]);
  await w.call('refactor:applyPrioritized', { groups: [{ issues: [432], stage: 1, reason: 'planned when stage 1 was open' }] });
  const r = w.roadmap();
  assert.ok(stageOf(r, 432) > 0, `stage index ${stageOf(r, 432)}`);
  assert.deepEqual(r.stages[0].items.map((x) => x.id), ['i5'], 'the finished stage is left as it was');
});

test('#161 Apply: a plan none of whose issues is still queued is refused (400) and changes nothing', async (t) => {
  const w = await queuedTwo(t);
  await assert.rejects(() => w.call('refactor:applyPrioritized', { groups: [{ issues: [999], stage: 1, reason: 'x' }] }), (e) => e.status === 400 && /plan the queue again/i.test(e.message));
  assert.equal((await w.call('refactor:prioritizedQueue')).count, 2);
});
