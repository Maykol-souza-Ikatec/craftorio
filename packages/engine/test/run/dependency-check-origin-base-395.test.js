// #395: the dependency check (machine-actions.js real().dependencyCheckInputs) of a run whose base branch exists
// only on origin compares with the ref the run's worktree started from (worktree.js baseRef: origin/<base>), not
// with an empty base. Throwaway repositories in os.tmpdir() (test/worktree-helpers.js): `origin` (bare), `repo`
// (the workspace clone, only `main` as a local branch) and `other` (someone pushing `develop` to origin). Only local
// git and files: the lookups (OSV, npm audit signatures, the registry) are never called here; the step's tests
// (dependency-check-step.js dependencyCheck) answer them with clean results.
// Written before the fix: `git merge-base develop HEAD` and `git show develop:package-lock.json` failed in the
// worktree, the base snapshot was empty and every package of the lockfile read as added.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fixture, git, logger } = require('../worktree-helpers');
const { prepareWorktree } = require('../../engine/worktree');
const { real } = require('../../engine/machine-actions');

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

function addLeftPad(dir) {
  const next = structuredClone(lock);
  next.packages[''].dependencies['left-pad'] = '^1.3.0';
  next.packages['node_modules/left-pad'] = { version: '1.3.0', resolved: 'https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz' };
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...manifest, dependencies: { ...manifest.dependencies, 'left-pad': '^1.3.0' } }, null, 2));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(next, null, 2));
}

test('#395 dependency inputs: one added package leaves the rest of origin/<base>\'s lockfile in the base', async (t) => {
  const { dir } = await remoteRunOnDevelop(t);
  addLeftPad(dir);
  const inputs = await real().dependencyCheckInputs({ dir, base: 'develop' });
  assert.deepEqual(Object.keys(inputs.base.lock?.packages || {}).sort(), ['', 'node_modules/lodash']);
  assert.deepEqual(Object.keys(inputs.head.lock.packages).sort(), ['', 'node_modules/left-pad', 'node_modules/lodash']);
});

// ---- the step (dependency-check-step.js dependencyCheck) on the real adapter, its lookups answered here ----
const { methods } = require('../../engine/run/dependency-check-step');

const quietLookups = {
  osv: async () => [],
  signatures: async (pkgs) => pkgs.map((p) => ({ name: p.name, version: p.version, ok: true })),
  registry: async () => ({}),
  installScript: async () => null,
};

// a run whose worktree is `dir` (remote: its worktree.remote), at its dependency_check step on `base`
function checkStep(t, dir, { remote = true } = {}) {
  const runDir = path.join(path.dirname(dir), 'workspace', 'runs', 'run-395');
  fs.mkdirSync(runDir, { recursive: true });
  const adapter = real();
  const run = {
    ctx: { worktree_dir: dir, steps: {} },
    worktree: { dir, remote },
    runDir,
    wf: { steps: [] },
    abort: new AbortController(),
    machine: { simulated: false, dependencyCheckInputs: async (o) => {
      const inputs = await adapter.dependencyCheckInputs(o);
      return inputs && inputs.lookups ? { ...inputs, lookups: quietLookups } : inputs;
    } },
  };
  run.dependencyApprovals = methods.dependencyApprovals.bind(run);
  return () => methods.dependencyCheck.call(run, { id: 'dependency_check', base: 'develop' });
}

test('#395 dependency_check: base only on origin, unchanged lockfile: no package listed, no gate', async (t) => {
  const { dir } = await remoteRunOnDevelop(t);
  const out = await checkStep(t, dir)();
  assert.notEqual(out.status, 'gate', out.message);
  assert.notEqual(out.status, 'fail', out.message);
  assert.deepEqual(out.packages, []);
});

test('#395 dependency_check: base only on origin, one added package: only that package is listed', async (t) => {
  const { dir } = await remoteRunOnDevelop(t);
  addLeftPad(dir);
  const out = await checkStep(t, dir)();
  assert.equal(out.status, 'gate', out.message);
  assert.deepEqual(out.packages.map((p) => `${p.name}@${p.version}:${p.change}`), ['left-pad@1.3.0:added']);
});

test('#395 dependency_check: a base found neither locally nor on origin says so, with no package list', async (t) => {
  const f = fixture(t, 'canonical');
  const { log } = logger();
  // a remote run with no develop anywhere starts from HEAD (worktree.js baseRef)
  const info = await prepareWorktree({ repo: f.repo, base: 'develop', dir: path.join(f.worktrees, 'run-395'), log, remote: true });
  fs.writeFileSync(path.join(info.dir, 'package.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(info.dir, 'package-lock.json'), JSON.stringify(lock, null, 2));
  const out = await checkStep(t, info.dir)();
  assert.equal(out.status, 'gate');
  assert.deepEqual(out.packages, []);
  assert.match(out.message, /"develop".*origin\/develop/);
  assert.equal(out.message_key, 'engine.dependency_check_base_missing');
  assert.ok(out.not_checked.some((n) => n.includes('"develop"')), JSON.stringify(out.not_checked));
});

test('#395 dependency_check: a local run compares with the local <base>, as before', async (t) => {
  const { dir, repo } = await remoteRunOnDevelop(t);
  // the local develop has one more package than origin/develop: a local run started from it sees nothing new
  git(repo, 'branch', 'develop', 'origin/develop');
  const local = path.join(path.dirname(dir), 'local-checkout');
  git(repo, 'worktree', 'add', '-q', local, 'develop');
  addLeftPad(local);
  git(local, 'add', '-A');
  git(local, 'commit', '-q', '-m', 'left-pad');
  git(local, 'checkout', '-q', '--detach');
  const out = await checkStep(t, local, { remote: false })();
  assert.deepEqual(out.packages, []);
  // the same checkout as a remote run compares with origin/develop: left-pad is new there
  const remoteOut = await checkStep(t, local, { remote: true })();
  assert.deepEqual(remoteOut.packages.map((p) => p.name), ['left-pad']);
});
