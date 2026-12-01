// #166 (developer's tests): an aliased package (`lodash@npm:<other>`, the lock entry's `name`) is checked by its
// real name, a source outside the registry is a warning, and a package OSV or the signatures did not check reads
// "not checked", never "clean". Pure: the lookups are injected.
const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../../domains/security/dependency-guard');

const snap = (deps, entries) => ({
  manifest: { name: 'app', dependencies: deps },
  lock: { lockfileVersion: 3, packages: { '': { name: 'app', dependencies: deps }, ...entries } },
});
const reg = (name, version) => `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`;
const clean = { osv: async () => [], signatures: async (pkgs) => pkgs.map((p) => ({ ...p, ok: true })), registry: async () => ({}), installScript: async () => null };

test('lockEntries: the real name of an alias, its folder, skipping links and entries without a version', () => {
  const out = guard.lockEntries({
    '': { name: 'app' },
    'node_modules/lodash': { name: 'evil-pkg', version: '1.0.0', resolved: reg('evil-pkg', '1.0.0') },
    'node_modules/a/node_modules/b': { version: '2.0.0', hasInstallScript: true },
    'node_modules/linked': { link: true, resolved: 'packages/x' },
    'node_modules/nover': {},
  });
  assert.deepEqual(out.map((e) => [e.name, e.folder, e.version, e.hasInstallScript]), [['evil-pkg', 'lodash', '1.0.0', false], ['b', 'b', '2.0.0', true]]);
});

test('an alias swapped to a malicious package fails the step under its real name, as a new direct package', async () => {
  const base = snap({ lodash: '^4.17.21' }, { 'node_modules/lodash': { version: '4.17.21', resolved: reg('lodash', '4.17.21') } });
  const head = snap({ lodash: 'npm:evil-pkg@1.0.0' }, { 'node_modules/lodash': { name: 'evil-pkg', version: '1.0.0', resolved: reg('evil-pkg', '1.0.0') } });
  const asked = [];
  const r = await guard.checkDependencies({
    base, head,
    lookups: { ...clean, osv: async (pkgs) => pkgs.filter((p) => p.name === 'evil-pkg').map((p) => ({ name: p.name, version: p.version, ids: ['MAL-2026-1'] })), registry: async (name) => { asked.push(name); return {}; } },
  });
  assert.equal(r.status, 'fail');
  const p = r.packages[0];
  assert.deepEqual([p.name, p.alias, p.change, p.direct], ['evil-pkg', 'lodash', 'added', true]);
  assert.deepEqual(asked, ['evil-pkg']);
  assert.match(guard.packageLine(p), /evil-pkg@1\.0\.0 \(as lodash, added, direct\)/);
});

test('a package from git or a tarball outside the registry is a warning (gate)', async () => {
  const base = snap({}, {});
  const head = snap({ x: 'github:o/x' }, { 'node_modules/x': { version: '1.0.0', resolved: 'git+ssh://git@github.com/o/x.git#abc' } });
  const r = await guard.checkDependencies({ base, head, lookups: clean });
  assert.equal(r.status, 'gate');
  assert.deepEqual(r.packages[0].warnings, ['not_from_registry']);
  assert.match(guard.packageLine(r.packages[0]), /not from the registry \(git\+ssh/);
});

test('a package OSV did not check reads "not checked", not "clean"', async () => {
  const base = snap({ y: '^1.0.0' }, { 'node_modules/y': { version: '1.0.0', resolved: reg('y', '1.0.0') } });
  const head = snap({ y: '^1.0.1' }, { 'node_modules/y': { version: '1.0.1', resolved: reg('y', '1.0.1') } });
  const r = await guard.checkDependencies({ base, head, lookups: { ...clean, osv: async () => { throw new Error('no osv-scanner'); } } });
  assert.equal(r.status, 'gate');
  assert.equal(r.packages[0].osv, 'not_checked');
  assert.match(guard.packageLine(r.packages[0]), /: not checked$/);
  const ok = await guard.checkDependencies({ base, head, lookups: clean });
  assert.match(guard.packageLine(ok.packages[0]), /: clean$/);
});
