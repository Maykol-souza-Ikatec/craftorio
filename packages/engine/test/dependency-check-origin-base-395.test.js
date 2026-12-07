// #395: the dependency check (machine-actions.js real().dependencyCheckInputs) of a run whose base branch exists
// only on origin compares with the ref the run's worktree started from (worktree.js baseRef: origin/<base>), not
// with an empty base. Throwaway repositories in os.tmpdir() (test/worktree-helpers.js): `origin` (bare), `repo`
// (the workspace clone, only `main` as a local branch) and `other` (someone pushing `develop` to origin). Only local
// git and files: the lookups (OSV, npm audit signatures, the registry) are never called here.
// Written before the fix: `git merge-base develop HEAD` and `git show develop:package-lock.json` failed in the
// worktree, the base snapshot was empty and every package of the lockfile read as added.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fixture, git, logger } = require('./worktree-helpers');
const { prepareWorktree } = require('../engine/worktree');
const { real } = require('../engine/machine-actions');

const manifest = { name: 'app', version: '1.0.0', dependencies: { lodash: '^4.17.21' } };
const lock = {
  name: 'app', version: '1.0.0', lockfileVersion: 3, requires: true,
  packages: {
    '': { name: 'app', version: '1.0.0', dependencies: { lodash: '^4.17.21' } },
    'node_modules/lodash': { version: '4.17.21', resolved: 'https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz' },
  },
};

// `develop` (with package.json and package-lock.json) pushed to origin by someone else; the run's worktree
// starts from it as a remote run does (prepareWorktree remote: true → origin/develop)
async function remoteRunOnDevelop(t) {
  const f = fixture(t, 'canonical');
  git(f.other, 'checkout', '-q', '-b', 'develop');
  fs.writeFileSync(path.join(f.other, 'package.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(f.other, 'package-lock.json'), JSON.stringify(lock, null, 2));
  git(f.other, 'add', '-A');
  git(f.other, 'commit', '-q', '-m', 'deps');
  git(f.other, 'push', '-q', 'origin', 'develop');
  const { log } = logger();
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-395'), log, remote: true });
  assert.throws(() => git(f.repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/develop'), 'the clone has no local develop');
  return { ...f, dir: info.dir };
}

test('#395 dependency inputs: a base only on origin and an unchanged lockfile compare with origin/<base>, not an empty base', async (t) => {
  const { dir } = await remoteRunOnDevelop(t);
  const inputs = await real().dependencyCheckInputs({ dir, base: 'develop' });
  assert.deepEqual(inputs.base.lock, inputs.head.lock, 'the base snapshot is origin/develop\'s lockfile');
  assert.deepEqual(inputs.base.manifest, inputs.head.manifest);
});

test('#395 dependency inputs: one added package leaves the rest of origin/<base>\'s lockfile in the base', async (t) => {
  const { dir } = await remoteRunOnDevelop(t);
  const next = structuredClone(lock);
  next.packages[''].dependencies['left-pad'] = '^1.3.0';
  next.packages['node_modules/left-pad'] = { version: '1.3.0', resolved: 'https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz' };
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(next, null, 2));
  const inputs = await real().dependencyCheckInputs({ dir, base: 'develop' });
  assert.deepEqual(Object.keys(inputs.base.lock?.packages || {}).sort(), ['', 'node_modules/lodash']);
  assert.deepEqual(Object.keys(inputs.head.lock.packages).sort(), ['', 'node_modules/left-pad', 'node_modules/lodash']);
});
