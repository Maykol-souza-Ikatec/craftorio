// #174 every engine test file has one owning module: `npm run check` (scripts/check.js, rule
// test-owners; scripts/test-owner-rule.js) fails for a `*.test.js` at the root of packages/engine/test/
// or in a folder that is no module, naming the file; a test in test/<module>/ or test/slow/<module>/
// passes, and so does what holds no test (fixtures/, helpers/, a helper file at the root).
// The repository's own engine tests all pass the rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MODULES, checkTestOwners } = require('../scripts/test-owner-rule');

const REPO = path.join(__dirname, '..');
const T = 'packages/engine/test';

function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-owner-174-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), '// test\n');
  }
  return dir;
}

test('a test file at the root of the engine tests has no owner, and the finding names it', (t) => {
  const dir = tree(t, [`${T}/loose-1.test.js`]);
  const found = checkTestOwners(dir);
  assert.equal(found.length, 1);
  assert.equal(found[0].file, `${T}/loose-1.test.js`);
  assert.match(found[0].message, /packages\/engine\/test\/loose-1\.test\.js has no owning module/);
});

test('a test file in a folder that is no module is a finding, named with its folder', (t) => {
  const dir = tree(t, [`${T}/misc/a.test.js`, `${T}/slow/misc/b.slow.test.js`]);
  const found = checkTestOwners(dir).map((f) => f.message);
  assert.equal(found.length, 2);
  assert.match(found[0], /test\/misc\/a\.test\.js sits in "misc", which is no module/);
  assert.match(found[1], /test\/slow\/misc\/b\.slow\.test\.js sits in "misc", which is no module/);
});

test('a slow test directly in slow/ has no owner either', (t) => {
  const dir = tree(t, [`${T}/slow/x.slow.test.js`]);
  const found = checkTestOwners(dir);
  assert.equal(found.length, 1);
  assert.match(found[0].message, /test\/slow\/x\.slow\.test\.js has no owning module: move it to packages\/engine\/test\/slow\/<module>\//);
});

test('tests in a module folder, in slow/<module>/ and below a module pass; fixtures, helpers and helper files are no tests', (t) => {
  const dir = tree(t, [
    `${T}/run/a.test.js`, `${T}/slow/run/b.slow.test.js`, `${T}/service/contract/c.test.js`,
    `${T}/fixtures/d.test.js`, `${T}/helpers/e.test.js`, `${T}/engine-helpers.js`,
  ]);
  assert.deepEqual(checkTestOwners(dir), []);
});

test('a checkout without engine tests has nothing to check', (t) => {
  assert.deepEqual(checkTestOwners(tree(t, ['package.json'])), []);
});

test('MODULES is one module per line, sorted, with no duplicate', () => {
  assert.deepEqual([...MODULES].sort(), MODULES);
  assert.equal(new Set(MODULES).size, MODULES.length);
});

test('every engine test file of this repository sits in a module folder', () => {
  assert.deepEqual(checkTestOwners(REPO).map((f) => f.message), []);
});

test('npm run check runs the rule, and a loose test shows as "test-owners: <file> ..."', async (t) => {
  const dir = tree(t, [`${T}/loose-2.test.js`]);
  const { runChecks, RULES } = require('../scripts/check');
  const lines = await runChecks(dir, RULES.filter(([name]) => name === 'test-owners'));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^test-owners: packages\/engine\/test\/loose-2\.test\.js has no owning module/);
});
