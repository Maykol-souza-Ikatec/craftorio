// #520: the suite's module scope (#175) must read the engine's module map that exists: the one of the
// layer rule (scripts/layers.js moduleMap, #173), generated into packages/engine/modules.json. affected-tests.js
// read that file while the repository never had it, so every `scope: module` round fell back to the import
// graph with "by import graph: no module map (packages/engine/modules.json)".
// Seam: affectedTests({ root, changed, scope: 'module' }), on this repository and on a fixture project
// (`changed` is given: no git diff needed, and no base means no contract hashes).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');

const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const E = 'packages/engine';
const shown = (sel) => JSON.stringify({ mode: sel.mode, why: sel.why, reasons: sel.reasons }).slice(0, 4000);

test('#520 a change in one engine module of this repository selects by module, not "no module map"', () => {
  const sel = affectedTests({ root: REPO_ROOT, changed: [`${E}/domains/backlog/backlog.js`], scope: 'module' });
  assert.doesNotMatch(sel.why, /no module map/, shown(sel));
  assert.equal(sel.mode, 'module', shown(sel));
  assert.match(sel.why, /changed module\(s\) \(backlog\)/, shown(sel));
  const own = sel.files.filter((f) => f.startsWith(`${E}/test/backlog/`));
  assert.equal(own.length > 0, true, `the backlog module's own tests: ${shown(sel)}`);
  for (const f of own) assert.match(String(sel.reasons[f]), /module backlog/, `${f}: ${sel.reasons[f]}`);
});

// backlog and po are modules (po requires backlog); server/api.js and engine/orphan.js are in no module
const MAP = { modules: { backlog: { layer: 3, paths: ['domains/backlog/'] }, po: { layer: 3, paths: ['domains/po/'] } } };
const FILES = {
  'package.json': '{"name":"fx","private":true}\n',
  [`${E}/modules.json`]: `${JSON.stringify(MAP, null, 2)}\n`,
  [`${E}/domains/backlog/store.js`]: 'module.exports = 1;\n',
  [`${E}/domains/po/plan.js`]: "require('../backlog/store');\nmodule.exports = 1;\n",
  [`${E}/server/api.js`]: "require('../domains/backlog/store');\nmodule.exports = 1;\n",
  [`${E}/server/http.js`]: "require('./api');\nmodule.exports = 1;\n",
  [`${E}/engine/orphan.js`]: 'module.exports = 1;\n',
  [`${E}/test/backlog/store.test.js`]: "require('../../domains/backlog/store');\n",
  [`${E}/test/po/plan.test.js`]: "require('../../domains/po/plan');\n",
  [`${E}/test/transport/api.test.js`]: "require('../../server/api');\n",
  [`${E}/test/transport/http.test.js`]: "require('../../server/http');\n",
  [`${E}/test/transport/orphan.test.js`]: "require('../../engine/orphan');\n",
  [`${E}/test/transport/alone.test.js`]: "require('node:test');\n",
};

function fixture(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'module-map-520-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const [f, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

test('#520 a fixture project with a map: a changed module selects its tests and its consumers\', and the graph names the tests of a direct consumer in no module', (t) => {
  const dir = fixture(t);
  const sel = affectedTests({ root: dir, changed: [`${E}/domains/backlog/store.js`], scope: 'module' });
  assert.equal(sel.mode, 'module', shown(sel));
  assert.match(String(sel.reasons[`${E}/test/backlog/store.test.js`]), /module backlog/, shown(sel));
  assert.match(String(sel.reasons[`${E}/test/po/plan.test.js`]), /consumer of backlog: po/, shown(sel));
  assert.equal(sel.reasons[`${E}/test/transport/api.test.js`], `imports ${E}/server/api.js, in no module, which requires ${E}/domains/backlog/store.js`, shown(sel));
  // not the consumers' consumers (#175), nor what reaches no changed module
  for (const f of ['http', 'orphan', 'alone']) assert.equal(sel.files.includes(`${E}/test/transport/${f}.test.js`), false, `leaves out ${f}: ${shown(sel)}`);
});

test('#520 a change outside every module falls back to the import graph and says why', (t) => {
  const dir = fixture(t);
  const sel = affectedTests({ root: dir, changed: [`${E}/engine/orphan.js`], scope: 'module' });
  assert.equal(sel.mode, 'affected', shown(sel));
  assert.match(sel.why, /by import graph: packages\/engine\/engine\/orphan\.js is in no module/, shown(sel));
  assert.deepEqual(sel.files, [`${E}/test/transport/orphan.test.js`], shown(sel));
});
