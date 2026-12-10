// #166 the real machine adapter's dependency_check inputs (machine-actions.js real().dependencyCheckInputs):
// the head and merge-base snapshots of a checkout and the registries its .npmrc names (`registry=` and the
// scoped `@scope:registry=`, e.g. GitHub Packages), which the guard takes as "from the registry". Only local
// git and files: the lookups (OSV, npm audit signatures, the registry) are never called here.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { real } = require('../../engine/machine-actions');

function repoOf(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-inputs-166-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sh = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });
  sh('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'app', dependencies: { lodash: '^4.17.21' } }));
  sh('add', '-A');
  sh('commit', '-q', '-m', 'base');
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return dir;
}

test('#166 dependency inputs: the .npmrc registry= and scoped @scope:registry= lines are the registries', async (t) => {
  const dir = repoOf(t, {
    '.npmrc': 'registry=https://npm.example.com/\n@acme:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=x\n',
  });
  const inputs = await real().dependencyCheckInputs({ dir, base: 'main' });
  assert.deepEqual(Array.from(inputs.registries), ['https://npm.example.com/', 'https://npm.pkg.github.com']);
});

test('#166 dependency inputs: no .npmrc gives no project registries', async (t) => {
  const dir = repoOf(t, {});
  const inputs = await real().dependencyCheckInputs({ dir, base: 'main' });
  assert.deepEqual(Array.from(inputs.registries), []);
});

test('#166 dependency inputs: head reads the checkout, base the merge-base commit', async (t) => {
  const dir = repoOf(t, {
    'package.json': JSON.stringify({ name: 'app', dependencies: { lodash: '^4.17.21', lodahs: '1.0.0' } }),
  });
  const inputs = await real().dependencyCheckInputs({ dir, base: 'main' });
  assert.deepEqual(Object.keys(inputs.head.manifest.dependencies), ['lodash', 'lodahs']);
  assert.deepEqual(Object.keys(inputs.base.manifest.dependencies), ['lodash']);
  assert.equal(inputs.base.lock, null);
});

test('#510 dependency inputs: with no root package.json, each subfolder\'s manifest and lock are read (head and base), their dependencies direct', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-inputs-510-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sh = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), JSON.stringify(data)); };
  sh('init', '-q', '-b', 'main');
  write('backend/package.json', { name: 'backend', devDependencies: { vitest: '^2.0.0' } });
  write('backend/package-lock.json', { lockfileVersion: 3, packages: { '': { name: 'backend', devDependencies: { vitest: '^2.0.0' } }, 'node_modules/vitest': { version: '2.0.0' } } });
  write('frontend/package.json', { name: 'frontend', dependencies: { react: '^18.0.0' } });
  sh('add', '-A');
  sh('commit', '-q', '-m', 'base');
  write('backend/package.json', { name: 'backend', dependencies: { lodahs: '1.0.0' }, devDependencies: { vitest: '^2.0.0' } });
  write('backend/package-lock.json', { lockfileVersion: 3, packages: { '': { name: 'backend' }, 'node_modules/vitest': { version: '2.0.0' }, 'node_modules/lodahs': { version: '1.0.0' } } });
  write('frontend/package.json', { name: 'frontend', dependencies: { react: '^18.0.0', 'left-pad': '^1.3.0' } });

  const inputs = await real().dependencyCheckInputs({ dir, base: 'main' });
  assert.ok(inputs, 'not skipped as "the project has no package.json"');
  const { diffDependencies } = require('../../domains/security/dependency-guard');
  const changed = diffDependencies({ base: inputs.base, head: inputs.head }).map((p) => `${p.name}@${p.version}${p.direct ? ' direct' : ''}`);
  assert.deepEqual(changed, ['left-pad@1.3.0 direct', 'lodahs@1.0.0 direct']);
});

test('#166 dependency inputs: a checkout without package.json gives null', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-inputs-166-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(await real().dependencyCheckInputs({ dir, base: 'main' }), null);
});
