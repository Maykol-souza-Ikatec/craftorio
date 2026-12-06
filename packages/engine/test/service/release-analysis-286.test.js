// #286 the release analysis through the service, and the release flow detected at import. Acceptance tests written
// before the code (the channels and the import step do not exist yet).
// Contract assumed by these tests:
// - releases:analysis({ projectId }) → analyzeReleaseProcess of the project's folder (packages/engine/domains/releases/
//   release-analysis.js): { flow, pieces, findings }. Read-only: the folder's git status and HEAD, the project's backlog
//   (backlog:get) unchanged, no issue filed. Offline: answers when the platform reader (the host's readPrJson) throws.
// - releases:apply-suggestion({ projectId, finding }) (`finding` the finding's id) files ONE issue in the project's
//   backlog labelled `type:ci` (packages/shared/issue-types.js typeLabel('ci')) titled the finding's suggestion.title →
//   { issue }; an unknown finding id rejects naming it. ({ projectId, flow }) ("change flow") files one `type:ci` issue
//   whose body names the flow's template (e.g. rc-stable); an unknown flow rejects naming it.
// - projects:create({ name, folder }) on a repository tagged v1.0.0-rc.1, v1.0.0 and no release workflow given: the
//   project's release flow is rc-stable (release-overview.js flowOf → 'rc_stable'); a release variant given is kept.
//   Applying the same finding again files nothing new: it answers the issue already filed (same number).
//   With a repository (simulation): the issue goes through the simulated gh into the synced backlog, labelled type:ci.
// - an import by clone (onboarding:start, projects.js startClone) sets the detected flow once cloned.
// Most Apply tests use a project with no repository (repo: null), so the issue is a local one (#35).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { makeService } = require('./helpers');
const { flowOf } = require('../../domains/releases/release-overview');
const { typeLabel } = require('@craftorio/shared/issue-types');

const TAG_WORKFLOW = `name: release
on:
  push:
    tags: ['v*']
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm run build
`;

function setProject(ws, id, patch) {
  const file = path.join(ws.projects, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...patch }));
}

const readProjectJson = (ws, id) => JSON.parse(fs.readFileSync(path.join(ws.projects, `${id}.json`), 'utf8'));

function channel(api, name) {
  assert.equal(typeof api[name], 'function', `the service has the channel ${name}`);
  return api[name];
}

const issuesOf = async (api, projectId) => (await api['backlog:get']({ projectId }))?.issues || [];
const labelsOf = (issue) => (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));

// a repository with a GitHub tag workflow (optional) and the given tags, one commit per tag
function taggedRepo(t, tags, { workflow = true } = {}) {
  const f = fixture(t, 'canonical');
  if (!f) return null;
  if (workflow) {
    fs.mkdirSync(path.join(f.repo, '.github', 'workflows'), { recursive: true });
    commit(f.repo, '.github/workflows/release.yml', TAG_WORKFLOW, 'ci: release on tags');
  }
  tags.forEach((tag, i) => {
    commit(f.repo, `f${i}.txt`, `${i}\n`, `change ${i}`);
    git(f.repo, 'tag', tag);
  });
  return f;
}

async function project(t, tags, { reader = null, workflow = true, patch = null } = {}) {
  const f = taggedRepo(t, tags, { workflow });
  if (!f) return null;
  const { service, api } = makeService(t, reader ? { readPrJson: reader } : {});
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'analysed', folder: f.repo });
  if (patch) setProject(ws, p.id, patch);
  return { f, ws, api, id: p.id };
}

test('#286 releases:analysis answers the project\'s flow and pieces from its folder', async (t) => {
  const s = await project(t, ['v1.0.0-rc.1', 'v1.0.0']);
  if (!s) return t.skip('no canonical path spelling on this machine');
  const a = await channel(s.api, 'releases:analysis')({ projectId: s.id });
  assert.equal(a.flow, 'rc-stable');
  assert.equal(a.pieces.ci, 'github');
  assert.equal(a.pieces.ciOnTag, true);
  assert.ok(Array.isArray(a.findings));
});

test('#286 releases:analysis is read-only: the folder\'s git status and HEAD, and the backlog, unchanged', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const status = git(s.f.repo, 'status', '--porcelain', '--untracked-files=all');
  const head = git(s.f.repo, 'rev-parse', 'HEAD');
  const backlog = JSON.stringify(await issuesOf(s.api, s.id));
  const a = await channel(s.api, 'releases:analysis')({ projectId: s.id });
  assert.equal(a.flow, 'manual');
  assert.equal(git(s.f.repo, 'status', '--porcelain', '--untracked-files=all'), status);
  assert.equal(git(s.f.repo, 'rev-parse', 'HEAD'), head);
  assert.equal(JSON.stringify(await issuesOf(s.api, s.id)), backlog, 'no issue filed');
});

test('#286 releases:analysis works offline: the platform reader throws, the files answer', async (t) => {
  const reader = async () => { throw new Error('gh: could not connect'); };
  const s = await project(t, ['v1.0.0-rc.1', 'v1.0.0'], { reader, patch: { repo: 'https://github.com/o/analysed', platform: 'github' } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const a = await channel(s.api, 'releases:analysis')({ projectId: s.id });
  assert.equal(a.flow, 'rc-stable');
  assert.equal(a.pieces.ci, 'github');
});

test('#286 Apply files one type:ci issue titled the finding\'s suggested change', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const a = await channel(s.api, 'releases:analysis')({ projectId: s.id });
  const finding = a.findings.find((f) => f.id === 'no-tag-build');
  assert.ok(finding, `no-tag-build in ${JSON.stringify(a.findings.map((f) => f.id))}`);
  const before = await issuesOf(s.api, s.id);
  const { issue } = await channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, finding: 'no-tag-build' });
  assert.equal(issue.title, finding.suggestion.title);
  assert.ok(labelsOf(issue).includes(typeLabel('ci')), JSON.stringify(issue.labels));
  const after = await issuesOf(s.api, s.id);
  assert.equal(after.length, before.length + 1, 'one issue filed');
  const filed = after.filter((i) => i.title === finding.suggestion.title);
  assert.equal(filed.length, 1);
  assert.ok(labelsOf(filed[0]).includes('type:ci'), JSON.stringify(filed[0].labels));
});

test('#286 Apply on a project with a repository (simulated CLI): the issue lands in the synced backlog labelled type:ci', async (t) => {
  // a GitHub repository: in a simulation the issue goes through the simulated gh (simulatedExec), into the synced backlog
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: 'https://github.com/o/analysed', platform: 'github' } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  // the backlog a previous sync left (no gh here): the simulated gh files into it
  fs.mkdirSync(s.ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(s.ws.backlog, `${s.id}.json`), JSON.stringify({ repo: 'https://github.com/o/analysed', platform: 'github', syncedAt: '2026-12-05T00:00:00.000Z', issues: [] }));
  const a = await channel(s.api, 'releases:analysis')({ projectId: s.id });
  const finding = a.findings.find((f) => f.id === 'no-tag-build');
  assert.ok(finding, `no-tag-build in ${JSON.stringify(a.findings.map((f) => f.id))}`);
  const before = (await issuesOf(s.api, s.id)).length;
  const { issue } = await channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, finding: 'no-tag-build' });
  assert.equal(issue.title, finding.suggestion.title);
  const after = await issuesOf(s.api, s.id);
  assert.equal(after.length, before + 1, 'one issue in the synced backlog');
  const filed = after.filter((i) => i.title === finding.suggestion.title);
  assert.equal(filed.length, 1);
  assert.ok(labelsOf(filed[0]).includes('type:ci'), JSON.stringify(filed[0].labels));
});

test('#286 Apply twice on the same finding files one issue (the second answers the issue already filed)', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const apply = channel(s.api, 'releases:apply-suggestion');
  const before = (await issuesOf(s.api, s.id)).length;
  const first = (await apply({ projectId: s.id, finding: 'no-tag-build' })).issue;
  const second = (await apply({ projectId: s.id, finding: 'no-tag-build' })).issue;
  assert.equal((await issuesOf(s.api, s.id)).length, before + 1, 'still one issue');
  assert.equal(second.number, first.number);
});

test('#286 releases:analysis marks a finding already applied with the issue it filed (filed), the others without', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const analysis = channel(s.api, 'releases:analysis');
  const fresh = await analysis({ projectId: s.id });
  assert.deepEqual(fresh.findings.filter((f) => f.filed).map((f) => f.id), [], 'nothing filed before Apply');
  const { issue } = await channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, finding: 'no-tag-build' });
  const again = await analysis({ projectId: s.id });
  const applied = again.findings.find((f) => f.id === 'no-tag-build');
  assert.equal(applied.filed?.number, issue.number);
  assert.deepEqual(again.findings.filter((f) => f.filed).map((f) => f.id), ['no-tag-build'], 'only the applied finding');
});

test('#286 Apply of an unknown finding is refused, and files nothing', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const before = (await issuesOf(s.api, s.id)).length;
  await assert.rejects(channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, finding: 'no-such-finding' }), /no-such-finding/);
  assert.equal((await issuesOf(s.api, s.id)).length, before);
});

test('#286 change flow files one type:ci issue naming the rc-stable template', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const before = (await issuesOf(s.api, s.id)).length;
  const { issue } = await channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, flow: 'rc-stable' });
  assert.ok(labelsOf(issue).includes('type:ci'), JSON.stringify(issue.labels));
  assert.ok(String(issue.body).includes('rc-stable'), issue.body);
  const after = await issuesOf(s.api, s.id);
  assert.equal(after.length, before + 1, 'one issue filed');
});

test('#286 change flow to an unknown flow is refused', async (t) => {
  const s = await project(t, ['v1.0.0'], { workflow: false, patch: { repo: null } });
  if (!s) return t.skip('no canonical path spelling on this machine');
  await assert.rejects(channel(s.api, 'releases:apply-suggestion')({ projectId: s.id, flow: 'weekly' }), /weekly/);
});

test('#286 import of a repository with rc tags and no release flow given: the project\'s release flow is rc-stable', async (t) => {
  const s = await project(t, ['v1.0.0-rc.1', 'v1.0.0']);
  if (!s) return t.skip('no canonical path spelling on this machine');
  assert.equal(flowOf(readProjectJson(s.ws, s.id)), 'rc_stable');
  const listed = (await s.api['projects:list']()).find((p) => p.id === s.id);
  assert.equal(flowOf(listed), 'rc_stable');
});

test('#286 import by clone (the wizard\'s onboarding:start) of a repository with rc tags: the release flow is rc-stable once cloned', { timeout: 60000 }, async (t) => {
  const f = taggedRepo(t, ['v1.0.0-rc.1', 'v1.0.0']);
  if (!f) return t.skip('no canonical path spelling on this machine');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const s = await api['onboarding:start']({ name: 'cloned', repo: f.repo });
  let last;
  for (let i = 0; i < 600; i++) {
    last = await api['onboarding:status']({ projectId: s.projectId });
    if (last.status === 'ready' || last.status === 'failed') break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(last.status, 'ready', `the clone ends ready: ${JSON.stringify(last.status)}`);
  assert.equal(flowOf(readProjectJson(ws, s.projectId)), 'rc_stable');
});

test('#286 import naming a release variant keeps it (train), whatever the tags', async (t) => {
  const f = taggedRepo(t, ['v1.0.0-rc.1', 'v1.0.0']);
  if (!f) return t.skip('no canonical path spelling on this machine');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'chosen', folder: f.repo, workflows: [{ name: 'release', origin: 'bundled', variant: 'train' }] });
  assert.equal(flowOf(readProjectJson(ws, p.id)), 'train');
});
