// #175 scope module, review findings: a changed test helper or fixture (no module's source, no test)
// selects what the import graph reaches from it, as today; a module holding a file the service loads by
// listing a folder (service/fronts.js serviceFiles: service/areas|channels, fronts/<id>/areas|channels)
// has the service module as a direct consumer; ownerOf is the rule scripts/test-owner-rule.js checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests, ownerOf } = require('../../engine/affected-tests');

const E = 'packages/engine';
const MAP = {
  modules: {
    backlog: { layer: 7, paths: ['domains/backlog/'] },
    monitor: { layer: 9, paths: ['fronts/ai/'] },
    service: { layer: 12, paths: ['service/'] },
    roadmap: { layer: 8, paths: ['domains/roadmap/'] },
    plan: { layer: 9, paths: ['fronts/plan/'] },
  },
};
const FILES = {
  'package.json': '{"name":"fx","private":true}\n',
  [`${E}/package.json`]: '{"name":"@fx/engine"}\n',
  [`${E}/modules.json`]: `${JSON.stringify(MAP)}\n`,
  [`${E}/domains/backlog/store.js`]: 'module.exports = 1;\n',
  [`${E}/domains/roadmap/map.js`]: 'module.exports = 1;\n',
  [`${E}/fronts/ai/channels/watch.js`]: 'module.exports = 1;\n',
  [`${E}/service/index.js`]: 'module.exports = 1;\n',
  [`${E}/service/areas/health.js`]: 'module.exports = 1;\n',
  [`${E}/domains/roadmap/areas/board.js`]: 'module.exports = 1;\n',
  [`${E}/fronts/plan/areas/board.js`]: 'module.exports = 1;\n',
  [`${E}/test/plan/board.test.js`]: "require('../../fronts/plan/areas/board');\n",
  [`${E}/test/helpers/fixture.js`]: 'module.exports = 1;\n',
  [`${E}/test/backlog/store.test.js`]: "require('../../domains/backlog/store');\n",
  [`${E}/test/roadmap/map.test.js`]: "require('../../domains/roadmap/map');\nrequire('../helpers/fixture');\n",
  [`${E}/test/monitor/watch.test.js`]: "require('../../fronts/ai/channels/watch');\n",
  [`${E}/test/service/index.test.js`]: "require('../../service/index');\n",
};

function repo(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-support-175-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const [f, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

test('#175 a changed test helper selects the tests that import it, as today', (t) => {
  const r = affectedTests({ root: repo(t), changed: [`${E}/test/helpers/fixture.js`], scope: 'module' });
  assert.equal(r.mode, 'module');
  assert.deepEqual(r.files, [`${E}/test/roadmap/map.test.js`]);
  assert.match(r.reasons[`${E}/test/roadmap/map.test.js`], /imports packages\/engine\/test\/helpers\/fixture\.js/);
});

test('#175 a module holding a file the service loads by listing a folder has the service as a direct consumer', (t) => {
  const r = affectedTests({ root: repo(t), changed: [`${E}/fronts/ai/channels/watch.js`], scope: 'module' });
  assert.equal(r.mode, 'module');
  assert.deepEqual(r.files, [`${E}/test/monitor/watch.test.js`, `${E}/test/service/index.test.js`]);
  assert.equal(r.reasons[`${E}/test/service/index.test.js`], 'consumer of monitor: service');
});

test('#175 a front\'s areas folder (fronts/<id>/areas) is loaded by the service too: the service is its module\'s consumer', (t) => {
  const r = affectedTests({ root: repo(t), changed: [`${E}/fronts/plan/areas/board.js`], scope: 'module' });
  assert.equal(r.mode, 'module');
  assert.deepEqual(r.files, [`${E}/test/plan/board.test.js`, `${E}/test/service/index.test.js`]);
  assert.equal(r.reasons[`${E}/test/plan/board.test.js`], 'module plan');
  assert.equal(r.reasons[`${E}/test/service/index.test.js`], 'consumer of plan: service');
});

test('#175 a changed service/areas file selects the service\'s own tests, never as its own consumer', (t) => {
  const r = affectedTests({ root: repo(t), changed: [`${E}/service/areas/health.js`], scope: 'module' });
  assert.equal(r.mode, 'module');
  assert.deepEqual(r.files, [`${E}/test/service/index.test.js`]);
  assert.equal(r.reasons[`${E}/test/service/index.test.js`], 'module service');
});

test('#175 an areas folder outside service/ and fronts/<id>/ is not loaded by the service: no service consumer', (t) => {
  const r = affectedTests({ root: repo(t), changed: [`${E}/domains/roadmap/areas/board.js`], scope: 'module' });
  assert.equal(r.mode, 'module');
  assert.deepEqual(r.files, [`${E}/test/roadmap/map.test.js`]);
});

test('#175 ownerOf: test/<module>/ and test/slow/<module>/', () => {
  assert.equal(ownerOf(`${E}/test/backlog/store.test.js`), 'backlog');
  assert.equal(ownerOf(`${E}/test/slow/run/x.slow.test.js`), 'run');
});
