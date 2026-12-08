// #166 (developer's tests, review round 3): packages that ask for attention are listed first and never cut from
// the prompts or the gate card; "from the registry" is judged by the tarball's host (the public registry or the
// project's .npmrc registries), not by the URL's shape; a direct alias and a transitive copy of the same
// name@version keep the direct entry. Pure: the lookups are injected.
const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../../domains/security/dependency-guard');

const snap = (deps, entries) => ({
  manifest: { name: 'app', dependencies: deps },
  lock: { lockfileVersion: 3, packages: { '': { name: 'app', dependencies: deps }, ...entries } },
});
const reg = (name, version, host = 'registry.npmjs.org') => `https://${host}/${name}/-/${name}-${version}.tgz`;
const clean = { osv: async () => [], signatures: async (pkgs) => pkgs.map((p) => ({ ...p, ok: true })), registry: async () => ({}), installScript: async () => null };

test('45 new transitive packages: the one with an install script leads, the list cuts only clean ones', async () => {
  const entries = { 'node_modules/aaa-root': { version: '1.0.0', resolved: reg('aaa-root', '1.0.0') } };
  for (let i = 0; i < 45; i++) {
    const name = `pkg-${String(i).padStart(2, '0')}`;
    entries[`node_modules/${name}`] = { version: '1.0.0', resolved: reg(name, '1.0.0'), ...(i === 38 ? { hasInstallScript: true } : {}) };
  }
  const r = await guard.checkDependencies({
    base: snap({}, {}), head: snap({ 'aaa-root': '^1.0.0' }, entries),
    lookups: { ...clean, installScript: async (name) => (name === 'pkg-38' ? 'node steal.js' : null) },
  });
  assert.equal(r.status, 'gate');
  assert.deepEqual(r.packages.slice(0, 2).map((p) => p.name), ['pkg-38', 'aaa-root']);
  assert.equal(r.attention, 2);
  assert.match(r.message, /pkg-38@1\.0\.0.*node steal\.js/);
  assert.match(r.message, /- and 16 more/);
  assert.match(guard.gateLines(r), /pkg-38/);
});

test('more packages asking for attention than the cap: all of them are listed', async () => {
  const entries = {};
  for (let i = 0; i < 35; i++) entries[`node_modules/w-${i}`] = { version: '1.0.0', resolved: reg(`w-${i}`, '1.0.0'), hasInstallScript: true };
  const r = await guard.checkDependencies({ base: snap({}, {}), head: snap({}, entries), lookups: { ...clean, installScript: async () => 'node x.js' } });
  assert.equal(r.attention, 35);
  assert.doesNotMatch(r.message, /more/);
});

test('a tarball on another host shaped like a registry URL is not from the registry', async () => {
  const base = snap({ y: '^1.0.0' }, { 'node_modules/y': { version: '1.0.0', resolved: reg('y', '1.0.0') } });
  const head = snap({ y: '^1.0.1' }, { 'node_modules/y': { version: '1.0.1', resolved: reg('y', '1.0.1', 'evil.example.com') } });
  const r = await guard.checkDependencies({ base, head, lookups: clean });
  assert.deepEqual(r.packages[0].warnings, ['not_from_registry']);
  assert.equal(r.status, 'gate');
});

test("the project's registry (any URL shape, e.g. GitHub Packages) is from the registry", async () => {
  const url = 'https://npm.pkg.github.com/download/@o/y/1.0.1/abc123';
  const base = snap({ '@o/y': '^1.0.0' }, { 'node_modules/@o/y': { version: '1.0.0', resolved: 'https://npm.pkg.github.com/download/@o/y/1.0.0/def' } });
  const head = snap({ '@o/y': '^1.0.1' }, { 'node_modules/@o/y': { version: '1.0.1', resolved: url } });
  const r = await guard.checkDependencies({ base, head, lookups: clean, registries: ['https://npm.pkg.github.com/'] });
  assert.deepEqual(r.packages[0].warnings, []);
  assert.equal(r.status, 'pass');
  const without = await guard.checkDependencies({ base, head, lookups: clean });
  assert.deepEqual(without.packages[0].warnings, ['not_from_registry']);
});

test('a direct alias and a transitive copy of the same name@version keep the direct alias, whatever the lock order', () => {
  const head = snap({ aaa: 'npm:zzz@1.0.0' }, {
    'node_modules/aaa': { name: 'zzz', version: '1.0.0', resolved: reg('zzz', '1.0.0') },
    'node_modules/zzz': { version: '1.0.0', resolved: reg('zzz', '1.0.0') },
  });
  const [p] = guard.diffDependencies({ base: snap({}, {}), head });
  assert.equal(p.name, 'zzz');
  assert.equal(p.alias, 'aaa');
  assert.equal(p.direct, true);
});

// ---- #438: the dependency gate's recommendation (filter dependency_advice) -----------------------------------

const pkg = (over = {}) => ({ name: 'left-pad', version: '1.3.0', direct: false, change: 'updated', malicious: [], warnings: [], advisories: [], signature: 'ok', approved: false, ...over });
const advice = (packages, extra = {}) => guard.gateAdvice({ kind: 'dependency_check', packages, not_checked: [], ...extra });

test('#438 gateAdvice: clean updates and a new direct dependency with a reason recommend approving (clean)', () => {
  assert.equal(advice([pkg(), pkg({ name: 'zod', direct: true, change: 'added', reason: 'validates the config file' })]), 'clean');
});

test('#438 gateAdvice: a new direct dependency without a stated reason gives no_reason', () => {
  assert.equal(advice([pkg({ name: 'zod', direct: true, change: 'added', reason: '  ' })]), 'no_reason');
  assert.equal(advice([pkg({ name: 'zod', direct: true, change: 'added' })]), 'no_reason');
});

test('#438 gateAdvice: a new direct dependency with an OSV advisory (not MAL-) and a reason recommends refusing (warnings)', () => {
  const p = pkg({ name: 'zod', direct: true, change: 'added', reason: 'validates the config file', advisories: [{ id: 'GHSA-xxxx-yyyy-zzzz', summary: 'ReDoS' }] });
  assert.equal(advice([p]), 'warnings');
});

test('#438 gateAdvice: a malicious package, a failed signature or a warning recommends refusing (warnings)', () => {
  assert.equal(advice([pkg({ malicious: [{ id: 'MAL-2026-1' }] })]), 'warnings');
  assert.equal(advice([pkg({ signature: 'failed' })]), 'warnings');
  assert.equal(advice([pkg({ warnings: ['install script'] })]), 'warnings');
});

test('#438 gateAdvice: a check that did not run recommends refusing (warnings)', () => {
  assert.equal(advice([pkg()], { not_checked: ['osv'] }), 'warnings');
});

test('#438 gateAdvice: a package already approved in the run does not pull the advice to warnings or no_reason', () => {
  assert.equal(advice([pkg({ warnings: ['install script'], advisories: [{ id: 'GHSA-a' }], approved: true }), pkg()]), 'clean');
  assert.equal(advice([pkg({ name: 'zod', direct: true, change: 'added', approved: true })]), 'clean');
});

test('#438 gateAdvice: empty when the step is not a dependency check', () => {
  assert.equal(guard.gateAdvice(null), '');
  assert.equal(guard.gateAdvice({ kind: 'other' }), '');
});
