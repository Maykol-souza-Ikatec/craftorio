// #247 the suite's selection of the screens' contract tests (packages/engine/engine/affected-tests.js
// screenTestSelection): a changed packages/contract/contract.json selects the tests of the screens
// (fronts/modules.json) calling a channel whose schema hash changed or that is gone, and only those; a
// changed screen file selects that screen's contract.test.js; classifyFailures counts those tests in the
// change. A fixture git repository, no real run.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  affectedTests,
  changedChannelScreens,
  classifyFailures,
  IN_CHANGE,
  OUTSIDE_CHANGE,
} = require('../../engine/affected-tests');

const CONTRACT = 'packages/contract/contract.json';
const SCREENS = { one: ['getA'], two: ['getB'], three: ['getGone'] };
const contract = (hashes) => `${JSON.stringify({ hash: '0', entries: Object.entries(hashes).map(([method, hash]) => ({ channel: `${method}:x`, method, hash })) }, null, 1)}\n`;
const BASE = { getA: 'aaaa', getB: 'bbbb', getGone: 'cccc' };

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-screen-contract-247-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const modules = Object.fromEntries(Object.entries(SCREENS).map(([s, channels]) => [`a/${s}`, {
    layer: 4, tests: `fronts/a/test/${s}`, files: [`fronts/a/views/${s}/**`], globals: [], channels,
  }]));
  write('fronts/modules.json', `${JSON.stringify({ screen_layer: 4, modules }, null, 1)}\n`);
  write(CONTRACT, contract(BASE));
  for (const [s, channels] of Object.entries(SCREENS)) {
    write(`fronts/a/views/${s}/${s}.js`, `function load() { return window.api.${channels[0]}(); }\n`);
    write(`fronts/a/test/${s}/contract.test.js`, "require('node:test')('contract', () => {});\n");
    write(`fronts/a/test/${s}/${s}-page.test.js`, "require('node:test')('page', () => {});\n");
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=', ...args], { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  return { root, write };
}

test('#247 affectedTests: a changed channel hash in contract.json selects the tests of the screens calling it, and only those', (t) => {
  const { root, write } = fixture(t);
  write(CONTRACT, contract({ ...BASE, getA: 'dddd' }));
  for (const scope of ['affected', 'module']) {
    const sel = affectedTests({ root, base: 'HEAD', changed: [CONTRACT], scope });
    assert.deepEqual(sel.files, ['fronts/a/test/one/contract.test.js', 'fronts/a/test/one/one-page.test.js'], scope);
    assert.match(sel.reasons['fronts/a/test/one/one-page.test.js'], /getA of a\/one/);
  }
});

test('#247 affectedTests: a channel gone from contract.json selects the screens that still called it on the base', (t) => {
  const { root, write } = fixture(t);
  write(CONTRACT, contract({ getA: BASE.getA, getB: BASE.getB }));
  write('fronts/modules.json', fs.readFileSync(path.join(root, 'fronts/modules.json'), 'utf8').replace('"getGone"', ''));
  const sel = affectedTests({ root, base: 'HEAD', changed: [CONTRACT] });
  assert.deepEqual(sel.files, ['fronts/a/test/three/contract.test.js', 'fronts/a/test/three/three-page.test.js']);
});

test('#247 affectedTests: the same channel hashes select no screen test', (t) => {
  const { root } = fixture(t);
  assert.deepEqual(affectedTests({ root, base: 'HEAD', changed: [CONTRACT] }).files, []);
});

test('#247 affectedTests: a changed screen file selects that screen\'s contract.test.js', (t) => {
  const { root } = fixture(t);
  const sel = affectedTests({ root, base: 'HEAD', changed: ['fronts/a/views/two/two.js'] });
  assert.deepEqual(sel.files, ['fronts/a/test/two/contract.test.js']);
  assert.match(sel.reasons['fronts/a/test/two/contract.test.js'], /contract of screen a\/two/);
});

// classifyFailures sees the same screen edges as the selection: a selected screen test that fails is in the change
const classes = (out) => Object.fromEntries(out.map((f) => [f.file, f.class]));
const failing = (files) => files.map((file) => ({ test: 't', file }));

test('#247 classifyFailures: without a base, a changed contract.json puts every screen test in the change, nothing else', (t) => {
  const { root, write } = fixture(t);
  write('test/other.test.js', "require('node:test')('other', () => {});\n");
  write(CONTRACT, contract({ ...BASE, getA: 'dddd' }));
  const out = classifyFailures({ root, changed: [CONTRACT], failures: failing(['fronts/a/test/two/two-page.test.js', 'test/other.test.js']) });
  assert.deepEqual(classes(out), { 'fronts/a/test/two/two-page.test.js': IN_CHANGE, 'test/other.test.js': OUTSIDE_CHANGE });
  assert.match(out[0].class_reason, /screen test of a\/two/);
});

test('#247 classifyFailures: with a base, only the screens calling a changed channel are in the change', (t) => {
  const { root, write } = fixture(t);
  write(CONTRACT, contract({ ...BASE, getA: 'dddd' }));
  const out = classifyFailures({ root, base: 'HEAD', changed: [CONTRACT], failures: failing(['fronts/a/test/one/one-page.test.js', 'fronts/a/test/two/two-page.test.js']) });
  assert.deepEqual(classes(out), { 'fronts/a/test/one/one-page.test.js': IN_CHANGE, 'fronts/a/test/two/two-page.test.js': OUTSIDE_CHANGE });
});

test('#247 classifyFailures: a changed screen file puts that screen\'s contract.test.js in the change', (t) => {
  const { root } = fixture(t);
  const out = classifyFailures({ root, changed: ['fronts/a/views/two/two.js'], failures: failing(['fronts/a/test/two/contract.test.js', 'fronts/a/test/one/contract.test.js']) });
  assert.deepEqual(classes(out), { 'fronts/a/test/two/contract.test.js': IN_CHANGE, 'fronts/a/test/one/contract.test.js': OUTSIDE_CHANGE });
  assert.match(out[0].class_reason, /contract of screen a\/two/);
});

test('#247 changedChannelScreens: a gone channel is looked up in the base\'s map', () => {
  const map = (channels) => ({ screen_layer: 4, modules: { 'a/x': { layer: 4, tests: 'fronts/a/test/x', channels } } });
  const before = { entries: [{ channel: 'g:x', method: 'getGone', hash: '1' }] };
  assert.deepEqual(changedChannelScreens({ before, after: { entries: [] }, modules: map([]), beforeModules: map(['getGone']) }),
    [{ screen: 'a/x', tests: 'fronts/a/test/x', methods: ['getGone'] }]);
});
