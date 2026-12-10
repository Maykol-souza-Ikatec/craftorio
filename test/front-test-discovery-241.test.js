// #241 characterization: before the front's tests move into module folders (fronts/<front>/test/<suite>/,
// packages/ui-kit/test/<module>/), pin how the repository finds a front test wherever it sits in a
// workspace's test/ folder: the runner (scripts/test.js --workspace) walks every subfolder but fixtures/,
// the slow tier is any slow/ folder at any depth, and the affected selection and the code → tests map
// reach a test in a nested folder as they reach one at the root of test/. Fixture trees only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { affectedTests, classifyFailures, isSlow, isTest, testMap } = require('../packages/engine/engine/affected-tests');
const { testTier, testTimeoutMs } = require('../packages/engine/engine/test-timeouts');

const root = path.join(__dirname, '..');

function tree(t, prefix, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), body);
  }
  return dir;
}

const passing = (name) => `const test = require('node:test');\ntest(${JSON.stringify(name)}, () => {});\n`;

function runWorkspace(dir) {
  const env = { ...process.env, CRAFTORIO_AGENT_MODE: '0' };
  for (const k of ['NODE_TEST_CONTEXT', 'CRAFTORIO_TEST_SHARD', 'CRAFTORIO_TEST_FILES', 'CRAFTORIO_TEST_TIMEOUT_MS']) delete env[k];
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'test.js'), '--workspace', dir], { cwd: dir, env, encoding: 'utf8', timeout: 240000 });
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
}

test('#241 the runner of a workspace runs its tests in every subfolder of test/ but fixtures/', { timeout: 240000 }, (t) => {
  const dir = tree(t, 'front-discovery-241-', {
    'test/flat-241.test.js': passing('pin-241 flat at the root of test'),
    'test/backlog/kanban-241.test.js': passing('pin-241 in a suite folder'),
    'test/run/chat/deep-241.test.js': passing('pin-241 two folders deep'),
    'test/helpers/helper-241.test.js': passing('pin-241 in a helpers folder'),
    'test/slow/backlog/whole-241.slow.test.js': passing('pin-241 in slow/<suite>'),
    'test/fixtures/fixture-241.test.js': passing('pin-241 in fixtures'),
    'test/backlog/fixtures/nested-fixture-241.test.js': passing('pin-241 in a nested fixtures folder'),
    'test/backlog/not-a-test-241.js': passing('pin-241 not a test file'),
  });
  const r = runWorkspace(dir);
  assert.equal(r.code, 0, r.out.slice(-3000));
  const header = r.out.match(/== Unit tests \((\d+) file\(s\)/);
  assert.equal(header?.[1], '5', `five test files found: ${r.out.slice(0, 2000)}`);
  for (const name of ['flat at the root of test', 'in a suite folder', 'two folders deep', 'in a helpers folder', 'in slow/<suite>']) {
    assert.ok(r.out.includes(`pin-241 ${name}`), `ran the test ${name}`);
  }
  for (const name of ['in fixtures', 'in a nested fixtures folder', 'not a test file']) {
    assert.equal(r.out.includes(`pin-241 ${name}`), false, `did not run the test ${name}`);
  }
});

test('#241 a slow/ folder at any depth of a front test folder is the integration tier', () => {
  const cases = {
    'fronts/build/test/slow/run/run-chat.slow.test.js': 'integration',
    'fronts/build/test/slow/run/chat.test.js': 'integration',
    'fronts/build/test/run/slow/chat.test.js': 'integration',
    'fronts/build/test/run/chat.slow.test.js': 'integration',
    'fronts\\build\\test\\slow\\run\\chat.test.js': 'integration',
    'fronts/build/test/run/chat.test.js': 'unit',
    'fronts/build/test/run/run-chat.test.js': 'unit',
    'packages/ui-kit/test/run-kit/slowness.test.js': 'unit',
    'packages/ui-kit/test/frame/frame.test.js': 'unit',
  };
  for (const [file, tier] of Object.entries(cases)) assert.equal(testTier(file), tier, file);
  assert.equal(isSlow('fronts/build/test/slow/run/chat.test.js'), true);
  assert.equal(isSlow('fronts/build/test/run/chat.test.js'), false);
  const env = {};
  assert.ok(testTimeoutMs('fronts/build/test/slow/run/chat.test.js', env) > testTimeoutMs('fronts/build/test/run/chat.test.js', env));
});

test('#241 a test file is a test wherever it sits, but never under fixtures/ or node_modules/', () => {
  assert.equal(isTest('fronts/build/test/backlog/kanban.test.js'), true);
  assert.equal(isTest('fronts/build/test/kanban.test.js'), true);
  assert.equal(isTest('packages/ui-kit/test/frame/frame.test.js'), true);
  assert.equal(isTest('fronts/plan/test/fixtures/kanban.test.js'), false);
  assert.equal(isTest('fronts/build/test/backlog/helper.js'), false);
});

function gitTree(t) {
  const dir = tree(t, 'front-affected-241-', {
    'package.json': '{ "name": "pin-241", "private": true }\n',
    'fronts/demo/src/board.js': 'module.exports = { board: () => 1 };\n',
    'fronts/demo/src/other.js': 'module.exports = { other: () => 2 };\n',
    'fronts/demo/test/flat-board.test.js': "require('../src/board.js');\n",
    'fronts/demo/test/board/board.test.js': "require('../../src/board.js');\n",
    'fronts/demo/test/board/view/deep-board.test.js': "const helper = require('../helper.js');\n",
    'fronts/demo/test/board/helper.js': "module.exports = require('../../src/board.js');\n",
    'fronts/demo/test/slow/board/whole-board.slow.test.js': "require('../../../src/board.js');\n",
    'fronts/demo/test/fixtures/board.test.js': "require('../../src/board.js');\n",
    'fronts/demo/test/other/other.test.js': "require('../../src/other.js');\n",
  });
  const git = spawnSync('git', ['init', '-q', dir], { encoding: 'utf8' });
  assert.equal(git.status, 0, git.stderr);
  return dir;
}

test('#241 the affected selection reaches a front test in a module folder as one at the root of test/', (t) => {
  const dir = gitTree(t);
  const sel = affectedTests({ root: dir, changed: ['fronts/demo/src/board.js'], remote: false });
  assert.equal(sel.mode, 'affected', sel.why);
  assert.deepEqual(sel.files, [
    'fronts/demo/test/board/board.test.js',
    'fronts/demo/test/board/view/deep-board.test.js',
    'fronts/demo/test/flat-board.test.js',
  ]);
  assert.deepEqual(sel.slow, ['fronts/demo/test/slow/board/whole-board.slow.test.js']);
  assert.equal(sel.total, 4);
  assert.match(sel.reasons['fronts/demo/test/board/board.test.js'], /fronts\/demo\/src\/board\.js/);
});

test('#241 a failure in a nested front test that reaches no changed file is outside the change', (t) => {
  const dir = gitTree(t);
  const out = classifyFailures({
    root: dir,
    changed: ['fronts/demo/src/board.js'],
    failures: [{ test: 'a', file: 'fronts/demo/test/other/other.test.js' }, { test: 'b', file: 'fronts/demo/test/board/board.test.js' }],
  });
  assert.deepEqual(out.map((f) => f.class), ['outside the change', 'in the change']);
});

test('#241 the code → tests map lists a nested front test under the source it imports', (t) => {
  const dir = gitTree(t);
  const map = testMap({ root: dir });
  assert.equal(map.mode, 'graph', map.why);
  assert.deepEqual(Object.keys(map.sources), ['fronts/demo/src/board.js', 'fronts/demo/src/other.js']);
  assert.deepEqual(map.sources['fronts/demo/src/board.js'], {
    direct: [
      'fronts/demo/test/board/board.test.js',
      'fronts/demo/test/flat-board.test.js',
      'fronts/demo/test/slow/board/whole-board.slow.test.js',
    ],
    transitive: ['fronts/demo/test/board/view/deep-board.test.js'],
  });
  assert.deepEqual(map.sources['fronts/demo/src/other.js'], { direct: ['fronts/demo/test/other/other.test.js'], transitive: [] });
});
