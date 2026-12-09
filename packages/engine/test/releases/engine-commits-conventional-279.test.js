// #279 acceptance tests (written before the code): the engine's own commits follow Conventional Commits.
// - releases.writeProductVersion: `chore(release): <product> <version>` (e.g. `chore(release): app 1.8.1`);
// - releases.writeReleaseNotes: `docs(release): <product> <version> notes`;
// - releases.writeReleaseVersion: a `chore(release): …` subject naming the version;
// - folder-import commitFolderFiles: `chore: initial commit from <folder>`;
// - worktree.mergeLocally with keepMerges: the merge commit it makes parses too (no git default "Merge branch …").
// Each commit subject is read back with git and checked with the new parser
// (packages/engine/engine/conventional-commits.js parseCommitMessage), loaded inside each test.
// Throwaway repositories in os.tmpdir(), no user git config.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-279e-')), 'config');
fs.writeFileSync(emptyConfig, '');
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
});
const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const parse = (message) => {
  const f = require('../../engine/conventional-commits').parseCommitMessage;
  assert.equal(typeof f, 'function', 'packages/engine/engine/conventional-commits.js exports parseCommitMessage');
  return f(message);
};
const releases = () => require('../../domains/releases/releases');
const subject = (dir, rev = 'HEAD') => git(dir, 'log', '-1', '--format=%s', rev);

function tmp(t, prefix) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}
function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
}
function commit(dir, message, files = {}) { write(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); }

const CHANGELOG = '---\ntranslation: CHANGELOG.pt-BR.md\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Added\n- First release (#1).\n';
const CHANGELOG_PT = '---\nsource: CHANGELOG.md (English)\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Adicionado\n- Primeira release (#1).\n';
const APP = { id: 'app', folder: 'apps/desk', tag_prefix: 'v', version_command: 'bump', paths: [], changelog: ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'] };

function releaseRepo(t) {
  const dir = tmp(t, 'cc-release-279-');
  git(dir, 'init', '-q');
  commit(dir, 'chore: base', {
    'package.json': '{\n  "name": "root",\n  "version": "1.0.0"\n}\n',
    'apps/desk/package.json': '{"name":"desk","version":"1.0.0"}\n',
    'CHANGELOG.md': CHANGELOG,
    'CHANGELOG.pt-BR.md': CHANGELOG_PT,
  });
  return dir;
}

test('#279 a product release commit is chore(release): <product> <version>', async (t) => {
  const dir = releaseRepo(t);
  // the product's version command, as the machine adapter would run it: it only writes the file
  const run = async () => {
    fs.writeFileSync(path.join(dir, 'apps/desk/package.json'), '{"name":"desk","version":"1.8.1"}\n');
    return { exit_code: 0, output: '' };
  };
  const out = await releases().writeProductVersion({ dir, product: APP, version: '1.8.1', branch: 'release-fix-x', run });
  assert.equal(out.written, true, out.reason);
  assert.equal(subject(dir), 'chore(release): app 1.8.1');
  const p = parse(git(dir, 'log', '-1', '--format=%B'));
  assert.equal(p?.type, 'chore');
  assert.equal(p?.scope, 'release');
});

test('#279 a release notes commit is docs(release): <product> <version> notes', async (t) => {
  const dir = releaseRepo(t);
  const out = await releases().writeReleaseNotes({ dir, product: APP, version: '1.8.1', date: '2026-12-05', issues: [{ number: 41, title: 'Runs list sorts by start time' }], branch: 'release-fix-x' });
  assert.equal(out.written, true, out.reason);
  assert.equal(subject(dir), 'docs(release): app 1.8.1 notes');
  assert.equal(parse(git(dir, 'log', '-1', '--format=%B'))?.type, 'docs');
});

test('#279 the package.json version commit of a release is a chore(release) naming the version', async (t) => {
  const dir = releaseRepo(t);
  git(dir, 'checkout', '-q', '-b', 'release-fix-run1');
  const r = await releases().writeReleaseVersion({ dir, version: '1.2.0' });
  assert.equal(r.written, true, r.reason);
  const p = parse(git(dir, 'log', '-1', '--format=%B'));
  assert.ok(p, `parses: ${subject(dir)}`);
  assert.equal(p.type, 'chore');
  assert.equal(p.scope, 'release');
  assert.match(p.subject, /1\.2\.0/);
});

test('#279 a folder imported without a repository gets chore: initial commit from <folder>', async (t) => {
  const root = tmp(t, 'cc-import-279-');
  const source = path.join(root, 'my-site');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'index.html'), '<p>hi</p>');
  const target = path.join(root, 'copy');
  await require('../../domains/project/folder-import').commitFolderFiles(source, target, {});
  assert.equal(subject(target), 'chore: initial commit from my-site');
  assert.ok(parse(git(target, 'log', '-1', '--format=%B')));
});

test('#279 the merge commit of a local merge that keeps merges is a Conventional Commit', async (t) => {
  const { prepareWorktree, mergeLocally } = require('../../engine/worktree');
  const { commit: wcommit, fixture } = require('../worktree-helpers');
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'run1');
  wcommit(dir, 'feature.txt', 'feature\n', 'feat: the run\'s change (#279)');
  wcommit(f.repo, 'fix.txt', 'fixed\n', 'fix: a change on main (#1)');
  const r = await mergeLocally({ repo: f.repo, dir, base: 'main', keepMerges: true });
  assert.equal(r.merged, true);
  const parents = git(dir, 'rev-list', '--parents', '-n', '1', 'HEAD').split(' ').slice(1);
  assert.equal(parents.length, 2, 'a merge commit');
  const message = git(dir, 'log', '-1', '--format=%B');
  assert.ok(parse(message), `the merge commit parses: ${message.split('\n')[0]}`);
});
