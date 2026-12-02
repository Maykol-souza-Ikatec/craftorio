// #161 acceptance, written before the code: "Create issue and prioritize" (Quality tab: architecture:createIssue,
// Security tab: security:createIssue, with `prioritize`) goes through the Product Owner by default: the issue is
// filed and waits in "prioritized, waiting for the Product Owner" (not placed in the roadmap) until "Plan with
// the Product Owner (n)" sends the queue with the roadmap; Settings' quick rule keeps placing it as before.
// Through makeService (simulation only: the PO's turn is simulated, no model call; host.fileIssue stands in for gh/glab).
// Assumed (the developer implements them):
// - settings key `prioritizeMode`: 'productOwner' (default) | 'quick';
// - a filed answer `filed.queued: true` when queued;
// - channel refactor:prioritizedQueue { projectId } → { count, issues: [{ number, source: 'security'|'quality', title, files, prioritizedAt }], estimate: { count, usd, tokens } };
// - channel refactor:planPrioritized { projectId } → { plan: { summary, groups: [{ issues, workflow, stage }] } } (simulated here).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const arch = require('@craftorio/engine/domains/oracle/oracle-architecture');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';
const FIRST_QUALITY = 432;
const FIRST_SECURITY = 500;

const numbersOf = (x) => (x.issues || []).map((i) => Number(typeof i === 'object' ? i.number : i));
// the security issues' synced bodies cite the manifest and the lock file, as a filed dependency upgrade does
// (refactor.js plannedFiles reads an issue's files from its body: CityImpact.citedPaths)
const issueOf = (n) => (n >= FIRST_SECURITY ? { ...roadmapIssue(n), body: 'Upgrade the package in `package.json` and `package-lock.json`.' } : roadmapIssue(n));
const onRoadmap =(r, n) => (r?.stages || []).some((s) => (s.items || []).some((x) => numbersOf(x).includes(n)));

async function setup(t, { first = FIRST_QUALITY } = {}) {
  let next = first;
  const fileIssue = async () => { const number = next++; return { number, url: `${REPO}/issues/${number}` }; };
  const { service, api } = makeService(t, { fileIssue, repoVisibility: async () => 'private' });
  const ws = service.workspace();
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const projectId = p.id;
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: REPO, issues: [5, 432, 433, 500, 501, 502].map(issueOf) }));
  const reportId = arch.saveReport(path.join(ws.root, 'architecture'), projectId, {
    date: '2026-10-20T10:00:00.000Z', head: null, branch: 'main', costUsd: 0, simulated: true,
    report: { summary: 'A small project.', areas: [], findings: [finding('a.txt'), finding('b.txt')] },
  }).id;
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  const roadmap = () => roadmaps.readRoadmap(ws.backlog, projectId);
  const prioritizeQuality = (findingIndex) => call('architecture:createIssue', { reportId, findingIndex, prioritize: true });
  return { api, ws, projectId, call, roadmap, prioritizeQuality };
}

function finding(file) {
  return { kind: 'god-file', title: `god-file in ${file}`, severity: 'high', files: [{ path: file }], evidence: `Evidence in ${file}`, refactor: `Split ${file}` };
}

// ---------- the setting ----------

test('#161 Settings: prioritizing goes through the Product Owner by default (prioritizeMode), the quick rule is the option', async (t) => {
  const { DEFAULT_SETTINGS } = require('@craftorio/engine/domains/workspace/settings');
  assert.equal(DEFAULT_SETTINGS.prioritizeMode, 'productOwner');
  const { api } = makeService(t);
  const saved = await api['settings:set']({ prioritizeMode: 'quick' });
  assert.equal((saved || (await api['settings:get']())).prioritizeMode, 'quick', 'the quick rule is kept when chosen');
});

// ---------- the queue (Quality tab) ----------

test('#161 Quality: Create issue and prioritize files the issue and queues it for the Product Owner, not on the roadmap', async (t) => {
  const w = await setup(t);
  const { filed } = await w.prioritizeQuality(0);
  assert.equal(filed.issue, FIRST_QUALITY, 'the issue is filed');
  assert.equal(filed.queued, true, 'the answer says it waits for the Product Owner');
  assert.equal(onRoadmap(w.roadmap(), FIRST_QUALITY), false, 'not placed in the roadmap');
  const queue = await w.call('refactor:prioritizedQueue');
  assert.equal(queue.count, 1);
  assert.deepEqual(queue.issues.map((i) => [Number(i.number), i.source]), [[FIRST_QUALITY, 'quality']]);
});

test('#161 Quality: two findings prioritized: the queue counts two, the roadmap still holds neither', async (t) => {
  const w = await setup(t);
  await w.prioritizeQuality(0);
  await w.prioritizeQuality(1);
  const queue = await w.call('refactor:prioritizedQueue');
  assert.equal(queue.count, 2);
  assert.deepEqual(queue.issues.map((i) => Number(i.number)).sort(), [432, 433]);
  assert.equal(onRoadmap(w.roadmap(), 432) || onRoadmap(w.roadmap(), 433), false);
});

test('#161 Settings quick rule: Create issue and prioritize places the issue as before, nothing queued', async (t) => {
  const w = await setup(t);
  await w.api['settings:set']({ prioritizeMode: 'quick' });
  const { filed } = await w.prioritizeQuality(0);
  assert.equal(!!filed.queued, false);
  assert.ok(filed.stage >= 1, 'placed in a stage');
  assert.equal(onRoadmap(w.roadmap(), FIRST_QUALITY), true);
  assert.equal((await w.call('refactor:prioritizedQueue')).count, 0);
});

// ---------- the cost, said before the turn ----------

test('#161 the queue view carries the PO turn\'s estimate for its n issues, before any turn runs', async (t) => {
  const w = await setup(t);
  await w.prioritizeQuality(0);
  await w.prioritizeQuality(1);
  const queue = await w.call('refactor:prioritizedQueue');
  assert.ok(queue.estimate && typeof queue.estimate === 'object', 'an estimate is shown first');
  assert.equal(queue.estimate.count, 2);
  assert.equal(onRoadmap(w.roadmap(), 432), false, 'reading the estimate plans nothing');
});

// ---------- Security tab: three dependency findings, planned by the PO as one item ----------

test('#161 Security: three dependency findings prioritized are queued, then planned by the Product Owner as one item on the Security workflow', async (t) => {
  const w = await setup(t, { first: FIRST_SECURITY });
  await w.call('security:run');
  const { findings } = await w.call('security:findings');
  const one = (name) => findings.find((f) => f.package === name);
  for (const name of ['lodash', 'axios', 'minimist']) {
    const out = await w.call('security:createIssue', { findingId: one(name).id, prioritize: true });
    assert.equal(out.filed.queued, true, `${name} waits for the Product Owner`);
  }
  const queue = await w.call('refactor:prioritizedQueue');
  assert.equal(queue.count, 3);
  assert.ok(queue.issues.every((i) => i.source === 'security'));
  assert.deepEqual(queue.issues.map((i) => Number(i.number)).sort(), [500, 501, 502]);
  assert.equal([500, 501, 502].some((n) => onRoadmap(w.roadmap(), n)), false, 'nothing placed before the plan');
  const { plan } = await w.call('refactor:planPrioritized');
  assert.equal(plan.groups.length, 1, 'one item: the three upgrades touch the same manifest');
  assert.deepEqual(numbersOf(plan.groups[0]).sort(), [500, 501, 502]);
  assert.match(plan.groups[0].workflow, /^security(\.ya?ml)?$/i);
  assert.ok(Number.isInteger(plan.groups[0].stage), 'placed in a stage');
});

test('#161 Settings quick rule (Security): two dependency findings prioritized land in the same stage', async (t) => {
  const w = await setup(t, { first: FIRST_SECURITY });
  await w.api['settings:set']({ prioritizeMode: 'quick' });
  await w.call('security:run');
  const { findings } = await w.call('security:findings');
  const one = (name) => findings.find((f) => f.package === name);
  await w.call('security:createIssue', { findingId: one('lodash').id, prioritize: true });
  await w.call('security:createIssue', { findingId: one('axios').id, prioritize: true });
  const r = w.roadmap();
  const at = (n) => r.stages.findIndex((s) => (s.items || []).some((x) => numbersOf(x).includes(n)));
  assert.ok(at(500) >= 0 && at(501) >= 0, 'both placed');
  assert.equal(at(501), at(500), 'package.json and the lock file are no clash between dependency findings');
});
