// A page test loads only the modules it names (#242): renderer-app-harness.js's
// loadApp({ modules }) and agent-chat-page-harness.js's loadPage({ modules }) run the base layers
// (models, i18n, design kit, page API, frame, run kit) and the named modules of fronts/modules.json,
// in the page's order, and nothing of the other screens. Every load in this file names its modules:
// the test selection (packages/engine/test/checks/affected-tests-page-modules-242.test.js) relies on
// this file reaching only build/backlog and plan/discovery.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { loadApp } = require('../renderer-app-harness');
const { loadPage } = require('../agent-chat-page-harness');

const errorsOf = (app) => app.errors.map((e) => `${e.script}: ${e.message}`).join('\n');

test('#242 loadApp({ modules: [build/backlog] }) runs the base layers and the backlog, no other screen', () => {
  const app = loadApp({ modules: ['build/backlog'] });
  assert.equal(app.errors.length, 0, errorsOf(app));
  const views = [...app.defs.keys()];
  assert.equal(views.includes('backlog'), true, views.join(' '));
  for (const other of ['releases', 'discovery', 'settings', 'setup', 'projects', 'workflows']) {
    assert.equal(views.includes(other), false, `${other} is registered: ${views.join(' ')}`);
  }
  // base layers: the design kit's toast, the frame's showView
  assert.equal(app.run('typeof showToast'), 'function');
  assert.equal(app.run('typeof showView'), 'function');
  assert.equal(app.run('typeof BacklogLive'), 'object');
  assert.equal(app.run('typeof ReleasesSource'), 'undefined');
});

test('#242 loadApp({ modules: [] }) runs only the base layers: no screen registers a view', () => {
  const app = loadApp({ modules: [] });
  assert.equal(app.errors.length, 0, errorsOf(app));
  assert.deepEqual([...app.defs.keys()], []);
  assert.equal(app.run('typeof showToast'), 'function');
  assert.equal(app.run('typeof BacklogLive'), 'undefined');
});

test('#242 loadApp({ modules }) loads the named modules in the page\'s order, whatever the order they are named in', () => {
  const app = loadApp({ modules: ['plan/discovery', 'build/backlog'] });
  assert.equal(app.errors.length, 0, errorsOf(app));
  const views = [...app.defs.keys()];
  // the page loads build/backlog before plan/discovery
  assert.equal(views.includes('backlog') && views.includes('discovery'), true, views.join(' '));
  assert.equal(views.indexOf('backlog') < views.indexOf('discovery'), true, views.join(' '));
  assert.equal(views.includes('releases'), false, views.join(' '));
});

test('#242 loadApp({ modules, fronts }) keeps only the named modules that belong to the named fronts', () => {
  const app = loadApp({ modules: ['build/backlog', 'plan/discovery'], fronts: ['build'] });
  assert.equal(app.errors.length, 0, errorsOf(app));
  const views = [...app.defs.keys()];
  assert.equal(views.includes('backlog'), true, views.join(' '));
  assert.equal(views.includes('discovery'), false, views.join(' '));
  assert.equal(views.includes('releases'), false, views.join(' '));
});

test('#242 loadApp({ modules }) refuses a module fronts/modules.json does not have, naming it', () => {
  assert.throws(() => loadApp({ modules: ['build/no-such-module'] }), /build\/no-such-module/);
});

test('#242 loadPage({ modules: [plan/discovery] }) runs the base layers and discovery, not the backlog', async () => {
  const page = await loadPage({ modules: ['plan/discovery'] });
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''}: ${e.message || e}`).join('\n'));
  assert.equal(page.run('typeof showView'), 'function');
  assert.equal(page.run('typeof BacklogLive'), 'undefined');
  assert.equal(page.run('typeof ReleasesSource'), 'undefined');
});

test('#242 loadPage({ modules: [build/backlog] }) runs the backlog\'s scripts', async () => {
  const page = await loadPage({ modules: ['build/backlog'] });
  assert.equal(page.run('typeof BacklogLive'), 'object');
  assert.equal(page.run('typeof ReleasesSource'), 'undefined');
});
