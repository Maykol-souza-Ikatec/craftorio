// #314: the Releases screen's new release form shows the tag Ship creates as the name is typed ("Tag: v0.3.0"):
// the repository's tag prefix (releases:list's next.tagPrefix, carried by release-overview.js) applied to the
// name with packages/shared/release-version.js releaseTag, the engine's own rule. A name typed with or without
// the prefix gives the same tag; no prefix known (no tags yet): the name as typed.
// The page is the real one (test/renderer-app-harness.js, as test/renderer-release-dialog-436.test.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../roadmap-status-helpers');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { releasesApi } = require('../releases-overview-stub');

const shipped = (version, date) => ({ version, tag: `v${version}`, date, issues: [{ number: 100, title: 'Issue 100' }], runs: [], cost: 1 });
const RELEASES = [shipped('0.2.0', '2026-11-20T12:00:00.000Z'), shipped('0.1.0', '2026-11-01T12:00:00.000Z')];
const next = (tagPrefix) => ({ issues: [{ number: 330, title: 'Fix the alert', labels: ['bug'] }], commits: 1, runs: [], notes: '', ...(tagPrefix === undefined ? {} : { tagPrefix }) });

async function showReleases(tagPrefix) {
  const app = loadApp({ api: releasesApi({ projectId: 'p1', releases: RELEASES, next: next(tagPrefix), line: null, run: null }) });
  await app.boot();
  app.run("showView('releases')");
  await app.settle(20);
  assert.equal(app.state().view, 'releases');
  return app;
}

// types `name` into #rel-version as the page would (its input event bubbles to #rel-body)
function type(app, name) {
  const input = app.el('#rel-version');
  input.value = name;
  app.el('#rel-body').dispatchEvent({ type: 'input', target: input, currentTarget: app.el('#rel-body') });
  return String(app.el('#rel-version-tag').textContent);
}

test('#314 the new release form shows the tag Ship creates, with the repository\'s prefix, next to the version field', async () => {
  const app = await showReleases('v');
  const body = String(app.el('#rel-body').innerHTML);
  const tag = H.findEl(body, (e) => e.attrs['data-testid'] === 'rl-release-tag');
  assert.ok(tag, 'a tag preview (data-testid="rl-release-tag") in the next release');
  const value = String(H.findEl(body, (e) => e.attrs.id === 'rel-version').attrs.value);
  assert.equal(H.visibleText(tag.inner).trim(), `Tag: v${value.replace(/^v/, '')}`, `the suggested ${value} as its tag`);
});

test('#314 typing 0.3.0 or v0.3.0 where the tags start with v shows "Tag: v0.3.0"', async () => {
  const app = await showReleases('v');
  assert.equal(type(app, '0.3.0'), 'Tag: v0.3.0');
  assert.equal(type(app, 'v0.3.0'), 'Tag: v0.3.0');
  assert.equal(type(app, 'Spring drop'), 'Tag: Spring-drop', 'a name that is not a semver: as Ship tags it');
  assert.equal(type(app, '  '), '', 'no name: no tag shown');
  assert.equal(app.callsTo('startRelease').length, 0, 'typing starts no release');
});

test('#314 tags with no prefix: v1.6.0 shows "Tag: 1.6.0"; no prefix known (no tags): the name as typed', async () => {
  assert.equal(type(await showReleases(''), 'v1.6.0'), 'Tag: 1.6.0');
  const none = await showReleases(undefined);
  assert.equal(type(none, '0.3.0'), 'Tag: 0.3.0');
  assert.equal(type(none, 'v0.3.0'), 'Tag: v0.3.0');
});
