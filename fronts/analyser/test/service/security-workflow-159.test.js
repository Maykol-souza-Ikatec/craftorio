// #159: the Security tab plans its findings on workflows/security.yaml, through makeService (simulation only:
// the recorded outputs of security-demo.js; the host's fileIssue stands in for gh/glab; a private repository,
// so the issues go to the platform as in security-154.test.js). Acceptance tests written before the code.
// Contract:
// - security:createIssue with `prioritize` plans the group's issue on `security.yaml` (no longer the project's
//   Fix workflow): the roadmap item's `inputs` carry the finding's data (security-workflow.js runInputsOf:
//   tool, kind, package, fixed_version, rule, file, group, major, findings), one item for the group.
// (#170 removed security:fixAllWithoutMajor: packages replace it, security-package-issue-170.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 500;
const REPO = 'https://github.com/acme/demo-app';

async function setup(t) {
  let next = FIRST_ISSUE;
  const fileIssue = async () => {
    const number = next++;
    return { number, url: `${REPO}/issues/${number}` };
  };
  const { service, api } = makeService(t, { fileIssue, repoVisibility: async () => 'private' });
  const ws = service.workspace();
  await api['settings:set']({ prioritizeMode: 'quick' }); // #161: these tests cover the quick rule, not the Product Owner's queue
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

