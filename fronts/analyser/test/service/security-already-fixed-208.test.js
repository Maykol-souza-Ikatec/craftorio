// #208: a prioritized Security package whose findings are all gone at a later scan (another stage's merge fixed them
// on main, e.g. a major upgrade whose lockfile brought the fixed version) is shown as fixed on the Security tab, and
// its planned roadmap item is marked done or skipped instead of starting. Through makeService (simulation only, as
// security-package-issue-170.test.js: security:run reads the recorded outputs of security-demo.js; a private
// repository, so the issues are the platform's, numbered from 500). Acceptance tests written before the code.
// Assumed contract (packages/engine/fronts/analyser/channels/security.js, domains/security/):
// - security:packages keeps a prioritized package whose findings are all fixed, marked `state: 'fixed'` (or
//   `fixed: true`), instead of dropping it; a package with an open finding is not marked fixed.
// - after the next scan (security:run, or the next read of security:packages), the roadmap item planned for that
//   package (status planned, no run) is finished: status `done` or `skipped`, never left planned to start.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const store = require('@craftorio/engine/domains/security/security-findings');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 500;
const REPO = 'https://github.com/acme/demo-app';

async function setup(t) {
  let next = FIRST_ISSUE;
  const hooks = {
    fileIssue: async () => { const number = next++; return { number, url: `${REPO}/issues/${number}` }; },
    repoVisibility: async () => 'private',
  };
  const { service, api } = makeService(t, hooks);
  const ws = service.workspace();
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const projectId = p.id;
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: REPO, issues: [5, 500, 501, 502, 503, 504].map(roadmapIssue) }));
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  await call('security:run');
  const findings = (await call('security:findings')).findings;
  const items = () => roadmaps.readRoadmap(ws.backlog, projectId).stages.flatMap((s) => s.items);
  return { ws, projectId, call, findings, items };
}

const holding = (packages, id) => packages.filter((p) => (p.findingIds || []).includes(id));
const itemOf = (s, number) => s.items().filter((x) => (x.issues || []).some((i) => String(i.number) === String(number)));
const isFixed = (pkg) => pkg?.state === 'fixed' || pkg?.fixed === true;

// a later scan of main no longer reports `ids` (every tool that reported them reports the rest as before), as the
// store records a scan: security-findings.js applyRun per tool
function scanWithout(s, ids) {
  const root = path.join(s.ws.root, 'security');
  const state = store.readState(root, s.projectId);
  const tools = [...new Set(ids.flatMap((id) => Object.keys(state.findings[id]?.reports || {})))];
  const stamp = new Date(Date.now() + 1000).toISOString();
  for (const toolId of tools) {
    const raws = Object.values(state.findings).filter((f) => f.reports?.[toolId] && !ids.includes(f.id)).map((f) => f.reports[toolId]);
    store.applyRun(state, { toolId, raws, runStamp: stamp });
  }
  store.writeState(root, s.projectId, state);
}

// two prioritized packages, as the roadmap of the issue's evidence: the major upgrade (cookie) and the non-major npm
// upgrades (axios, lodash, minimist), each its own issue and planned Security item
async function twoPackages(s) {
  const { packages } = await s.call('security:packages');
  const [cookie] = s.findings.filter((f) => f.package === 'cookie');
  const [axios] = s.findings.filter((f) => f.package === 'axios');
  const major = holding(packages, cookie.id)[0];
  const npm = holding(packages, axios.id)[0];
  const first = await s.call('security:createPackageIssue', { packageId: major.id, findingIds: major.findingIds });
  const second = await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  return { cookie, axios, npm, majorIssue: first.filed.issue, npmIssue: second.filed.issue };
}

test('#208 a prioritized package whose findings are all gone at the next scan is shown as fixed on security:packages', async (t) => {
  const s = await setup(t);
  const { npm, axios, cookie } = await twoPackages(s);
  scanWithout(s, npm.findingIds);
  await s.call('security:run', { toolIds: ['gitleaks'] });
  const { packages } = await s.call('security:packages');
  const fixed = holding(packages, axios.id);
  assert.equal(fixed.length, 1, `the fixed package stays on the tab: ${JSON.stringify(packages.map((p) => p.id))}`);
  assert.equal(isFixed(fixed[0]), true, `shown as fixed: ${JSON.stringify(fixed[0])}`);
  const open = holding(packages, cookie.id);
  assert.deepEqual(open.map(isFixed), [false], 'the package with its finding still reported is not fixed');
});

test('#208 the planned roadmap item of a package fixed on main is done or skipped instead of starting; the other stays planned', async (t) => {
  const s = await setup(t);
  const { npm, majorIssue, npmIssue } = await twoPackages(s);
  assert.deepEqual(itemOf(s, npmIssue).map((x) => x.status), ['planned'], 'planned before the scan');
  scanWithout(s, npm.findingIds);
  await s.call('security:run', { toolIds: ['gitleaks'] });
  await s.call('security:packages');
  const [item] = itemOf(s, npmIssue);
  assert.equal(['done', 'skipped'].includes(item?.status), true, `the item of the fixed package: ${JSON.stringify(item)}`);
  assert.equal(item?.runId ?? null, null, 'no run was started for it');
  assert.deepEqual(itemOf(s, majorIssue).map((x) => x.status), ['planned'], 'the package still reported stays planned');
});

test('#208 a package with only some of its findings gone is neither fixed nor taken off the roadmap', async (t) => {
  const s = await setup(t);
  const { npm, axios, npmIssue } = await twoPackages(s);
  scanWithout(s, [axios.id]);
  await s.call('security:run', { toolIds: ['gitleaks'] });
  const { packages } = await s.call('security:packages');
  const left = packages.filter((p) => npm.findingIds.some((id) => id !== axios.id && (p.findingIds || []).includes(id)));
  assert.equal(left.some(isFixed), false, JSON.stringify(left));
  assert.deepEqual(itemOf(s, npmIssue).map((x) => x.status), ['planned']);
});
