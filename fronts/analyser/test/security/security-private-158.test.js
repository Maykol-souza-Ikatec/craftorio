// #158: a security finding of a public repository is never filed as a public issue. Acceptance tests, written
// before the code, through makeService (simulation only: security:run reads the recorded outputs of
// security-demo.js; the project is a scratch git repository with a package-lock.json, the GitHub repository
// https://github.com/acme/demo-app and a synced backlog; lodash has 2 findings in one group).
// Contract:
// 1. host hook `repoVisibility(project)` (makeService(t, { fileIssue, repoVisibility }), on ctx.host as fileIssue)
//    resolves 'public' | 'private' | 'internal' | null. null, a throw or no hook = unknown, treated as public. The
//    answer is cached with the project: two security:createIssue calls on one project call the hook once.
// 2. security:createIssue answers `filed` with `where: 'local' | 'advisory' | 'platform'` and `visibility:
//    'public' | 'private' | 'internal' | 'unknown'` (the why); security:findings gives each filed finding the same
//    `where` / `visibility` in its `filed`.
// 3. public / unknown: host.fileIssue is never called; the issue is in the project's local backlog
//    (<ws.backlog>/<projectId>.local-issues.json, local-backlog.js readLocalIssues) labelled `security`;
//    `filed.issue` is its local number, `filed.issueUrl` null. With `prioritize` the local issue is planned on the
//    roadmap in a "Security" stage.
// 4. private: host.fileIssue is called once, `where: 'platform'` (as before #158).
// 5. advisory: security:createIssue({ projectId, findingId, advisory: true }) on a GitHub repository calls the
//    host hook `fileSecurityAdvisory(draft)` (→ { url, id }); the draft names the package and its CVE ids; the
//    answer has `where: 'advisory'` and `filed.advisoryUrl`; no fileIssue call, no local issue. When the hook
//    rejects (no permission: 'HTTP 403: Resource not accessible by integration') the call rejects with a client
//    error (status 400) and the finding stays unfiled.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const localBacklog = require('@craftorio/engine/domains/backlog/local-backlog');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 500;
const REPO = 'https://github.com/acme/demo-app';
const ADVISORY_URL = `${REPO}/security/advisories/GHSA-abcd-efgh-ijkl`;

// `visibility`: the repoVisibility hook (undefined: no hook); `advisory`: the fileSecurityAdvisory hook
async function setup(t, { visibility, advisory } = {}) {
  const drafts = [];
  const visibilityCalls = [];
  const advisoryDrafts = [];
  let next = FIRST_ISSUE;
  const hooks = {
    fileIssue: async (draft) => {
      drafts.push(draft);
      const number = next++;
      return { number, url: `${REPO}/issues/${number}` };
    },
  };
  if (visibility !== undefined) hooks.repoVisibility = async (project) => { visibilityCalls.push(project); return typeof visibility === 'function' ? visibility(project) : visibility; };
  if (advisory) hooks.fileSecurityAdvisory = async (draft) => { advisoryDrafts.push(draft); return advisory(draft); };
  const { service, api } = makeService(t, hooks);
  const ws = service.workspace();
  await api['settings:set']({ prioritizeMode: 'quick' }); // #161: these tests cover the quick rule, not the Product Owner's queue
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const projectId = p.id;
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: REPO, issues: [5, 500, 501, 502].map(roadmapIssue) }));
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  const localIssues = () => localBacklog.readLocalIssues(ws.backlog, projectId) || [];
  await call('security:run');
  const findingsOf = async (name) => (await call('security:findings')).findings.filter((f) => f.package === name);
  return { ws, projectId, call, drafts, visibilityCalls, advisoryDrafts, localIssues, findingsOf };
}

const labelNames = (issue) => (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));

test('#158 a public repository: the finding becomes a local issue labelled security, never sent to the platform', async (t) => {
  const s = await setup(t, { visibility: 'public' });
  const lodash = await s.findingsOf('lodash');
  const out = await s.call('security:createIssue', { findingId: lodash[0].id });
  assert.equal(s.drafts.length, 0, 'host.fileIssue is never called');
  assert.equal(out.filed.where, 'local');
  assert.equal(out.filed.visibility, 'public');
  assert.equal(out.filed.issueUrl, null);
  const local = s.localIssues();
  assert.equal(local.length, 1, 'one local issue for the lodash group');
  assert.equal(out.filed.issue, local[0].number);
  assert.ok(labelNames(local[0]).includes('security'), 'labelled security');
  assert.match(local[0].title, /lodash/);
  const view = await s.findingsOf('lodash');
  assert.deepEqual(view.map((f) => [f.filed?.issue, f.filed?.where, f.filed?.visibility]), [[local[0].number, 'local', 'public'], [local[0].number, 'local', 'public']]);
});

test('#158 an unknown visibility (null) counts as public: a local issue', async (t) => {
  const s = await setup(t, { visibility: null });
  const [axios] = await s.findingsOf('axios');
  const out = await s.call('security:createIssue', { findingId: axios.id });
  assert.equal(s.drafts.length, 0);
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'local', visibility: 'unknown' });
  assert.equal(s.localIssues().length, 1);
});

test('#158 a repoVisibility hook that throws counts as unknown: a local issue', async (t) => {
  const s = await setup(t, { visibility: () => { throw new Error('gh: not logged in'); } });
  const [axios] = await s.findingsOf('axios');
  const out = await s.call('security:createIssue', { findingId: axios.id });
  assert.equal(s.visibilityCalls.length, 1, 'the hook was asked');
  assert.equal(s.drafts.length, 0);
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'local', visibility: 'unknown' });
  assert.equal(s.localIssues().length, 1);
});

test('#158 no repoVisibility hook counts as unknown: a local issue', async (t) => {
  const s = await setup(t);
  const [axios] = await s.findingsOf('axios');
  const out = await s.call('security:createIssue', { findingId: axios.id });
  assert.equal(s.drafts.length, 0);
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'local', visibility: 'unknown' });
  assert.equal(s.localIssues().length, 1);
});

test('#158 the visibility is cached with the project: two issues filed, the hook asked once', async (t) => {
  const s = await setup(t, { visibility: 'public' });
  const [lodash] = await s.findingsOf('lodash');
  const [axios] = await s.findingsOf('axios');
  await s.call('security:createIssue', { findingId: lodash.id });
  await s.call('security:createIssue', { findingId: axios.id });
  assert.equal(s.visibilityCalls.length, 1);
  assert.equal(s.localIssues().length, 2);
});

test('#158 Create issue and prioritize on a public repository plans the local issue in a Security stage', async (t) => {
  const s = await setup(t, { visibility: 'public' });
  const [axios] = await s.findingsOf('axios');
  const out = await s.call('security:createIssue', { findingId: axios.id, prioritize: true });
  assert.equal(out.filed.where, 'local');
  assert.equal(s.drafts.length, 0);
  const [local] = s.localIssues();
  assert.ok(local, 'the local issue exists');
  assert.equal(out.filed.issue, local.number);
  assert.ok(out.filed.stage >= 1, 'planned on the roadmap');
  const roadmap = roadmaps.readRoadmap(s.ws.backlog, s.projectId);
  const stage = roadmap.stages.find((st) => st.items.some((x) => x.issues.some((i) => Number(i.number) === local.number)));
  assert.equal(stage?.name, 'Security');
});

test('#158 a private repository: the regular platform issue, where platform', async (t) => {
  const s = await setup(t, { visibility: 'private' });
  const lodash = await s.findingsOf('lodash');
  const out = await s.call('security:createIssue', { findingId: lodash[0].id });
  assert.equal(s.drafts.length, 1, 'host.fileIssue called once');
  assert.equal(out.filed.issue, FIRST_ISSUE);
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'platform', visibility: 'private' });
  assert.equal(s.localIssues().length, 0, 'no local issue');
  const view = await s.findingsOf('lodash');
  assert.deepEqual(view.map((f) => [f.filed?.where, f.filed?.visibility]), [['platform', 'private'], ['platform', 'private']]);
});

test('#158 advisory: a private security advisory draft with the finding\'s details, no issue anywhere', async (t) => {
  const s = await setup(t, { visibility: 'public', advisory: async () => ({ url: ADVISORY_URL, id: 'GHSA-abcd-efgh-ijkl' }) });
  const lodash = await s.findingsOf('lodash');
  const out = await s.call('security:createIssue', { findingId: lodash[0].id, advisory: true });
  assert.equal(s.advisoryDrafts.length, 1, 'fileSecurityAdvisory called once');
  const draft = JSON.stringify(s.advisoryDrafts[0]);
  assert.match(draft, /lodash/);
  assert.match(draft, /CVE-2021-23337/);
  assert.match(draft, /CVE-2020-28500/);
  assert.equal(out.filed.where, 'advisory');
  assert.equal(out.filed.advisoryUrl, ADVISORY_URL);
  assert.equal(s.drafts.length, 0, 'no platform issue');
  assert.equal(s.localIssues().length, 0, 'no local issue');
  const view = await s.findingsOf('lodash');
  assert.deepEqual(view.map((f) => f.filed?.where), ['advisory', 'advisory']);
});

test('#158 advisory without the permission: a client error, the finding stays unfiled', async (t) => {
  const s = await setup(t, { visibility: 'public', advisory: async () => { throw new Error('HTTP 403: Resource not accessible by integration'); } });
  const [axios] = await s.findingsOf('axios');
  await assert.rejects(() => s.call('security:createIssue', { findingId: axios.id, advisory: true }), (e) => e.status === 400);
  assert.equal(s.advisoryDrafts.length, 1, 'the advisory was attempted');
  assert.equal(s.drafts.length, 0);
  assert.equal(s.localIssues().length, 0);
  const [after] = await s.findingsOf('axios');
  assert.equal(after.filed, null, 'still unfiled');
});
