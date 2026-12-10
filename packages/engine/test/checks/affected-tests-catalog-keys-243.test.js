// #243 the suite's selection for a changed interface catalog (packages/engine/engine/affected-tests.js
// affectedTests): a change to packages/shared/i18n/en.json or pt-BR.json selects, from the changed keys'
// namespaces (the prefix before the first dot), the tests of the modules owning them (`namespaces` in
// fronts/modules.json) and the catalog guards, not every test that reads or requires the catalog. A
// common namespace (base/i18n) selects the catalog guards and the shell/language tests. A fixture git
// repository, no real run.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');

const EN = 'packages/shared/i18n/en.json';
const PT = 'packages/shared/i18n/pt-BR.json';
const GUARD = 'apps/desktop/test/i18n-catalog-check-329.test.js';
const BACKLOG_TEST = 'fronts/build/test/backlog/backlog-page.test.js';
const MOCKUPS_TEST = 'fronts/plan/test/mockups/mockups-page.test.js';
const LANGUAGE_TEST = 'packages/ui-kit/test/language/language.test.js';

const CATALOG = {
  'backlog.title': 'Backlog',
  'backlog.empty': 'Nothing yet',
  'common.ok': 'OK',
  'mockups.title': 'Mockups',
  'run_list.title': 'Runs',
};
const PT_CATALOG = {
  'backlog.title': 'Backlog',
  'backlog.empty': 'Nada ainda',
  'common.ok': 'OK',
  'mockups.title': 'Protótipos',
  'run_list.title': 'Execuções',
};

const MODULES = {
  'base/i18n': { layer: 0, tests: 'packages/shared/test', files: ['packages/shared/i18n.js', 'packages/shared/i18n/**'], globals: [], channels: [], namespaces: ['common'] },
  'shell/language': { layer: 4, tests: 'packages/ui-kit/test/language', files: ['packages/ui-kit/language/**'], globals: [], channels: [] },
  'build/backlog': { layer: 4, tests: 'fronts/build/test/backlog', files: ['fronts/build/views/backlog/**'], globals: [], channels: [], namespaces: ['backlog', 'run_list'] },
  'plan/mockups': { layer: 4, tests: 'fronts/plan/test/mockups', files: ['fronts/plan/views/mockups/**'], globals: [], channels: [], namespaces: ['mockups', 'run_list'] },
};

const json = (o) => `${JSON.stringify(o, null, 1)}\n`;
const READ_CATALOG = "const fs = require('fs'); const path = require('path');\n"
  + "const en = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'packages', 'shared', 'i18n', 'en.json'), 'utf8'));\n";

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-catalog-keys-243-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write('fronts/modules.json', json({ screen_layer: 4, modules: MODULES }));
  write(EN, json(CATALOG));
  write(PT, json(PT_CATALOG));
  write('packages/shared/i18n.js', "module.exports = { t: (k) => require('./i18n/en.json')[k] || k };\n");
  write('packages/shared/test/i18n.test.js', "const { t } = require('../i18n');\nrequire('node:test')('t', () => t('common.ok'));\n");
  write('packages/ui-kit/language/language.js', "module.exports = { language: () => 'en' };\n");
  write(LANGUAGE_TEST, "require('../../language/language');\nrequire('node:test')('language', () => {});\n");
  write('fronts/build/views/backlog/backlog.js', "function render() { return t('backlog.title') + t('run_list.title'); }\n");
  write(BACKLOG_TEST, "require('node:test')('backlog page', () => {});\n");
  write('fronts/plan/views/mockups/mockups.js', "function render() { return t('mockups.title') + t('run_list.title'); }\n");
  // the mockups test requires the catalog: today a change to en.json selects it, whatever key changed
  write(MOCKUPS_TEST, "const en = require('../../../../packages/shared/i18n/en.json');\nrequire('node:test')('mockups page', () => en['mockups.title']);\n");
  write(GUARD, `${READ_CATALOG}require('node:test')('catalog', () => Object.keys(en));\n`);
  write('test/guards.json', json([GUARD]));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=', ...args], { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  return { root, write };
}

const select = (root, changed, scope) => affectedTests({ root, base: 'HEAD', changed, remote: false, scope });

test('#243 a changed backlog. key in en.json selects build/backlog\'s tests and the catalog guard, not a plan/mockups test', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'backlog.empty': 'Nothing here yet' }));
  for (const scope of ['affected', 'module']) {
    const sel = select(root, [EN], scope);
    assert.equal(sel.files.includes(BACKLOG_TEST), true, `${scope}: ${sel.files.join(', ')}`);
    assert.equal(sel.files.includes(GUARD), true, `${scope}: ${sel.files.join(', ')}`);
    assert.equal(sel.files.includes(MOCKUPS_TEST), false, `${scope}: ${sel.files.join(', ')}`);
    assert.equal(sel.files.includes(LANGUAGE_TEST), false, `${scope}: ${sel.files.join(', ')}`);
    assert.match(String(sel.reasons[BACKLOG_TEST]), /backlog/, scope);
  }
});

test('#243 a new key in a module\'s namespace selects that module\'s tests', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'backlog.filter': 'Filter' }));
  write(PT, json({ ...PT_CATALOG, 'backlog.filter': 'Filtrar' }));
  const sel = select(root, [EN, PT], 'affected');
  assert.equal(sel.files.includes(BACKLOG_TEST), true, sel.files.join(', '));
  assert.equal(sel.files.includes(GUARD), true, sel.files.join(', '));
  assert.equal(sel.files.includes(MOCKUPS_TEST), false, sel.files.join(', '));
});

test('#243 a changed key in pt-BR.json selects by its namespace too', (t) => {
  const { root, write } = fixture(t);
  write(PT, json({ ...PT_CATALOG, 'backlog.empty': 'Ainda não há nada' }));
  const sel = select(root, [PT], 'affected');
  assert.equal(sel.files.includes(BACKLOG_TEST), true, sel.files.join(', '));
  assert.equal(sel.files.includes(GUARD), true, sel.files.join(', '));
  assert.equal(sel.files.includes(MOCKUPS_TEST), false, sel.files.join(', '));
});

test('#243 a namespace shared by two modules selects both owners\' tests', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'run_list.title': 'All runs' }));
  const sel = select(root, [EN], 'affected');
  assert.equal(sel.files.includes(BACKLOG_TEST), true, sel.files.join(', '));
  assert.equal(sel.files.includes(MOCKUPS_TEST), true, sel.files.join(', '));
  assert.equal(sel.files.includes(GUARD), true, sel.files.join(', '));
});

test('#243 a changed common key (base/i18n) selects the catalog guard and the shell/language tests, not a screen\'s', (t) => {
  const { root, write } = fixture(t);
  write(EN, json({ ...CATALOG, 'common.ok': 'Okay' }));
  const sel = select(root, [EN], 'affected');
  assert.equal(sel.files.includes(GUARD), true, sel.files.join(', '));
  assert.equal(sel.files.includes(LANGUAGE_TEST), true, sel.files.join(', '));
  assert.equal(sel.files.includes(MOCKUPS_TEST), false, sel.files.join(', '));
  assert.equal(sel.files.includes(BACKLOG_TEST), false, sel.files.join(', '));
});
