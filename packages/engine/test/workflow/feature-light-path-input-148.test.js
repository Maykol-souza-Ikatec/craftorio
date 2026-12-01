// #148: the light path's inputs on the loaded workflows (no run): `route` (full | light | auto, auto by
// default) lets the owner force either path, `complexity` carries the issue's complexity (0: unknown).
// The input is named `route`, not `path`: an input whose name matches /path|dir/ is filled with the
// project folder by the backlog and drawn as a folder picker. The routes themselves are checked by
// whole simulated runs in test/slow/feature-light-path-148.slow.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const FILES = [
  path.join(root, 'workflows', 'feature.yaml'),
  path.join(root, '.craftorio', 'workflows', 'ai-development-local-hero.yaml'),
  path.join(root, '.craftorio', 'workflows', 'ai-development-remote-hero.yaml'),
];

for (const file of FILES) {
  const name = path.basename(file);
  test(`#148 ${name}: the route input offers full, light and auto, auto by default`, () => {
    const input = (loadWorkflow(file).inputs || {}).route;
    assert.ok(input, `${name} declares no route input`);
    assert.deepEqual([...(input.enum || [])].sort(), ['auto', 'full', 'light']);
    assert.equal(input.default, 'auto');
  });

  test(`#148 ${name}: the complexity input is a number, unknown (0) by default`, () => {
    const input = (loadWorkflow(file).inputs || {}).complexity;
    assert.ok(input, `${name} declares no complexity input`);
    assert.equal(input.type, 'number');
    assert.equal(input.default, 0);
  });
}
