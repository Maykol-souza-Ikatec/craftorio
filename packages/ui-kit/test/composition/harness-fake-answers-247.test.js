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
