// #159: the Security tab plans its findings on workflows/security.yaml, through makeService (simulation only:
// the recorded outputs of security-demo.js; the host's fileIssue stands in for gh/glab; a private repository,
// so the issues go to the platform as in security-154.test.js). Acceptance tests written before the code.
// Contract:
// - security:createIssue with `prioritize` plans the group's issue on `security.yaml` (no longer the project's
//   Fix workflow): the roadmap item's `inputs` carry the finding's data (security-workflow.js runInputsOf:
//   tool, kind, package, fixed_version, rule, file, group, major, findings), one item for the group.
// - security:fixAllWithoutMajor { projectId } (method fixAllSecurityWithoutMajor): ONE roadmap item on
//   `security.yaml` for every open finding whose fix is not a major upgrade (security-workflow.js withoutMajor),
//   its inputs.findings their ids; a major upgrade is left out. Result { ids, stage, issues }.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 500;
const REPO = 'https://github.com/acme/demo-app';

const ADVISORY_URL = `${REPO}/security/advisories/GHSA-abcd-efgh-ijkl`;

// `advisory`: also give the host a fileSecurityAdvisory hook (#158), as security-private-158.test.js does
async function setup(t, { advisory = false } = {}) {
  let next = FIRST_ISSUE;
  const fileIssue = async () => {
    const number = next++;
    return { number, url: `${REPO}/issues/${number}` };
  };
  const hooks = { fileIssue, repoVisibility: async () => 'private' };
  if (advisory) hooks.fileSecurityAdvisory = async () => ({ url: ADVISORY_URL, id: 'GHSA-abcd-efgh-ijkl' });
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
  return { service, api, call, findings, items };
}

const byPackage = (list, name) => list.filter((f) => f.package === name);
const nonMajor = (list) => list.filter((f) => f.kind === 'dependency' && f.fixedIn && f.major === false && (f.state === 'new' || f.state === 'known'));

test('#159 Create issue and prioritize plans the issue on security.yaml with the finding\'s data as inputs', async (t) => {
  const { call, findings, items } = await setup(t);
  const [axios] = byPackage(findings, 'axios');
  await call('security:createIssue', { findingId: axios.id, prioritize: true });
  const planned = items();
  assert.equal(planned.length, 1);
  assert.equal(planned[0].workflow, 'security.yaml');
  const { inputs } = planned[0];
  assert.deepEqual(
    { tool: inputs.tool, kind: inputs.kind, package: inputs.package, fixed_version: inputs.fixed_version, group: inputs.group, major: inputs.major },
    { tool: 'npm-audit', kind: 'dependency', package: 'axios', fixed_version: '0.21.2', group: axios.group, major: false },
  );
  assert.deepEqual(inputs.findings, [axios.id]);
});

test('#159 Create issue and prioritize: the findings one upgrade fixes are one item, one run', async (t) => {
  const { call, findings, items } = await setup(t);
  const lodash = byPackage(findings, 'lodash');
  await call('security:createIssue', { findingId: lodash[0].id, prioritize: true });
  const planned = items();
  assert.equal(planned.length, 1);
  assert.deepEqual([...planned[0].inputs.findings].sort(), lodash.map((f) => f.id).sort());
});

test('#159 Create issue and prioritize: a secret is planned with its kind and file', async (t) => {
  const { call, findings, items } = await setup(t);
  const secret = findings.find((f) => f.kind === 'secret');
  await call('security:createIssue', { findingId: secret.id, prioritize: true });
  const [item] = items();
  assert.equal(item.workflow, 'security.yaml');
  assert.deepEqual([item.inputs.kind, item.inputs.file], ['secret', 'config/payments.js']);
});

test('#159 security:fixAllWithoutMajor declares its schema', (t) => {
  const { service } = makeService(t);
  const entry = service.manifest.find((e) => e.channel === 'security:fixAllWithoutMajor');
  assert.ok(entry, 'the channel exists');
  assert.ok(entry.schema?.params && entry.schema?.result);
});

test('#159 Fix all without a major upgrade plans ONE item on security.yaml with every non-major finding', async (t) => {
  const { call, findings, items } = await setup(t);
  const expected = nonMajor(findings).map((f) => f.id).sort();
  assert.equal(expected.length, 4, 'axios, lodash x2, minimist');
  const out = await call('security:fixAllWithoutMajor');
  assert.deepEqual([...out.ids].sort(), expected);
  const planned = items();
  assert.equal(planned.length, 1, 'one roadmap item');
  assert.equal(planned[0].workflow, 'security.yaml');
  assert.deepEqual([...planned[0].inputs.findings].sort(), expected);
  assert.equal(planned[0].inputs.major, false);
});

test('#159 Fix all without a major upgrade leaves the major upgrade, the secret and the code finding out', async (t) => {
  const { call, findings, items } = await setup(t);
  await call('security:fixAllWithoutMajor');
  const ids = items()[0].inputs.findings;
  const [cookie] = byPackage(findings, 'cookie');
  assert.equal(ids.includes(cookie.id), false, 'cookie needs a major upgrade');
  for (const f of findings.filter((x) => x.kind !== 'dependency')) assert.equal(ids.includes(f.id), false, f.kind);
});

test('#159 Fix all without a major upgrade marks the findings filed, so the tab shows where they went', async (t) => {
  const { call, findings } = await setup(t);
  await call('security:fixAllWithoutMajor');
  const after = (await call('security:findings')).findings;
  for (const f of nonMajor(findings)) assert.ok(after.find((x) => x.id === f.id).filed?.issue, `${f.package} filed`);
  assert.equal(byPackage(after, 'cookie')[0].filed, null);
});

test('#159 Fix all without a major upgrade leaves out a group Create issue and prioritize already planned', async (t) => {
  const { call, findings, items } = await setup(t);
  const [axios] = byPackage(findings, 'axios');
  await call('security:createIssue', { findingId: axios.id, prioritize: true });
  const out = await call('security:fixAllWithoutMajor');
  assert.equal(out.ids.includes(axios.id), false, 'axios is already on the roadmap');
  const expected = nonMajor(findings).filter((f) => f.package !== 'axios').map((f) => f.id).sort();
  assert.deepEqual([...out.ids].sort(), expected);
  const planned = items();
  assert.equal(planned.length, 2, 'the prioritized item and the Fix all item');
  const withAxios = planned.filter((x) => (x.inputs.findings || []).includes(axios.id));
  assert.equal(withAxios.length, 1, 'axios planned once');
});

test('#159 Fix all without a major upgrade keeps a group\'s security advisory in the store', async (t) => {
  const { call, findings } = await setup(t, { advisory: true });
  const lodash = byPackage(findings, 'lodash');
  const filed = await call('security:createIssue', { findingId: lodash[0].id, advisory: true });
  assert.equal(filed.filed.advisoryUrl, ADVISORY_URL);
  await call('security:fixAllWithoutMajor');
  const after = byPackage((await call('security:findings')).findings, 'lodash');
  assert.deepEqual(after.map((f) => f.filed?.advisoryUrl || null), [ADVISORY_URL, ADVISORY_URL], 'the advisory is not lost');
});
