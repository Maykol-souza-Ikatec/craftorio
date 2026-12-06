// #285: a repository's .craftorio/project.yaml may say which release flow its pipeline runs (`release_flow`, written by
// the ci workflow's release-flow templates). parseManifest reads it (milestone | per-merge | train | rc-stable; another
// value is an error naming release_flow), and a project cloned from that repository takes it as its release entry's
// variant (so the Releases screen, release-overview.js flowOf, shows that flow).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const manifest = () => require('../../domains/project/project-manifest');
const projects = () => require('../../domains/project/projects');
const { flowOf } = require('../../domains/releases/release-overview');
const { cloned: settled } = require('./clone-wait');

const BASE = `version: 1
workflows:
  - name: feature
    category: solo
  - name: release
    category: release
`;

test('#285 parseManifest reads each release flow Craftorio knows', () => {
  for (const flow of ['milestone', 'per-merge', 'train', 'rc-stable']) {
    const out = manifest().parseManifest(`${BASE}release_flow: ${flow}\n`);
    assert.deepEqual([out.release_flow, out.errors.length], [flow, 0], flow);
  }
});

test('#285 parseManifest without release_flow has none and no error', () => {
  const out = manifest().parseManifest(BASE);
  assert.deepEqual([out.release_flow ?? null, out.errors.length], [null, 0]);
});

test('#285 parseManifest refuses an unknown release_flow with an error naming it', () => {
  for (const bad of ['weekly', 'rc_stable', '[1, 2]']) {
    const out = manifest().parseManifest(`${BASE}release_flow: ${bad}\n`);
    assert.equal(out.release_flow ?? null, null, bad);
    assert.ok(out.errors.some((e) => /release_flow/.test(e)), `${bad}: ${out.errors.join(' | ')}`);
  }
});

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-flow-285-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// a fake git (no network): the SSH probe is refused, the clone writes a repository with the given manifest
function fakeGit(manifestText) {
  return async (args) => {
    if (args[0] === 'ls-remote' && args.some((a) => String(a).startsWith('git@'))) throw new Error('git@github.com: Permission denied (publickey).');
    if (args[0] === 'ls-remote') return 'abc123\tHEAD\n';
    if (args[0] === 'clone') {
      const folder = args[args.length - 1];
      fs.mkdirSync(path.join(folder, '.git'), { recursive: true });
      fs.mkdirSync(path.join(folder, '.craftorio'), { recursive: true });
      fs.writeFileSync(path.join(folder, '.craftorio', 'project.yaml'), manifestText);
    }
    return '';
  };
}

test('#285 a project cloned from a repository whose manifest has release_flow takes it as its release flow', async (t) => {
  const root = tmp(t);
  const dir = path.join(root, 'projects');
  const p = await projects().createProject(dir, { name: 'Widgets', repo: 'https://github.com/acme/widgets.git' }, { git: fakeGit(`${BASE}release_flow: rc-stable\n`), reposDir: path.join(root, 'repos') });
  const done = await settled(projects(), dir, p.id);
  assert.equal(done.status, 'ready', String(done.cloneError || ''));
  const release = (done.workflows || []).find((w) => w.name === 'release');
  assert.equal(release?.variant ?? null, 'rc-stable', JSON.stringify(done.workflows));
  assert.equal(flowOf(done), 'rc_stable');
  const feature = (done.workflows || []).find((w) => w.name === 'feature');
  assert.equal(feature?.variant ?? null, null, 'only the release entry takes the flow');
});

test('#285 a project cloned from a manifest without release_flow keeps the default release flow', async (t) => {
  const root = tmp(t);
  const dir = path.join(root, 'projects');
  const p = await projects().createProject(dir, { name: 'Widgets', repo: 'https://github.com/acme/widgets.git' }, { git: fakeGit(BASE), reposDir: path.join(root, 'repos') });
  const done = await settled(projects(), dir, p.id);
  assert.equal(done.status, 'ready', String(done.cloneError || ''));
  assert.equal(flowOf(done), 'milestone');
});
