// #505: every screen file under fronts/*/views/ is in some E2E suite's `sources`; `npm run check`
// (rule `e2e-screen-files`) names the ones that are not. Fixtures are temp folders.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkE2eScreenFiles } = require('../scripts/e2e-screen-files');
const { RULES } = require('../scripts/check');

const ROOT = path.join(__dirname, '..');
const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true, maxRetries: 3 }); });

function fixture(files, sources = ['fronts/build/views/runs/**']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-screen-files-'));
  roots.push(root);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), '');
  }
  fs.writeFileSync(path.join(root, 'e2e-suites.json'), JSON.stringify({ suites: [{ front: 'build', suite: 'runs', folder: 'fronts/build/features/runs', sources }] }));
  return root;
}

test('a mapped screen file passes', () => {
  assert.deepEqual(checkE2eScreenFiles(fixture(['fronts/build/views/runs/runs.js', 'fronts/build/views/runs/runs.css'])), []);
});

test('a new screen file in no suite fails, named', () => {
  const found = checkE2eScreenFiles(fixture(['fronts/build/views/runs/runs.js', 'fronts/build/views/other/other.js']));
  assert.equal(found.length, 1);
  assert.equal(found[0].file, 'fronts/build/views/other/other.js');
  assert.match(found[0].message, /^fronts\/build\/views\/other\/other\.js: is in no suite's "sources"/);
});

test('files outside fronts/*/views/ are not screen files', () => {
  assert.deepEqual(checkE2eScreenFiles(fixture(['fronts/build/features/x.js', 'fronts/build/views/runs/a.js'])), []);
});

test('a repository without e2e-suites.json has nothing to check', () => {
  const root = fixture(['fronts/build/views/other/other.js']);
  fs.rmSync(path.join(root, 'e2e-suites.json'));
  assert.deepEqual(checkE2eScreenFiles(root), []);
});

test('npm run check runs the rule, and this repository passes it', () => {
  assert.equal(RULES.some(([name]) => name === 'e2e-screen-files'), true);
  assert.deepEqual(checkE2eScreenFiles(ROOT), []);
});
