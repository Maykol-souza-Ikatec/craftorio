// #243 the catalog selection's edges (packages/engine/engine/affected-tests.js catalogSelection): a key of a
// namespace nobody owns keeps today's selection by file; a module whose code names a changed key of
// another's namespace has its tests selected; a key of an engine namespace (engine_namespaces) selects the
// engine tests reaching an engine file that names it. A fixture git repository, no real run.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');

const EN = 'packages/shared/i18n/en.json';
const BACKLOG_TEST = 'fronts/build/test/backlog/backlog-page.test.js';
const BACKLOG_SLOW = 'fronts/build/test/slow/backlog/backlog-run.slow.test.js';
const MOCKUPS_TEST = 'fronts/plan/test/mockups/mockups-page.test.js';
const ENGINE_TEST = 'packages/engine/test/run/gates.test.js';
const CATALOG = { 'backlog.title': 'Backlog', 'gates.approve': 'Approve', 'mockups.title': 'Mockups', 'orphan.x': 'X' };
const MODULES = {
  'base/i18n': { layer: 0, tests: 'packages/shared/test', files: ['packages/shared/i18n/**'], namespaces: ['gates'] },
  'build/backlog': { layer: 4, tests: 'fronts/build/test/backlog', files: ['fronts/build/views/backlog/**'], namespaces: ['backlog'] },
  'plan/mockups': { layer: 4, tests: 'fronts/plan/test/mockups', files: ['fronts/plan/views/mockups/**'], namespaces: ['mockups'] },
};
const json = (o) => `${JSON.stringify(o, null, 1)}\n`;

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-catalog-internals-243-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write('fronts/modules.json', json({ screen_layer: 4, engine_namespaces: ['gates'], modules: MODULES }));
  write(EN, json(CATALOG));
  write('fronts/build/views/backlog/backlog.js', "function render() { return t('backlog.title'); }\n");
  write(BACKLOG_TEST, "require('node:test')('backlog page', () => {});\n");
  write(BACKLOG_SLOW, "require('node:test')('backlog run', () => {});\n");
  // the mockups screen names a backlog key: a user of the key, not an owner of the namespace
  write('fronts/plan/views/mockups/mockups.js', "function render() { return t('mockups.title') + t(`backlog.${'title'}`); }\n");
  write(MOCKUPS_TEST, "const en = require('../../../../packages/shared/i18n/en.json');\nrequire('node:test')('mockups page', () => en['mockups.title']);\n");
  write('packages/engine/engine/gates.js', "module.exports = { label: (t) => t('gates.approve') };\n");
  write(ENGINE_TEST, "require('../../engine/gates');\nrequire('node:test')('gates', () => {});\n");
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=', ...args], { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  return { root, write };
}

const select = (root) => affectedTests({ root, base: 'HEAD', changed: [EN], remote: false });

test('#243 a key of a namespace no module owns keeps the selection by file (the tests requiring the catalog)', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'orphan.x': 'Y' }));
  const sel = select(root);
  assert.equal(sel.files.includes(MOCKUPS_TEST), true, sel.why);
  assert.equal(sel.reasons[MOCKUPS_TEST], `imports ${EN}`);
});

test('#243 a module whose code names a changed key (an open prefix too) has its tests selected', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'backlog.title': 'Issues' }));
  const sel = select(root);
  assert.equal(sel.files.includes(BACKLOG_TEST), true, sel.why);
  assert.equal(sel.files.includes(MOCKUPS_TEST), true, sel.why);
  assert.match(sel.reasons[MOCKUPS_TEST], /used by fronts\/plan\/views\/mockups\/mockups\.js/);
  assert.equal(sel.files.includes(ENGINE_TEST), false, sel.why);
});

test('#243 a changed key lists its owner module\'s slow tests in `slow`, never in `files`', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'backlog.title': 'Issues' }));
  const sel = select(root);
  assert.deepEqual(sel.slow, [BACKLOG_SLOW], sel.why);
  assert.equal(sel.files.includes(BACKLOG_SLOW), false, sel.why);
});

test('#243 a slow test of the owner module deleted by the change is not listed in `slow`', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'backlog.title': 'Issues' }));
  fs.rmSync(path.join(root, BACKLOG_SLOW));
  const sel = affectedTests({ root, base: 'HEAD', changed: [EN, BACKLOG_SLOW], remote: false });
  assert.deepEqual(sel.slow, [], sel.why);
  assert.equal(sel.files.includes(BACKLOG_SLOW), false, sel.why);
  assert.equal(sel.files.includes(BACKLOG_TEST), true, sel.why);
});

test('#243 a key of an engine namespace selects the engine tests reaching the file naming it', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'gates.approve': 'Approve it' }));
  const sel = select(root);
  assert.equal(sel.files.includes(ENGINE_TEST), true, sel.why);
  assert.match(sel.reasons[ENGINE_TEST], /^key gates\.approve: imports packages\/engine\/engine\/gates\.js/);
  assert.equal(sel.files.includes(MOCKUPS_TEST), false, sel.why);
});

test('#243 a catalog with no changed key (format only) keeps the selection by file', (t) => {
  const { root, write } = fixture(t);
  write(EN, `${JSON.stringify(CATALOG, null, 2)}\n`);
  const sel = select(root);
  assert.equal(sel.files.includes(MOCKUPS_TEST), true, sel.why);
});
