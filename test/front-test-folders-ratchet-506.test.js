// #506 scripts/front-test-folders.js details: the frozen list only shrinks (a listed test that is gone
// or moved is a finding, --write never adds one), the folder named from what the test requires, a
// slow test in test/slow/<suite>/ passes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkFrontTestFolders, FROZEN_FILE, writeFrozen } = require('../scripts/front-test-folders');

const MAP = {
  screen_layer: 4,
  modules: {
    'build/backlog': { layer: 4, files: ['fronts/build/views/backlog/**'], tests: 'fronts/build/test/backlog', globals: [], channels: [] },
    'build/roadmap': { layer: 4, files: ['fronts/build/views/roadmap/**'], tests: 'fronts/build/test/roadmap', globals: [], channels: [] },
  },
};

function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'front-test-ratchet-506-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  write('package.json', JSON.stringify({ name: 'x', private: true, workspaces: ['fronts/*'] }));
  write('fronts/build/package.json', JSON.stringify({ name: '@craftorio/front-build', private: true }));
  write('fronts/build/views/backlog/backlog.js', '// view\n');
  write('fronts/build/views/roadmap/roadmap.js', '// view\n');
  write('fronts/modules.json', JSON.stringify(MAP));
  for (const [file, text] of Object.entries(files)) write(file, text);
  return dir;
}

const frozen = (files) => JSON.stringify({ about: 'test', files });

test('a listed test that is gone or now in its module folder is a finding: the list only shrinks', (t) => {
  const dir = tree(t, {
    'fronts/build/test/old.test.js': '// old\n',
    'fronts/build/test/backlog/moved.test.js': '// moved\n',
    [FROZEN_FILE]: frozen(['fronts/build/test/backlog/moved.test.js', 'fronts/build/test/gone.test.js', 'fronts/build/test/old.test.js']),
  });
  const found = checkFrontTestFolders(dir).map((p) => p.message);
  assert.equal(found.length, 2);
  assert.match(found.join('\n'), /lists fronts\/build\/test\/gone\.test\.js/);
  assert.match(found.join('\n'), /lists fronts\/build\/test\/backlog\/moved\.test\.js/);
});

test('the repository frozen list is sorted, without duplicates, and only holds front tests', () => {
  const { files } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', FROZEN_FILE), 'utf8'));
  assert.equal(Array.isArray(files), true); // empty once every front's tests have moved (#241)
  assert.deepEqual(files, [...new Set(files)].sort());
  assert.deepEqual(files.filter((f) => !/^(fronts\/[^/]+|packages\/(ui-kit|shared))\/test\/.+\.test\.js$/.test(f)), []);
});

test('--write drops the moved tests and never adds a new one', (t) => {
  const dir = tree(t, {
    'fronts/build/test/old.test.js': '// old\n',
    'fronts/build/test/new.test.js': '// new\n',
    [FROZEN_FILE]: frozen(['fronts/build/test/gone.test.js', 'fronts/build/test/old.test.js']),
  });
  assert.equal(writeFrozen(dir), 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, FROZEN_FILE), 'utf8')).files, ['fronts/build/test/old.test.js']);
});

test('the folder named is the module the test requires or names', (t) => {
  const dir = tree(t, {
    'fronts/build/test/by-require.test.js': "require('../views/roadmap/roadmap.js');\n",
    'fronts/build/test/by-name.test.js': "loadApp({ modules: ['build/backlog'] });\n",
  });
  const found = checkFrontTestFolders(dir).map((p) => p.message).join('\n');
  assert.match(found, /by-require\.test\.js .*move it to fronts\/build\/test\/roadmap\//);
  assert.match(found, /by-name\.test\.js .*move it to fronts\/build\/test\/backlog\//);
});

test('a slow front test in test/slow/<suite>/ passes; at test/slow/ it is told to go to slow/<suite>/', (t) => {
  const dir = tree(t, {
    'fronts/build/test/slow/backlog/run.slow.test.js': '// slow\n',
    'fronts/build/test/slow/loose.slow.test.js': '// slow\n',
    'fronts/build/test/fixtures/not-a-test.test.js': '// fixture\n',
  });
  const found = checkFrontTestFolders(dir).map((p) => p.message);
  assert.equal(found.length, 1);
  assert.match(found[0], /loose\.slow\.test\.js .*fronts\/build\/test\/slow\/<suite>\//);
});
