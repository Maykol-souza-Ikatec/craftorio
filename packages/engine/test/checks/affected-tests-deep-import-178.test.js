// #178: a consumer that requires a module's internal file (a deep import, #176) is not covered by the
// module's contract hash (it hashes the entry's exports only): it keeps its whole tests even when the hash is
// the same, while a consumer through the entry runs only its contract test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-178-deep-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const E = 'packages/engine';
const MAP = {
  modules: {
    run: { layer: 5, paths: ['domains/run/'] },
    po: { layer: 9, paths: ['domains/po/'] },
    night: { layer: 10, paths: ['domains/night/'] },
  },
};

// run ← po (deep: requires run/store.js), run ← night (through the entry)
const FILES = {
  'package.json': '{"name":"fx","private":true,"workspaces":["packages/*"]}\n',
  'packages/contract/package.json': '{"name":"@fx/contract"}\n',
  'packages/contract/module-contracts.json': `${JSON.stringify({ modules: { run: 'aaaa1111' } })}\n`,
  [`${E}/package.json`]: '{"name":"@fx/engine"}\n',
  [`${E}/modules.json`]: `${JSON.stringify(MAP)}\n`,
  [`${E}/domains/run/store.js`]: '/** @param {string} id */\nfunction readRun(id) { return { id }; }\nmodule.exports = { readRun };\n',
  [`${E}/domains/run/index.js`]: "// @ts-check\nmodule.exports = { get readRun() { return require('./store').readRun; } };\n",
  [`${E}/domains/po/plan.js`]: "const { readRun } = require('../run/store');\nmodule.exports = { plan: (id) => readRun(id) };\n",
  [`${E}/domains/night/watch.js`]: "const { readRun } = require('../run');\nmodule.exports = { watch: (id) => readRun(id) };\n",
  [`${E}/test/run/store.test.js`]: "require('../../domains/run');\n",
  [`${E}/test/po/plan.test.js`]: "require('../../domains/po/plan');\n",
  [`${E}/test/po/contract.test.js`]: "require('../helpers/module-contract');\n",
  [`${E}/test/night/watch.test.js`]: "require('../../domains/night/watch');\n",
  [`${E}/test/night/contract.test.js`]: "require('../helpers/module-contract');\n",
  [`${E}/test/helpers/module-contract.js`]: 'module.exports = {};\n',
};

test('#178 a deep-importing consumer keeps its whole tests when the hash is the same; an entry consumer runs its contract test', (t) => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-178-deep-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (f, text) => { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  for (const [f, text] of Object.entries(FILES)) write(f, text);
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  write(`${E}/domains/run/store.js`, `${FILES[`${E}/domains/run/store.js`]}// changed\n`);
  git(dir, 'commit', '-q', '-am', 'change');

  const sel = affectedTests({ root: dir, base: 'main', scope: 'module', remote: false });
  const shown = JSON.stringify({ mode: sel.mode, why: sel.why, reasons: sel.reasons });
  assert.equal(sel.mode, 'module', shown);
  assert.equal(sel.files.includes(`${E}/test/po/plan.test.js`), true, shown);
  assert.match(String(sel.reasons[`${E}/test/po/plan.test.js`]), /consumer of run: po \(requires its internal files\)/, shown);
  assert.equal(sel.files.includes(`${E}/test/night/contract.test.js`), true, shown);
  assert.equal(sel.files.includes(`${E}/test/night/watch.test.js`), false, shown);
});
