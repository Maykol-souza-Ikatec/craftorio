// #274 releases:overview on a real repository with release tags and no Craftorio history: every release tag is
// listed (imported, no runs/cost/tests), enriched by the platform's releases when its CLI answers (the host's reader
// here; read again only on a Refresh within the throttle), the tags alone when it fails (saying why); the version
// suggested is the one after the newest tag; nothing imported is written into the Craftorio history. A fork's list
// is its upstream's and no release run starts there; a version whose tag exists is refused before a run starts.
// packages/engine/service/areas/releases.js (refreshImport, mergedHistory, startRelease).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { makeService } = require('./helpers');

function setProject(ws, id, patch) {
  const file = path.join(ws.projects, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...patch }));
}

async function taggedProject(t, reader) {
  const f = fixture(t, 'canonical');
  if (!f) return null;
  git(f.repo, 'tag', 'v1.0.0');
  commit(f.repo, 'b.txt', 'b\n', 'two');
  git(f.repo, 'tag', 'v1.1.0');
  commit(f.repo, 'c.txt', 'c\n', 'three');
  git(f.repo, 'tag', 'v1.2.0');
  const { service, api } = makeService(t, reader ? { readPrJson: reader } : {});
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'tagged', folder: f.repo });
  setProject(ws, p.id, { repo: 'https://github.com/o/tagged', platform: 'github' });
  return { f, ws, api, id: p.id };
}

test('#274 a project with release tags and no Craftorio history: every tag listed as imported, the platform\'s names and links, the version after the newest tag', async (t) => {
  const calls = [];
  const reader = async (cli, args) => {
    calls.push(args.join(' '));
    return [{ tag_name: 'v1.2.0', name: 'The third', published_at: '2026-12-03T00:00:00Z', body: 'Third notes', html_url: 'https://github.com/o/tagged/releases/tag/v1.2.0' }];
  };
  const s = await taggedProject(t, reader);
  if (!s) return t.skip('no canonical path spelling on this machine');
  const o = await s.api['releases:overview']({ projectId: s.id });
  assert.deepEqual(o.releases.map((r) => [r.tag, r.source]), [['v1.2.0', 'imported'], ['v1.1.0', 'imported'], ['v1.0.0', 'imported']]);
  const [newest, older] = o.releases;
  assert.equal(newest.latest, true);
  assert.equal(newest.title, 'The third');
  assert.equal(newest.url, 'https://github.com/o/tagged/releases/tag/v1.2.0');
  assert.equal(newest.notes, 'Third notes');
  assert.deepEqual([older.runs, older.cost, older.url], [null, null, null], 'no runs nor cost: null, not 0');
  assert.ok(older.commit && older.date, 'a tag\'s commit and date');
  assert.equal(o.next.version.last, 'v1.2.0', 'the last release is the newest tag');
  assert.equal(o.next.version.suggested, 'v1.2.1', 'the suggestion follows it, not 0.1.0');
  assert.equal(o.importError, null);
  assert.equal(o.platformLabel, 'GitHub');
  assert.deepEqual(calls, ['api repos/o/tagged/releases?per_page=100&page=1']);
  assert.equal(fs.existsSync(path.join(s.ws.releases, `${s.id}.json`)), false, 'nothing written into the Craftorio history');

  // a new tag made outside Craftorio shows on the next open; the platform is not read again until a Refresh
  commit(s.f.repo, 'd.txt', 'd\n', 'four');
  git(s.f.repo, 'tag', 'v1.3.0');
  const again = await s.api['releases:overview']({ projectId: s.id });
  assert.equal(again.releases[0].tag, 'v1.3.0');
  assert.equal(calls.length, 1, 'throttled');
  await s.api['releases:overview']({ projectId: s.id, refresh: true });
  assert.equal(calls.length, 2, 'Refresh reads the platform at once');
  const listed = await s.api['releases:list']({ projectId: s.id });
  assert.deepEqual(listed.releases.map((r) => r.tag), ['v1.3.0', 'v1.2.0', 'v1.1.0', 'v1.0.0'], 'releases:list merges them too');
});

test('#274 the platform down: the tags alone, and the screen says why', async (t) => {
  const s = await taggedProject(t, async () => { throw new Error('gh: could not connect'); });
  if (!s) return t.skip('no canonical path spelling on this machine');
  const o = await s.api['releases:overview']({ projectId: s.id });
  assert.deepEqual(o.releases.map((r) => r.tag), ['v1.2.0', 'v1.1.0', 'v1.0.0']);
  assert.match(o.importError, /GitHub \(o\/tagged\): gh: could not connect/);
});

test('#274 a version whose tag exists is refused before a release run starts', async (t) => {
  const s = await taggedProject(t, null);
  if (!s) return t.skip('no canonical path spelling on this machine');
  await assert.rejects(s.api['releases:start']({ projectId: s.id, version: 'v1.1.0', simulated: true }), /The tag v1\.1\.0 already exists/);
  await assert.rejects(s.api['releases:start']({ projectId: s.id, version: '1.2.0', simulated: true }), /The tag v1\.2\.0 already exists/);
});

test('#274 a fork: the upstream\'s releases, labelled; no release run starts', async (t) => {
  const reader = async () => [{ tag_name: 'v3.7.2', name: 'v3.7.2', published_at: '2026-12-04T16:52:39Z', body: '', html_url: 'https://github.com/up/proj/releases/tag/v3.7.2' }];
  const s = await taggedProject(t, reader);
  if (!s) return t.skip('no canonical path spelling on this machine');
  setProject(s.ws, s.id, { repo: 'https://github.com/up/proj', fork: { url: 'https://github.com/me/proj', upstream: 'https://github.com/up/proj' } });
  const o = await s.api['releases:overview']({ projectId: s.id });
  assert.deepEqual(o.upstream, { repo: 'up/proj', url: 'https://github.com/up/proj' });
  assert.equal(o.releases[0].tag, 'v3.7.2', 'the upstream\'s release the fork has not fetched is listed');
  assert.ok(o.releases.every((r) => r.upstream === 'up/proj'));
  await assert.rejects(s.api['releases:start']({ projectId: s.id, version: 'v9.0.0', simulated: true }), /is a fork of up\/proj/);
});

test('#274 a stable released outside Craftorio supersedes the older rc candidates: none listed, Promote refused before tagging', async (t) => {
  const f = fixture(t, 'canonical');
  if (!f) return t.skip('no canonical path spelling on this machine');
  git(f.repo, 'tag', '1.4.0');
  const rc = commit(f.repo, 'b.txt', 'b\n', 'rc 1.4.0-rc.1');
  commit(f.repo, 'c.txt', 'c\n', 'shipped by hand');
  git(f.repo, 'tag', 'v1.5.0');
  git(f.repo, 'tag', 'v0.3.0-build.69');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'orchestrator', folder: f.repo });
  fs.mkdirSync(ws.releases, { recursive: true });
  const record = {
    releases: [{ version: '1.4.0', tag: '1.4.0', date: '2026-10-27T12:00:00.000Z', commit: 'x', issues: [], runs: [], cost: 0, status: 'shipped' }],
    candidates: [{ tag: 'v1.4.0-rc.1', commit: rc, date: '2026-11-01T12:00:00.000Z', issues: [{ number: 5, labels: ['enhancement'] }] }],
    next: { notes: '' },
  };
  fs.writeFileSync(path.join(ws.releases, `${p.id}.json`), JSON.stringify(record));
  const o = await api['releases:overview']({ projectId: p.id });
  assert.equal(o.releases.find((r) => r.latest).tag, 'v1.5.0', 'the stable made outside Craftorio, not the build tag');
  assert.deepEqual(o.flows.rc_stable.candidates, [], 'no superseded candidate is pending');
  await assert.rejects(api['releases:promote']({ projectId: p.id, commit: rc, version: '' }), /superseded by the release v1\.5\.0/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws.releases, `${p.id}.json`), 'utf8')), record, 'the Craftorio record untouched');
});
