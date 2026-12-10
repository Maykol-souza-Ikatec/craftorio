// #195 the #258 commit dialog (fronts/plan/views/discovery/discovery-commit.js) opened from a mockup with `crops`:
// each crop's image is on the engine's /mockup/<project>/<file> route when the page is in a browser
// (api.platform 'browser', apps/web/renderer/api-http.js), and on mockup:// in the local desktop app
// (MockupModel.mockupUrl). The page through test/discovery-board-harness.js; values compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boardApi, card, openBoard, settle, P } = require('../discovery-board-harness');

const CROPS = [
  { mid: 'm2', file: 'refs/crop0.png', name: 'orders-dashboard@c41e2a9-m2.png' },
  { mid: 'm5', file: 'refs/crop1.png', name: 'orders-dashboard@c41e2a9-m5.png' },
];

async function cropSrcs({ platform = null } = {}) {
  const ready = card({ title: 'Orders dashboard', column: 'ready', clarity: 90 });
  const { methods } = boardApi({ cards: [ready] });
  const page = await openBoard({
    cards: [ready],
    api: { ...methods, proposeDiscoveryCommit: async () => ({ split: { issues: [] }, model: 'simulated', costUsd: 0 }) },
  });
  if (platform) {
    // the harness's api answers 'win32': the same api, as a browser page has it
    const real = page.sandbox.api;
    page.sandbox.api = new Proxy({}, { get: (_t, name) => (name === 'platform' ? platform : real[name]) });
  }
  page.sandbox.DiscoveryCommit.open({ projectId: P, card: structuredClone(ready), crops: structuredClone(CROPS), done() {} });
  await settle(20);
  const dialog = page.$('[data-testid="discovery-commit-dialog"]');
  assert.ok(dialog, 'the commit dialog is open');
  return [...dialog.querySelectorAll('[data-testid="discovery-commit-crop"] img')].map((img) => String(img.getAttribute('src')));
}

test('#195 in a browser the commit dialog\'s crop images are on the engine\'s /mockup/ route', async () => {
  assert.deepEqual(await cropSrcs({ platform: 'browser' }), ['/mockup/p1/refs/crop0.png', '/mockup/p1/refs/crop1.png']);
});

test('#195 in the local desktop app the commit dialog\'s crop images stay on mockup://', async () => {
  assert.deepEqual(await cropSrcs(), ['mockup://p1/refs/crop0.png', 'mockup://p1/refs/crop1.png']);
});
