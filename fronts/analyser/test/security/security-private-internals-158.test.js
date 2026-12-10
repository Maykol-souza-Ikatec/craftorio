// #158 internals (the developer's own tests, next to the acceptance tests of security-private-158.test.js): a local
// security issue the sync renumbered stays its finding's; a synced backlog of another repository keeps the issue
// local; the advisory's ecosystem of a platform alert; the one predicate of a private security issue (readBacklog's
// `privateSecurity`, fileLocalIssues); the platforms' visibility names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const backlog = require('@craftorio/engine/domains/backlog/backlog');
const localBacklog = require('@craftorio/engine/domains/backlog/local-backlog');
const { isPrivateSecurityIssue } = require('@craftorio/engine/domains/backlog/issues');
const securityIssue = require('@craftorio/engine/domains/security/security-issue');
const { knownVisibility, REPO_VISIBILITIES } = require('@craftorio/shared/platforms');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';

async function setup(t, { visibility, syncedRepo = REPO }) {
  const drafts = [];
  const { service, api } = makeService(t, {
    fileIssue: async (draft) => { drafts.push(draft); return { number: 900, url: `${REPO}/issues/900` }; },
    repoVisibility: async () => visibility,
  });
  const ws = service.workspace();
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  fs.mkdirSync(ws.backlog, { recursive: true });
  const cache = (numbers) => fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: syncedRepo, issues: numbers.map(roadmapIssue) }));
  cache([5, 500]);
  const call = (channel, more = {}) => api[channel]({ projectId: p.id, ...more });
  await call('security:run');
  const lodash = async () => (await call('security:findings')).findings.filter((f) => f.package === 'lodash');
  return { ws, projectId: p.id, call, drafts, cache, lodash };
}

test('#158 a local security issue the sync renumbered: its finding reads the issue at its new number', async (t) => {
  const s = await setup(t, { visibility: 'public' });
  const [first] = await s.lodash();
  const out = await s.call('security:createIssue', { findingId: first.id });
  const was = out.filed.issue;
  // someone opens the platform's issue with the same number; the next sync moves the local one past it
  s.cache([5, 500, was]);
  const moved = localBacklog.renumberLocalIssues(s.ws.backlog, s.projectId, [5, 500, was]);
  assert.equal(moved[was], was + 1);
  const view = await s.lodash();
  assert.deepEqual(view.map((f) => f.filed.issue), [was + 1, was + 1], 'the finding follows its local issue, not the platform\'s');
  assert.ok(view.every((f) => f.state !== 'fixed'));
});

test('#158 a synced backlog of another repository: a private project still files a local issue', async (t) => {
  const s = await setup(t, { visibility: 'private', syncedRepo: 'https://github.com/acme/old-public' });
  const [first] = await s.lodash();
  const out = await s.call('security:createIssue', { findingId: first.id });
  assert.equal(s.drafts.length, 0, 'nothing filed on the old repository');
  assert.deepEqual({ where: out.filed.where, visibility: out.filed.visibility }, { where: 'local', visibility: 'unknown' });
});

test('#158 the advisory keeps an ecosystem the platform\'s alerts already name GitHub\'s way', () => {
  const finding = (ecosystem) => ({ kind: 'dependency', package: 'x', version: '1.0.0', fixedIn: '1.0.1', ecosystem, severity: 'high', ids: [], tools: ['platform-alerts'] });
  const ecosystemOf = (e) => securityIssue.advisoryOf([finding(e)]).vulnerabilities[0].package.ecosystem;
  assert.deepEqual(['pip', 'actions', 'composer', 'PyPI', 'crates.io', 'weird'].map(ecosystemOf), ['pip', 'actions', 'composer', 'pip', 'rust', 'other']);
});

test('#158 one predicate: a local issue labelled security is private; readBacklog marks it, fileLocalIssues skips it', async (t) => {
  assert.equal(isPrivateSecurityIssue({ url: null, labels: [{ name: 'Security' }] }), true);
  assert.equal(isPrivateSecurityIssue({ url: `${REPO}/issues/1`, labels: ['security'] }), false);
  assert.equal(isPrivateSecurityIssue({ url: null, labels: ['bug'] }), false);
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || require('os').tmpdir(), 'sec158-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  localBacklog.createLocalIssue(dir, 'demo', { title: 'Security: upgrade lodash', labels: ['security'] });
  localBacklog.createLocalIssue(dir, 'demo', { title: 'A regular one' });
  const read = backlog.readBacklog(dir, 'demo').issues;
  const marked = Object.fromEntries(read.map((i) => [i.title, !!i.privateSecurity]));
  assert.deepEqual(marked, { 'Security: upgrade lodash': true, 'A regular one': false });
  const out = await localBacklog.fileLocalIssues({ dir, projectId: 'demo', platform: 'github', repo: REPO, preview: true });
  assert.deepEqual(out.issues.map((i) => i.title), ['A regular one']);
});

test('#158 the platforms\' visibility names: known ones in lower case, anything else null', () => {
  assert.deepEqual([...REPO_VISIBILITIES], ['internal', 'private', 'public']);
  assert.deepEqual(['PUBLIC', 'private', 'Internal', 'secret', null, 3].map(knownVisibility), ['public', 'private', 'internal', null, null, null]);
});
