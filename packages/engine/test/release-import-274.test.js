// #274 a project's existing release history (packages/engine/domains/releases/release-import.js): its release tags
// and platform releases merged with Craftorio's own history by tag (one entry a tag, Craftorio's record wins and the
// platform fills its link), the newest release by semver (releases.js lastRelease / sortReleases), tags matched to
// products by their prefix (#46), a fork's list labelled as the upstream's, a platform that is down (the tags
// alone), and the git reads (tags, a tag that is taken, the release a commit first shipped in) on a real repository.
const test = require('node:test');
const assert = require('node:assert/strict');
const imp = require('../domains/releases/release-import');
const releases = require('../domains/releases/releases');
const { git: engineGit } = require('../engine/worktree');
const { commit, git, scratch } = require('./worktree-helpers');

const GITHUB = require('@craftorio/shared/platforms/github');
const GITLAB = require('@craftorio/shared/platforms/gitlab');
const PRODUCTS = [{ id: 'app', tag_prefix: 'v', folder: '.', paths: [] }, { id: 'engine', tag_prefix: 'engine-v', folder: 'packages/engine', paths: [] }];
const tag = (name, date, sha = `${name}-sha`) => ({ tag: name, date, commit: sha });
const CRAFTORIO = { version: 'v1.2.0', tag: 'v1.2.0', date: '2026-11-01T10:00:00.000Z', commit: 'c120', issues: [{ number: 7, title: 'Seven' }], runs: ['r1'], cost: 3.5, tests: { unit: { status: 'pass', passed: 10 } }, notes: '# v1.2.0\n- #7 Seven', status: 'shipped' };

test('#274 the same tag in Craftorio\'s history and in the tags is one entry: Craftorio\'s record, with the platform\'s link', () => {
  const list = imp.mergeHistory({
    releases: [CRAFTORIO],
    tags: [tag('v1.2.0', '2026-11-01T09:00:00.000Z', 'c120'), tag('v1.1.0', '2026-10-01T09:00:00.000Z')],
    platform: [{ tag: 'v1.2.0', name: 'Big one', date: '2026-11-01T11:00:00.000Z', notes: 'platform notes', prerelease: false, url: 'https://github.com/o/r/releases/tag/v1.2.0' }],
  });
  assert.deepEqual(list.map((r) => [r.tag, r.source]), [['v1.2.0', 'craftorio'], ['v1.1.0', 'imported']], 'newest first, never two entries for v1.2.0');
  const [own, old] = list;
  assert.equal(own.cost, 3.5, 'Craftorio\'s runs, cost and tests kept');
  assert.equal(own.notes, CRAFTORIO.notes, 'Craftorio\'s notes win over the platform\'s');
  assert.equal(own.url, 'https://github.com/o/r/releases/tag/v1.2.0', 'the platform fills the link it lacks');
  assert.deepEqual([old.runs, old.cost, old.tests, old.issues], [null, null, null, []], 'an imported release has no runs, cost or tests');
  assert.equal(old.commit, 'v1.1.0-sha');
});

test('#274 a Craftorio record without notes takes the platform\'s; a platform release whose tag was not fetched is listed; drafts are not releases', () => {
  const platform = imp.parsePlatformReleases(GITHUB, [
    { tag_name: 'v2.0.0', name: 'v2.0.0', published_at: '2026-12-01T00:00:00Z', body: 'two', prerelease: false, draft: false, html_url: 'https://github.com/o/r/releases/tag/v2.0.0' },
    { tag_name: 'v2.1.0', name: 'Next', created_at: '2026-12-02T00:00:00Z', body: '', draft: true },
    { tag_name: 'v1.2.0', name: 'v1.2.0', published_at: '2026-11-01T11:00:00Z', body: 'from GitHub' },
  ]);
  assert.deepEqual(platform.map((p) => p.tag), ['v2.0.0', 'v1.2.0'], 'the draft is dropped');
  const list = imp.mergeHistory({ releases: [{ ...CRAFTORIO, notes: '' }], tags: [], platform });
  assert.deepEqual(list.map((r) => [r.tag, r.source]), [['v2.0.0', 'imported'], ['v1.2.0', 'craftorio']]);
  assert.equal(list[1].notes, 'from GitHub');
  assert.equal(list[0].notes, 'two');
  assert.equal(list[0].date, '2026-12-01T00:00:00.000Z');
  assert.equal(list[0].commit, null, 'not in the folder: no commit');
});

test('#274 GitLab\'s releases are read too (name, date, notes, upcoming as a pre-release, link)', () => {
  const [r] = imp.parsePlatformReleases(GITLAB, [{ tag_name: 'v3.0.0', name: 'Three', released_at: '2026-12-03T10:00:00Z', description: 'notes', upcoming_release: true, _links: { self: 'https://gitlab.com/o/r/-/releases/v3.0.0' } }]);
  assert.deepEqual(r, { tag: 'v3.0.0', name: 'Three', date: '2026-12-03T10:00:00.000Z', notes: 'notes', prerelease: true, url: 'https://gitlab.com/o/r/-/releases/v3.0.0' });
});

test('#274 the newest release by semver is the last one, wherever it came from; a backport tagged later stays below', () => {
  const list = imp.mergeHistory({
    releases: [CRAFTORIO],
    tags: [tag('v3.7.2', '2026-12-04T16:52:00.000Z'), tag('v3.7.1', '2026-12-03T18:47:00.000Z'), tag('v2.9.9', '2026-12-04T17:00:00.000Z'), tag('v4.0.0-beta.1', '2026-12-04T18:00:00.000Z'), tag('nightly', '2026-12-04T19:00:00.000Z')],
  });
  assert.deepEqual(list.map((r) => r.tag), ['v4.0.0-beta.1', 'v3.7.2', 'v3.7.1', 'v2.9.9', 'v1.2.0'], 'semver order; a tag that is no release (nightly) is not listed');
  assert.equal(list[0].prerelease, true);
  assert.equal(releases.lastRelease({ releases: list }).tag, 'v3.7.2', 'a pre-release is not the last release while a stable one exists');
  const next = releases.nextRelease({ history: { releases: list }, runs: [] });
  assert.equal(next.since, '2026-12-04T16:52:00.000Z', '"since the last release" is v3.7.2\'s date');
});

test('#274 lastRelease: a release named without a semver counts when it is dated after the newest semver one; the order is total', () => {
  const named = { version: 'v1.0.0', tag: 'v1.0.0', date: '2026-10-01T00:00:00.000Z', status: 'shipped' };
  const sprint = { version: 'Sprint 12', tag: 'Sprint-12', date: '2026-11-01T00:00:00.000Z', status: 'shipped' };
  assert.equal(releases.lastRelease({ releases: [named, sprint] }).version, 'Sprint 12');
  assert.equal(releases.lastRelease({ releases: [{ ...sprint, date: '2026-09-01T00:00:00.000Z' }, named] }).version, 'v1.0.0');
  assert.equal(releases.lastRelease({ releases: [] }), null);
  assert.deepEqual(releases.sortReleases([named, sprint, { ...named, version: 'v0.9.0', tag: 'v0.9.0', date: '2026-12-01T00:00:00.000Z' }]).map((r) => r.version), ['Sprint 12', 'v1.0.0', 'v0.9.0']);
});

test('#274 products (#46): each tag goes to the product of its prefix (the longest first); another product\'s is labelled and never the last release', () => {
  assert.deepEqual(imp.classifyTag('v1.8.0', PRODUCTS), { product: null, semver: '1.8.0' });
  assert.deepEqual(imp.classifyTag('engine-v1.3.0', PRODUCTS), { product: 'engine', semver: '1.3.0' });
  assert.equal(imp.classifyTag('engine-1.3.0', PRODUCTS), null);
  assert.equal(imp.classifyTag('engine-v1.3.0'), null, 'without products, only vX.Y.Z / X.Y.Z tags are releases');
  assert.deepEqual(imp.classifyTag('1.2.3'), { product: null, semver: '1.2.3' });
  const list = imp.mergeHistory({ tags: [tag('v1.8.0', '2026-12-01T00:00:00.000Z'), tag('engine-v9.0.0', '2026-12-02T00:00:00.000Z')], products: PRODUCTS });
  const engine = list.find((r) => r.tag === 'engine-v9.0.0');
  assert.equal(engine.product, 'engine');
  assert.equal(releases.lastRelease({ releases: list }).tag, 'v1.8.0', 'engine-v9.0.0 is not the app\'s last release');
});

test('#274 a fork: every imported entry is the upstream\'s; Craftorio\'s release candidates (#489) are never imported releases', () => {
  const list = imp.mergeHistory({ tags: [tag('v3.7.2', '2026-12-04T00:00:00.000Z'), tag('v3.8.0-rc.1', '2026-12-05T00:00:00.000Z')], upstream: 'akitaonrails/ai-memory', candidates: ['v3.8.0-rc.1'] });
  assert.deepEqual(list.map((r) => [r.tag, r.upstream]), [['v3.7.2', 'akitaonrails/ai-memory']]);
});

test('#274 the platform down (null): the tags alone make the list', () => {
  const list = imp.mergeHistory({ tags: [tag('v0.2.0', '2026-12-02T00:00:00.000Z'), tag('v0.1.0', '2026-12-01T00:00:00.000Z')], platform: null });
  assert.deepEqual(list.map((r) => [r.tag, r.source, r.url ?? null]), [['v0.2.0', 'imported', null], ['v0.1.0', 'imported', null]]);
});

test('#274 readPlatformReleases reads every page of GitHub\'s releases through the CLI reader; a failed read rejects', async () => {
  const asked = [];
  const page = (n, count) => Array.from({ length: count }, (_, i) => ({ tag_name: `v1.${n}.${i}`, published_at: '2026-12-01T00:00:00Z' }));
  const reader = async (cli, args) => { asked.push([cli, ...args]); return args.at(-1).endsWith('page=1') ? page(1, 100) : page(2, 3); };
  const list = await imp.readPlatformReleases({ platform: GITHUB, repo: { host: 'github.com', path: 'o/r' }, reader });
  assert.equal(list.length, 103);
  assert.deepEqual(asked[0], ['gh', 'api', 'repos/o/r/releases?per_page=100&page=1']);
  await assert.rejects(imp.readPlatformReleases({ platform: GITHUB, repo: { host: 'github.com', path: 'o/r' }, reader: async () => { throw new Error('offline'); } }), /offline/);
});

test('#274 on a real repository: the tags with their date and commit, a version whose tag exists, the release a commit first shipped in', async (t) => {
  const repo = scratch(t, 'canonical');
  git(repo, 'init', '-q', '-b', 'main');
  const first = commit(repo, 'a.txt', 'a\n', 'first');
  git(repo, 'tag', 'v1.0.0');
  const second = commit(repo, 'b.txt', 'b\n', 'second (#12)');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'tag', '-a', 'v1.1.0', '-m', 'annotated');
  git(repo, 'tag', 'v1.2.0-rc.1');
  const third = commit(repo, 'c.txt', 'c\n', 'not released');

  const tags = await imp.readTags(repo, engineGit);
  const byTag = Object.fromEntries(tags.map((x) => [x.tag, x]));
  assert.deepEqual(Object.keys(byTag).sort(), ['v1.0.0', 'v1.1.0', 'v1.2.0-rc.1']);
  assert.equal(byTag['v1.0.0'].commit, first);
  assert.equal(byTag['v1.1.0'].commit, second, 'an annotated tag names its commit');
  assert.ok(Date.parse(byTag['v1.1.0'].date), 'each tag has its date');

  assert.equal(await imp.takenTag(repo, 'v1.1.0', [], engineGit), 'v1.1.0');
  assert.equal(await imp.takenTag(repo, '1.0.0', [], engineGit), 'v1.0.0', 'a bare version finds its v-tag');
  assert.equal(await imp.takenTag(repo, 'v1.3.0', [], engineGit), null);
  assert.equal(await imp.takenTag(repo, '1.1.0', PRODUCTS, engineGit), 'v1.1.0', 'with products: the main product\'s tag');

  const found = await imp.containingTags(repo, [first, second, third], [], engineGit);
  assert.deepEqual(found, { [first]: 'v1.0.0', [second]: 'v1.1.0', [third]: null }, 'the oldest stable release holding each commit');
  assert.deepEqual(await imp.readTags(`${repo}-missing`, engineGit), [], 'not a repository: no tags');
});
