// #171 (round 2, 86828fa2): the release banner in the page (packages/ui-kit/code-banner.js, drawn by
// release-banner.js), through the real renderer scripts in the fake DOM of renderer-app-harness.js:
// - each check the engine pushes ('release:changed', api.onReleaseChanged) redraws #release-banner: a
//   new release draws it, 'off' or 'current' clears it;
// - Later saves the dismissed version keeping what the engine recorded in settings.releaseCheck;
// - Update now lists the runs in progress first (the code banner's confirmation) and asks main to
//   interrupt them only when confirmed; cancelling updates nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('../renderer-app-harness');

const UPDATE = { status: 'update', version: '1.3.0', changelog: '- Release check for installs on stable (#171).' };
const LAST = { at: 1764430000000, status: 'update', version: '1.3.0' };

async function openApp({ runs = [], update = async () => ({ ok: true }) } = {}) {
  let saved = { releaseCheck: { enabled: true, lastCheck: LAST } };
  const app = loadApp({
    api: {
      getSettings: async () => JSON.parse(JSON.stringify(saved)),
      setSettings: async (patch) => { saved = { ...saved, ...JSON.parse(JSON.stringify(patch || {})) }; return JSON.parse(JSON.stringify(saved)); },
      releaseCheck: async () => ({ status: 'current' }),
      releaseUpdate: update,
      listActiveRuns: async () => runs,
    },
  });
  await app.boot();
  // the confirmation dialog (app.js confirmDialog) answers from the test: what it was shown, yes / no
  app.run('window.__confirms = []; window.__confirmAnswer = true; confirmDialog = async (...a) => { window.__confirms.push(a.map(String)); return window.__confirmAnswer; };');
  const push = async (r) => {
    const handlers = app.apiHandlers.onReleaseChanged || [];
    assert.ok(handlers.length > 0, 'the page listens to release:changed (api.onReleaseChanged)');
    for (const fn of handlers) await fn(r);
    await app.settle(10);
  };
  return { app, push, saved: () => saved, banner: () => app.el('#release-banner').innerHTML };
}

test('#171 page: a pushed release draws the banner, a pushed off or current clears it', async () => {
  const { push, banner } = await openApp();
  assert.equal(banner(), '', 'the start check answered current: no banner');
  await push(UPDATE);
  assert.match(banner(), /data-testid="release-banner"/);
  assert.match(text(banner()), /1\.3\.0/);
  await push({ status: 'off' });
  assert.equal(banner(), '', 'the switch turned off clears it');
  await push(UPDATE);
  await push({ status: 'current' });
  assert.equal(banner(), '', 'up to date clears it');
});

test('#171 page: Later hides the banner and saves the version, keeping the last check', async () => {
  const { app, push, banner, saved } = await openApp();
  await push(UPDATE);
  await app.click('[data-release="later"]');
  assert.equal(banner(), '');
  assert.deepEqual(saved().releaseCheck, { enabled: true, lastCheck: LAST, dismissed: '1.3.0' });
  await push(UPDATE);
  assert.equal(banner(), '', 'the same version does not come back');
});

test('#171 page: Update now lists the runs in progress first and interrupts them only when confirmed', async () => {
  const runs = [{ runId: '20261129-101010-abcd1234', workflow: 'feature', waiting: true }];
  const { app, push } = await openApp({ runs });
  await push(UPDATE);
  app.run('window.__confirmAnswer = false;');
  await app.click('[data-release="update"]');
  assert.equal(app.callsTo('releaseUpdate').length, 0, 'cancelled: nothing updates');
  const confirms = app.run('JSON.stringify(window.__confirms)');
  assert.match(confirms, /20261129-101010-abcd1234/, 'the confirmation lists the run');
  app.run('window.__confirmAnswer = true;');
  await app.click('[data-release="update"]');
  assert.deepEqual(app.callsTo('releaseUpdate').map((a) => Array.from(a)), [[true]]);
});

test('#171 page: with no run in progress Update now asks nothing, and a refusal gives the button back', async () => {
  const { app, push } = await openApp({ update: async () => ({ ok: false, reason: 'The app folder has uncommitted changes' }) });
  await push(UPDATE);
  const button = await app.click('[data-release="update"]');
  assert.equal(app.run('window.__confirms.length'), 0);
  assert.deepEqual(app.callsTo('releaseUpdate').map((a) => Array.from(a)), [[false]]);
  assert.equal(button.disabled, false);
});
