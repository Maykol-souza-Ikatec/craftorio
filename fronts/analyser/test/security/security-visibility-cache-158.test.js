// #158: the repository's visibility, through the Security tab's service (makeService; the host's repoVisibility
// stands in for gh/glab): a known visibility is cached with the project (projects.json `repoVisibility`) for an
// hour, read again once it expired or the project's repository changed; an unknown one is never saved on the
// project. And Create issue and prioritize on a finding whose local issue a sync renumbered plans the local issue
// at its new number, never the platform's issue that took the old one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const projects = require('@craftorio/engine/domains/project/projects');
const localBacklog = require('@craftorio/engine/domains/backlog/local-backlog');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';
const HOUR = 36e5;

async function setup(t, visibility) {
  const asked = [];
  const { service, api } = makeService(t, {
    fileIssue: async () => ({ number: 900, url: `${REPO}/issues/900` }),
    repoVisibility: async (p) => { asked.push(p.repo); return typeof visibility === 'function' ? visibility(p) : visibility; },
  });
  const ws = service.workspace();
  await api['settings:set']({ prioritizeMode: 'quick' }); // #161: these tests cover the quick rule, not the Product Owner's queue
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  fs.mkdirSync(ws.backlog, { recursive: true });
  const cache = (numbers, repo = REPO) => fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo, issues: numbers.map(roadmapIssue) }));
  cache([5, 500]);
  const call = (channel, more = {}) => api[channel]({ projectId: p.id, ...more });
  await call('security:run');
  const open = async () => (await call('security:findings')).findings.filter((f) => !f.filed && f.state !== 'accepted');
  // files the next unfiled finding (each group once)
  const fileNext = async (more = {}) => call('security:createIssue', { findingId: (await open())[0].id, ...more });
  const saved = () => projects.readProject(ws.projects, p.id)?.repoVisibility ?? null;
  return { api, ws, projectId: p.id, call, cache, asked, open, fileNext, saved };
}

test('#158 a known visibility is saved with the project, with its repository', async (t) => {
  const s = await setup(t, 'public');
  await s.fileNext();
  const saved = s.saved();
  assert.deepEqual({ value: saved?.value, repo: saved?.repo }, { value: 'public', repo: REPO });
  assert.equal(Number.isNaN(Date.parse(saved.at)), false);
});

test('#158 an unknown visibility is never saved on the project, and the finding still goes local', async (t) => {
  const s = await setup(t, null);
  const out = await s.fileNext();
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'local', visibility: 'unknown' });
  assert.equal(s.saved(), null);
});

test('#158 the cached visibility expires after an hour: it is read again', async (t) => {
  const s = await setup(t, 'private');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await s.fileNext();
  await s.fileNext();
  assert.equal(s.asked.length, 1, 'cached within the hour');
  t.mock.timers.tick(HOUR + 60e3);
  await s.fileNext();
  assert.equal(s.asked.length, 2, 'read again after an hour');
});

test('#158 a new repository on the project: its visibility is read again', async (t) => {
  const NEXT = 'https://github.com/acme/demo-app-2';
  const s = await setup(t, (p) => (p.repo === NEXT ? 'public' : 'private'));
  const first = await s.fileNext();
  assert.equal(first.filed.where, 'platform');
  await s.api['projects:update']({ id: s.projectId, patch: { repo: NEXT } });
  s.cache([5, 500], NEXT);
  const second = await s.fileNext();
  assert.deepEqual(s.asked, [REPO, NEXT]);
  assert.deepEqual({ where: second.filed.where, visibility: second.filed.visibility }, { where: 'local', visibility: 'public' });
});

test('#158 Create issue and prioritize after a sync renumbered the local issue plans it at its new number', async (t) => {
  const s = await setup(t, 'public');
  const [lodash] = (await s.open()).filter((f) => f.package === 'lodash');
  const out = await s.call('security:createIssue', { findingId: lodash.id });
  const was = out.filed.issue;
  // the platform got an issue with the same number; the sync moves the local one past it
  s.cache([5, 500, was]);
  const moved = localBacklog.renumberLocalIssues(s.ws.backlog, s.projectId, [5, 500, was]);
  const now = moved[was];
  assert.notEqual(now, was);
  const planned = await s.call('security:createIssue', { findingId: lodash.id, prioritize: true });
  assert.equal(planned.filed.issue, now);
  const roadmap = roadmaps.readRoadmap(s.ws.backlog, s.projectId);
  const numbers = roadmap.stages.flatMap((st) => st.items.flatMap((x) => x.issues.map((i) => Number(i.number))));
  assert.equal(numbers.includes(now), true, 'the local issue is planned');
  assert.equal(numbers.includes(was), false, 'never the platform\'s issue that took the old number');
});
