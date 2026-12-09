// #178 (step 6 of #172, acceptance tests written before the code): consumers run only their contract tests
// when a changed module's contract did not change.
//
// Seam: affectedTests({ root, base, scope: 'module' }) of packages/engine/engine/affected-tests.js over a
// real git repository (the selection and the reason per file), as affected-tests-modules-172.test.js.
//
// Contract assumed for the developer:
// - The module map stays packages/engine/modules.json (#175). A module's entry is the index.js of its folder;
//   its consumers require the entry.
// - The module hashes are the committed file next to the channel contract (scripts/contract.js MODULES_FILE,
//   packages/contract/module-contracts.json, JSON { modules: { <module>: <hash> } }); the selection compares
//   a changed module's hash on the base and on the branch (the file is current: `npm run check` says so).
// - Hash unchanged: the changed module's own tests, and only test/<m>/contract.test.js of the modules it
//   consumes and of its consumers. Hash changed (or a module with no hash): its consumers' whole tests, as
//   in step 3 (#175).
// - Each selected contract test has a reason naming the changed module.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../engine/affected-tests');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-178-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const tmp = (t, prefix) => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

const E = 'packages/engine';
const HASHES = 'packages/contract/module-contracts.json';
const MAP = {
  modules: {
    workspace: { layer: 2, paths: ['domains/workspace/'] },
    run: { layer: 5, paths: ['domains/run/'] },
    po: { layer: 9, paths: ['domains/po/'] },
    night: { layer: 10, paths: ['domains/night/'] },
    monitor: { layer: 9, paths: ['domains/monitor/', 'fronts/ai/'] },
    service: { layer: 12, paths: ['service/'] },
  },
};
const hashes = (run = 'aaaa1111') => `${JSON.stringify({ modules: { monitor: 'dddd4444', run, workspace: 'bbbb2222' } }, null, 1)}\n`;

const entry = (file, names) => `// @ts-check\nmodule.exports = {\n${names.map((n) => `  /** @returns {typeof import('./${file}').${n}} */\n  get ${n}() { return require('./${file}').${n}; },\n`).join('')}};\n`;

// workspace ← run ← po ← night, each consumer through the entry
const FILES = {
  'package.json': '{"name":"fx","private":true,"workspaces":["packages/*"]}\n',
  'packages/contract/package.json': '{"name":"@fx/contract"}\n',
  [HASHES]: hashes(),
  [`${E}/package.json`]: '{"name":"@fx/engine"}\n',
  [`${E}/modules.json`]: `${JSON.stringify(MAP, null, 2)}\n`,
  [`${E}/domains/workspace/paths.js`]: '/** @param {string} p */\nfunction resolvePath(p) { return p; }\nmodule.exports = { resolvePath };\n',
  [`${E}/domains/workspace/index.js`]: entry('paths', ['resolvePath']),
  [`${E}/domains/run/store.js`]: "const { resolvePath } = require('../workspace');\n/** @param {string} id */\nfunction readRun(id) { return { id, dir: resolvePath(id) }; }\nmodule.exports = { readRun };\n",
  [`${E}/domains/run/index.js`]: entry('store', ['readRun']),
  [`${E}/domains/po/plan.js`]: "const { readRun } = require('../run');\nfunction plan(id) { return readRun(id); }\nmodule.exports = { plan };\n",
  [`${E}/domains/night/watch.js`]: "require('../po/plan');\nmodule.exports = 1;\n",
  [`${E}/test/workspace/paths.test.js`]: "require('../../domains/workspace');\n",
  [`${E}/test/workspace/contract.test.js`]: "require('../helpers/module-contract');\n",
  [`${E}/test/run/store.test.js`]: "require('../../domains/run');\n",
  [`${E}/test/run/contract.test.js`]: "require('../helpers/module-contract');\n",
  [`${E}/test/po/plan.test.js`]: "require('../../domains/po/plan');\n",
  [`${E}/test/po/contract.test.js`]: "require('../helpers/module-contract');\n",
  [`${E}/test/night/watch.test.js`]: "require('../../domains/night/watch');\n",
  [`${E}/test/helpers/module-contract.js`]: 'module.exports = {};\n',
  // monitor holds a channel the service loads by listing fronts/<id>/channels (never required statically)
  [`${E}/domains/monitor/watch.js`]: '/** @param {string} id */\nfunction watch(id) { return id; }\nmodule.exports = { watch };\n',
  [`${E}/domains/monitor/index.js`]: entry('watch', ['watch']),
  [`${E}/fronts/ai/channels/watch.js`]: "const { watch } = require('../../../domains/monitor');\nmodule.exports = { watch };\n",
  [`${E}/service/index.js`]: 'module.exports = 1;\n',
  [`${E}/test/monitor/watch.test.js`]: "require('../../domains/monitor');\n",
  [`${E}/test/service/index.test.js`]: "require('../../service/index');\n",
  [`${E}/test/service/contract.test.js`]: "require('../helpers/module-contract');\n",
};

const T = {
  wsPaths: `${E}/test/workspace/paths.test.js`,
  wsContract: `${E}/test/workspace/contract.test.js`,
  runStore: `${E}/test/run/store.test.js`,
  runContract: `${E}/test/run/contract.test.js`,
  poPlan: `${E}/test/po/plan.test.js`,
  poContract: `${E}/test/po/contract.test.js`,
  night: `${E}/test/night/watch.test.js`,
};

function repo(t) {
  const dir = tmp(t, 'affected-178-');
  const write = (f, text) => { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  for (const [f, text] of Object.entries(FILES)) write(f, text);
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  return {
    dir,
    // appends a line to each file, writes the given contents, commits
    change: (files, contents = {}) => {
      for (const f of files) write(f, `${fs.readFileSync(path.join(dir, f), 'utf8')}// changed\n`);
      for (const [f, text] of Object.entries(contents)) write(f, text);
      git(dir, 'add', '-A');
      git(dir, 'commit', '-q', '-m', 'change');
    },
  };
}

const select = (dir) => load().affectedTests({ root: dir, base: 'main', scope: 'module', remote: false });
const has = (sel, f) => sel.files.includes(f);
const shown = (sel) => JSON.stringify({ mode: sel.mode, why: sel.why, reasons: sel.reasons });

test('#178 a module changed with the same contract hash: its tests, and only the contract tests of its consumers and of the modules it consumes', (t) => {
  const r = repo(t);
  r.change([`${E}/domains/run/store.js`]);
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  for (const f of [T.runStore, T.runContract]) assert.equal(has(sel, f), true, `the module's own ${f}: ${shown(sel)}`);
  assert.equal(has(sel, T.poContract), true, `the consumer's contract test: ${shown(sel)}`);
  assert.equal(has(sel, T.wsContract), true, `the consumed module's contract test: ${shown(sel)}`);
  assert.equal(has(sel, T.poPlan), false, `not the consumer's whole tests: ${shown(sel)}`);
  assert.equal(has(sel, T.wsPaths), false, `not the consumed module's whole tests: ${shown(sel)}`);
  assert.equal(has(sel, T.night), false, `not the consumers of its consumers: ${shown(sel)}`);
  assert.match(String(sel.reasons[T.poContract]), /run/, `the reason names the changed module: ${shown(sel)}`);
});

test('#178 the hash decides, not the text: an entry edited without a contract change still selects only contract tests', (t) => {
  const r = repo(t);
  r.change([`${E}/domains/run/index.js`]);
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  assert.equal(has(sel, T.poContract), true, shown(sel));
  assert.equal(has(sel, T.poPlan), false, shown(sel));
});

test('#178 a module holding a file the service loads by listing keeps the service\'s whole tests, even with the same hash', (t) => {
  const r = repo(t);
  r.change([`${E}/domains/monitor/watch.js`]);
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  assert.equal(has(sel, `${E}/test/monitor/watch.test.js`), true, shown(sel));
  assert.equal(has(sel, `${E}/test/service/index.test.js`), true, `the contract does not cover what the service loads: ${shown(sel)}`);
  assert.match(String(sel.reasons[`${E}/test/service/index.test.js`]), /consumer of monitor: service/, shown(sel));
});

test('#178 a module changed with a new contract hash: its consumers\' whole tests, as in step 3', (t) => {
  const r = repo(t);
  r.change([`${E}/domains/run/store.js`], { [HASHES]: hashes('cccc3333') });
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  for (const f of [T.runStore, T.runContract, T.poPlan, T.poContract]) assert.equal(has(sel, f), true, `selects ${f}: ${shown(sel)}`);
  assert.match(String(sel.reasons[T.poPlan]), /consumer of run: po/, shown(sel));
  assert.equal(has(sel, T.night), false, `not the consumers of its consumers: ${shown(sel)}`);
});
