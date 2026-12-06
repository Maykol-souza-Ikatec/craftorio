// #314: a release of a project that declares no `products` is tagged following the prefix its existing
// semver tags share (v0.1.0, v0.2.0 → v0.3.0 whether the name typed is 0.3.0 or v0.3.0; 1.4.0, 1.5.0 → none;
// mixed: the most recent tag's; no tags: the name as typed). The version step's output `tag` is what the
// Ship gate shows and Ship tags (workflows/release.yaml `steps.version.output.tag`). A project with
// `products` keeps its `tag_prefix` (#46). Throwaway repositories in os.tmpdir(); a mock write (nothing written).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { writeReleaseVersion, productTag } = require('../../domains/releases/releases');

// No user git config (identity, hooks, aliases), as on CI.
const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, args, date = '2026-01-01T00:00:00Z') => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], {
  cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
}).toString().trim();

// A Node repository with one commit per tag, in order (each a day after the last), tagged as given
function repoTagged(t, tags) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'release-tag-prefix-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, ['init', '-q']);
  fs.writeFileSync(path.join(dir, 'package.json'), '{\n  "name": "demo",\n  "version": "0.0.0"\n}\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base']);
  tags.forEach((tag, i) => {
    const date = `2026-01-${String(i + 2).padStart(2, '0')}T00:00:00Z`;
    git(dir, ['commit', '-q', '--allow-empty', '-m', `release ${tag}`], date);
    git(dir, ['tag', tag], date);
  });
  return dir;
}

const tagOf = async (dir, version) => (await writeReleaseVersion({ dir, version, mock: true })).tag;

test('a repository tagged v0.1.0, v0.2.0: the release 0.3.0 (or v0.3.0) is tagged v0.3.0 (#314)', async (t) => {
  const dir = repoTagged(t, ['v0.1.0', 'v0.2.0']);
  assert.equal(await tagOf(dir, '0.3.0'), 'v0.3.0');
  assert.equal(await tagOf(dir, 'v0.3.0'), 'v0.3.0');
});

test('a repository tagged 1.4.0, 1.5.0: the release v1.6.0 (or 1.6.0) is tagged 1.6.0 (#314)', async (t) => {
  const dir = repoTagged(t, ['1.4.0', '1.5.0']);
  assert.equal(await tagOf(dir, '1.6.0'), '1.6.0');
  assert.equal(await tagOf(dir, 'v1.6.0'), '1.6.0');
});

test('mixed prefixes: the most recent tag\'s (#314)', async (t) => {
  assert.equal(await tagOf(repoTagged(t, ['1.4.0', 'v1.5.0']), '1.6.0'), 'v1.6.0');
  assert.equal(await tagOf(repoTagged(t, ['v1.4.0', '1.5.0']), 'v1.6.0'), '1.6.0');
});

test('no tags yet: the name as typed (#314)', async (t) => {
  const dir = repoTagged(t, []);
  assert.equal(await tagOf(dir, '0.1.0'), '0.1.0');
  assert.equal(await tagOf(dir, 'v0.1.0'), 'v0.1.0');
});

test('a product keeps its tag_prefix (#46, #314)', () => {
  const product = { id: 'engine', folder: 'packages/engine', tag_prefix: 'engine-v', version_command: 'x', paths: [] };
  assert.equal(productTag(product, '1.2.0'), 'engine-v1.2.0');
  assert.equal(productTag(product, 'v1.2.0'), 'engine-v1.2.0');
});
