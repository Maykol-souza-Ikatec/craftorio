// #247 the screen contract helper's details (packages/ui-kit/test/helpers/screen-contract.js): a file with
// its own `api` (a UMD module) has only its `<object>.api.x(` calls checked, an alias (`const api = g.api`)
// all its `api.x(` calls; screenOfTest names the screen
// whose test folder holds a page test; the known drifts (fake-answers-known.json) are sorted, per file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkScreenChannels, screenOfTest } = require('../helpers/screen-contract');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

function fixtureRoot(t, source) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'screen-contract-internals-247-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write('fronts/modules.json', JSON.stringify({
    screen_layer: 4,
    modules: { 'x/inspector': { layer: 4, tests: 'fronts/x/test/inspector', files: ['fronts/x/views/inspector.js'], globals: [], channels: [] } },
  }));
  write('packages/contract/contract.json', JSON.stringify({ hash: '0', entries: [{ channel: 'a:get', method: 'getA' }] }));
  write('fronts/x/views/inspector.js', source);
  return root;
}

test('#247 a file with its own api object has only its <object>.api calls checked', (t) => {
  const root = fixtureRoot(t, 'const api = factory();\napi.install(root);\nwindow.api.getA();\n');
  assert.deepEqual(checkScreenChannels('x/inspector', { root }), []);
  const bad = fixtureRoot(t, 'const api = factory();\napi.install(root);\nwindow.api.getB();\nroot.api.getC();\ng.api.getD();\n');
  const problems = checkScreenChannels('x/inspector', { root: bad });
  assert.equal(problems.length, 3, problems.join('\n'));
  assert.match(problems.join('\n'), /getB[\s\S]*getC[\s\S]*getD/);
});

test('#247 a file whose api is an alias of the page API has its bare api calls checked', (t) => {
  const root = fixtureRoot(t, 'function run(g) {\n  const api = g.api || {};\n  return api.getA() && api.getGone();\n}\n');
  const problems = checkScreenChannels('x/inspector', { root });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /getGone/);
});

test('#247 screenOfTest names the screen whose test folder holds a page test, null for another file', () => {
  assert.equal(screenOfTest(path.join(ROOT, 'fronts/build/test/backlog/some-page.test.js')), 'build/backlog');
  assert.equal(screenOfTest(path.join(ROOT, 'packages/ui-kit/test/frame/some-page.test.js')), null);
});

test('#247 the known fake-answer drifts are sorted by file and method, and name existing page tests', () => {
  const { known } = require('../helpers/fake-answers-known.json');
  const files = Object.keys(known);
  assert.deepEqual(files, [...files].sort());
  for (const f of files) {
    assert.deepEqual(known[f], [...new Set(known[f])].sort(), f);
    assert.equal(fs.existsSync(path.join(ROOT, f)), true, f);
  }
});
