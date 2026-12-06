// #280: the intent (issues' types, commits' prefixes, changesets) through the real callers of the version suggestion
// and the notes (packages/engine/domains/releases/releases.js and release-overview.js):
// - stableVersion / promoteRelease: a feat or feat! commit with no typed issue counts; only docs / test / chore / ci
//   since the last stable is refused before anything is tagged (never a bare "v" tag), unless a version is given;
// - intentSince: a commit naming its issue only in its subject still cites it in the suggestion's reason;
// - writeProductVersion (sinceLastRelease): an issue closed by a feat and then by a fix keeps its feat, so it stays
//   under Features in the drafted notes, with a minor changeset too;
// - buildOverview: the commits and the changesets of `intent` decide the Releases screen's version, with the mismatch.
// History files and real git repositories in os.tmpdir() (no network).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const releases = require('../../domains/releases/releases');
const { draftNotes } = require('../../domains/releases/release-notes');
const { buildOverview } = require('../../domains/releases/release-overview');
const { suggestVersion } = require('../../../shared/release-version');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '');
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
});
const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
}
function commit(dir, message, files) { write(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); }
function repo(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rel-intent-280-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, 'init', '-q');
  commit(dir, 'base', { 'engine/package.json': '{"name":"motor","version":"1.0.0"}\n' });
  return dir;
}
const ENGINE = { id: 'engine', folder: 'engine', tag_prefix: 'engine-v', version_command: 'bump', paths: [] };

// a stable v1.2.0 and one candidate since, whose issue is docs only
const STABLE = { version: 'v1.2.0', tag: 'v1.2.0', date: '2026-10-10T10:00:00.000Z', commit: 'c0c0c0c0', issues: [{ number: 12, title: 'Health endpoint' }], runs: ['run-a'], status: 'shipped' };
const DOCS_RC = { tag: 'v1.2.1-rc.1', commit: 'c1c1c1c1', date: '2026-10-12T10:00:00.000Z', runId: 'run-b', issues: [{ number: 15, title: 'Document the flow', labels: ['type:docs'] }] };
const HISTORY = { releases: [STABLE], candidates: [DOCS_RC], next: { notes: '' } };
function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-intent-280-ws-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'p1.json'), JSON.stringify(HISTORY, null, 2));
  return dir;
}
const recorder = () => {
  const calls = [];
  return { calls, fn: async ({ tag, commit: c }) => { calls.push({ tag, commit: c }); } };
};

test('#280 stableVersion: a feat commit with no typed issue since the last stable suggests a minor', () => {
  const out = releases.stableVersion({ history: HISTORY, commits: [{ sha: 'a1', subject: 'feat: export runs', body: '', issues: [] }] });
  assert.equal(out.version.replace(/^v/, ''), '1.3.0'); // the last stable's "v" prefix is kept
  assert.equal(out.bump, 'minor');
});

test('#280 stableVersion: a feat! commit with no typed issue suggests a major', () => {
  const out = releases.stableVersion({ history: HISTORY, commits: [{ sha: 'a1', subject: 'feat!: drop the v1 config', body: '', issues: [] }] });
  assert.equal(out.version.replace(/^v/, ''), '2.0.0');
  assert.equal(out.bump, 'major');
});

test('#280 stableVersion: only docs since the last stable suggests no version', () => {
  const out = releases.stableVersion({ history: HISTORY, commits: [{ sha: 'a1', subject: 'docs: the release flow', body: '', issues: [] }] });
  assert.equal(out.version, '');
  assert.equal(out.bump, 'none');
});

test('#280 promoteRelease: only docs / chore since the last stable and no version is refused, and nothing is tagged', async (t) => {
  const dir = workspace(t);
  const tagger = recorder();
  const commits = [{ sha: 'a1', subject: 'docs: the release flow', body: '', issues: [] }, { sha: 'a2', subject: 'chore: bump deps', body: '', issues: [] }];
  await assert.rejects(
    releases.promoteRelease({ dir, projectId: 'p1', commit: 'c1c1c1c1', tagCommit: tagger.fn, commits }),
    (e) => /Nothing to release/.test(e.message) && /Give a version/.test(e.message),
  );
  assert.equal(tagger.calls.length, 0);
  assert.deepEqual(releases.readReleases(dir, 'p1').releases.map((r) => r.tag), ['v1.2.0']);
});

test('#280 promoteRelease: only docs since the last stable but a version given promotes that version', async (t) => {
  const dir = workspace(t);
  const tagger = recorder();
  const out = await releases.promoteRelease({ dir, projectId: 'p1', commit: 'c1c1c1c1', version: '1.2.1', tagCommit: tagger.fn, commits: [{ sha: 'a1', subject: 'docs: x', body: '', issues: [] }] });
  assert.equal(out.tag, 'v1.2.1');
  assert.deepEqual(tagger.calls.map((c) => c.tag), ['v1.2.1']);
});

test('#280 promoteRelease: a feat commit since the last stable promotes the minor, tagged once', async (t) => {
  const dir = workspace(t);
  const tagger = recorder();
  const out = await releases.promoteRelease({ dir, projectId: 'p1', commit: 'c1c1c1c1', tagCommit: tagger.fn, commits: [{ sha: 'a1', subject: 'feat: export runs', body: '', issues: [] }] });
  assert.equal(out.tag, 'v1.3.0');
  assert.deepEqual(tagger.calls.map((c) => c.tag), ['v1.3.0']);
});

test('#280 intentSince: a commit naming its issue only in the subject (no Closes) is cited by the suggestion\'s reason', async (t) => {
  const dir = repo(t);
  git(dir, 'tag', 'v1.0.0');
  commit(dir, 'feat: export the roadmap (#41)', { 'engine/a.js': '1\n' });
  const intent = await releases.intentSince(dir, 'v1.0.0', 'HEAD');
  assert.equal(intent.commits.length, 1);
  const s = suggestVersion({ last: '1.0.0', commits: intent.commits });
  assert.equal(s.bump, 'minor');
  assert.deepEqual(s.reason.values.issues, [41]);
});

test('#280 writeProductVersion: an issue closed by a feat and then by a fix keeps type:feat and stays under Features', async (t) => {
  const dir = repo(t);
  git(dir, 'tag', 'engine-v1.0.0');
  commit(dir, 'feat: export CSV\n\nCloses #41', { 'engine/a.js': '1\n' });
  commit(dir, 'fix: export CSV edge case\n\nCloses #41', { 'engine/b.js': '1\n' });
  const out = await releases.writeProductVersion({ dir, product: ENGINE, version: '1.1.0', mock: true, branch: 'x' });
  const merged = (out.merged || []).find((m) => m.number === 41);
  assert.ok(merged, JSON.stringify(out.merged));
  assert.equal(merged.labels.includes('type:feat'), true, merged.labels.join(','));
  const md = draftNotes({ version: '1.1.0', date: '2026-12-06', issues: out.merged, changesets: out.changesets, language: 'en' });
  assert.match(md, /### Features\n(- .*\n)*- .*#41/);
  assert.doesNotMatch(md, /### Fixes/);
});

test('#280 writeProductVersion: with a minor changeset for it, an issue closed by a feat then a fix stays under Features', async (t) => {
  const dir = repo(t);
  git(dir, 'tag', 'engine-v1.0.0');
  commit(dir, 'feat: export CSV\n\nCloses #41', { 'engine/a.js': '1\n' });
  commit(dir, 'fix: export CSV edge case\n\nCloses #41', { 'engine/b.js': '1\n', '.changeset/export-41.md': '---\n"motor": minor\n---\n\nExport the runs as CSV.\n' });
  const out = await releases.writeProductVersion({ dir, product: ENGINE, version: '1.1.0', mock: true, branch: 'x' });
  assert.equal(out.changesets.length, 1);
  const md = draftNotes({ version: '1.1.0', date: '2026-12-06', issues: out.merged, changesets: out.changesets, language: 'en' });
  assert.match(md, /### Features\n(- .*\n)*- .*#41/);
  assert.doesNotMatch(md, /### Fixes/);
  assert.equal(md.split('#41').length - 1, 1, md);
});

// the Releases screen's list with a docs issue since v1.6.0, and the intent given to buildOverview
const overviewList = () => ({
  projectId: 'p', run: null, candidates: [],
  next: { since: '2026-12-03T00:00:00.000Z', commits: 2, cost: 0, generated: true, notes: '', runs: [], issues: [{ number: 300, title: 'Docs', labels: ['type:docs'] }] },
  releases: [{ version: '1.6.0', tag: 'v1.6.0', date: '2026-12-03T00:00:00.000Z', issues: [], runs: [] }],
});
const NOW = Date.parse('2026-12-04T00:00:00.000Z');

test('#280 buildOverview: a feat commit with no issue in the intent decides a minor on the Releases screen', () => {
  const v = buildOverview({ list: overviewList(), now: NOW, intent: { commits: [{ sha: 'a1', subject: 'feat: export runs', body: '', issues: [] }], changesets: [] } }).next.version;
  assert.equal(v.bump, 'minor');
  assert.equal(v.suggested, '1.7.0');
  assert.equal(v.mismatch == null, true);
});

test('#280 buildOverview: a patch changeset against a feat commit wins and shows the mismatch', () => {
  const intent = {
    commits: [{ sha: 'a1', subject: 'feat: export runs', body: '', issues: [] }],
    changesets: [{ file: '.changeset/export-301.md', text: '---\n"@craftorio/desktop": patch\n---\n\nExport runs.\n' }],
  };
  const v = buildOverview({ list: overviewList(), now: NOW, intent }).next.version;
  assert.equal(v.bump, 'patch');
  assert.equal(v.suggested, '1.6.1');
  assert.deepEqual({ changesets: v.mismatch?.changesets, types: v.mismatch?.types }, { changesets: 'patch', types: 'minor' });
});
