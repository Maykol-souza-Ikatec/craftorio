// #247 (acceptance tests written before the code): the page harness records the fake answers a test
// gives, per method, so a screen's contract test can check them against the channels' result schemas.
//
// Seam (packages/ui-kit/test/renderer-app-harness.js, loadApp): app.answersTo(name), next to
// app.callsTo(name): the values the test's own `api` overrides answered for `name`, in call order (a
// promise's resolved value; a non-function override's value as it is when read); the harness's own
// defaults (null, [] for list*) are not the test's answers and are not recorded.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../renderer-app-harness');

const plain = (v) => JSON.parse(JSON.stringify(v));

test('#247 the harness records the answers of a test\'s fake api methods, per method and in order', async () => {
  let n = 0;
  const app = loadApp({
    api: {
      getBacklog: async (id) => ({ projectId: id, items: [{ id: `i${++n}` }] }),
      listProjects: () => [{ id: 'p1', name: 'One' }],
    },
  });
  await app.run("window.api.getBacklog('p1')");
  await app.run("window.api.getBacklog('p2')");
  await app.run('window.api.listProjects()');
  await app.settle(5);
  assert.equal(typeof app.answersTo, 'function', 'app.answersTo(name)');
  assert.deepEqual(plain(app.answersTo('getBacklog')), [
    { projectId: 'p1', items: [{ id: 'i1' }] },
    { projectId: 'p2', items: [{ id: 'i2' }] },
  ]);
  assert.deepEqual(plain(app.answersTo('listProjects')), [[{ id: 'p1', name: 'One' }]]);
});

test('#247 a method the test does not fake has no recorded answer', async () => {
  const app = loadApp({ api: { getBacklog: async () => ({ items: [] }) } });
  await app.run('window.api.listReleases()');
  await app.settle(5);
  assert.equal(typeof app.answersTo, 'function', 'app.answersTo(name)');
  assert.deepEqual(plain(app.answersTo('listReleases')), []);
  assert.deepEqual(plain(app.answersTo('getBacklog')), []);
});

// The process hook (beforeExit): a page test file whose fake answers drift from their channel's
// schema.result exits 1 and prints the test file and the field; one whose fakes match exits 0.
// app:info (appInfo) requires `simulationOnly` in packages/contract/contract.json.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HARNESS = path.join(__dirname, '..', 'renderer-app-harness.js');

function runPageTest(t, name, fake) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fake-answers-hook-247-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const file = path.join(dir, name);
  fs.writeFileSync(file, [
    `const { loadApp } = require(${JSON.stringify(HARNESS)});`,
    `const app = loadApp({ api: { appInfo: async () => (${fake}) } });`,
    "app.run('window.api.appInfo()');",
    '',
  ].join('\n'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = spawnSync(process.execPath, [file], { env, encoding: 'utf8', timeout: 120000 });
  return { status: out.status, stderr: String(out.stderr || '') };
}

test('#247 a page test file whose fake answer misses a required field fails, naming the test and the field', (t) => {
  const { status, stderr } = runPageTest(t, 'drifted-app-info.test.js', "{ version: '1.0.0' }");
  assert.equal(status, 1, stderr);
  assert.match(stderr, /drifted-app-info\.test\.js/, 'names the test file');
  assert.match(stderr, /simulationOnly/, 'names the missing field');
  assert.match(stderr, /appInfo|app:info/, 'names the channel');
});

test('#247 a page test file whose fake answers match their channels exits cleanly', (t) => {
  const { status, stderr } = runPageTest(t, 'matching-app-info.test.js', "{ version: '1.0.0', simulationOnly: true }");
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stderr, /#247/);
});
