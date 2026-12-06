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
const { loadWorkflow, render } = require('../../engine/workflow');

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

test('the Ship gate names the tag Ship creates when it is not the name typed (#314)', async (t) => {
  const dir = repoTagged(t, ['v0.1.0', 'v0.2.0']);
  const ship = loadWorkflow(path.join(__dirname, '..', '..', '..', '..', 'workflows', 'release.yaml')).steps.find((s) => s.id === 'ship');
  const ctxFor = async (version) => ({
    run_id: 'run1', worktree_dir: dir,
    inputs: { version, base_branch: 'main', e2e_suite: 'run', build_command: '' },
    steps: {
      version: { visits: 1, output: await writeReleaseVersion({ dir, version, mock: true }) },
      unit: { visits: 1, output: { status: 'pass', message: 'The suite passed in round 1.' } },
      e2e: { visits: 1, output: { status: 'pass', message: 'The suite passed in round 1.' } },
      fix: { visits: 0 }, review: { visits: 0 },
    },
  });
  const lines = (text) => text.split('\n').map((l) => l.trim());
  const typed = lines(render(String(ship.message), await ctxFor('0.2.1')));
  assert.ok(typed.some((l) => /^Tag: Ship creates `v0\.2\.1`.*named `0\.2\.1`/.test(l)), typed.join('\n'));
  assert.ok(typed.some((l) => l.startsWith('Ship:') && l.includes('tag it `v0.2.1`')), 'Ship tags v0.2.1');
  const same = lines(render(String(ship.message), await ctxFor('v0.2.1')));
  assert.equal(same.some((l) => l.startsWith('Tag:')), false, 'no Tag line when the name is the tag');
});

test('a product keeps its tag_prefix (#46, #314)', () => {
  const product = { id: 'engine', folder: 'packages/engine', tag_prefix: 'engine-v', version_command: 'x', paths: [] };
  assert.equal(productTag(product, '1.2.0'), 'engine-v1.2.0');
  assert.equal(productTag(product, 'v1.2.0'), 'engine-v1.2.0');
});
