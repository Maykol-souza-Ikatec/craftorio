// #388 a lab screen opened while Developer mode is off shows its lab panel in place (app.js showView,
// drawLabPanel): the screen's title, the notice, "Turn on Developer mode" (opens the screen at once)
// and a link to Settings › Advanced; no toast, and a toast still shown when the screen changes closes.
// Through the real page (sidebar-nav-helpers.js page(), renderer-app-harness.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { page } = require('./sidebar-nav-helpers');

const panel = (app) => app.el('#view-lab-locked');
const shown = (el) => !el.classList.contains('hidden');

for (const view of ['inbox', 'discovery', 'errors']) {
  test(`#388 Developer mode off: ${view} shows its lab panel, not Home, with the button and the link`, async () => {
    const app = await page({ settings: { developerMode: false } });
    app.run(`showView('${view}')`);
    await app.settle();
    assert.equal(app.state().view, view);
    const html = String(panel(app).innerHTML);
    assert.ok(shown(panel(app)), 'the panel shows');
    assert.match(html, new RegExp(`data-lab-view="${view}"`));
    assert.match(html, /data-testid="lab-locked-enable"/);
    assert.match(html, /data-testid="lab-locked-settings"/);
    assert.match(html, /not finished yet/);
  });
}

test('#388 the button turns Developer mode on and the requested screen opens without a reload', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('inbox')");
  await app.settle();
  await app.click('[data-testid="lab-locked-enable"]');
  await app.settle(10);
  assert.equal(JSON.stringify(app.callsTo('setSettings').at(-1)), '[{"developerMode":true}]');
  assert.equal(app.run('developerMode()'), true);
  assert.equal(app.state().view, 'inbox');
  assert.equal(shown(panel(app)), false, 'the panel hides');
});

test('#388 the link opens Settings', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('errors')");
  await app.settle();
  await app.click('[data-testid="lab-locked-settings"]');
  assert.equal(app.state().view, 'settings');
  assert.equal(shown(panel(app)), false);
});

test('#388 Developer mode on: the real screen draws, no panel', async () => {
  const app = await page({ settings: { developerMode: true } });
  app.run("showView('inbox')");
  await app.settle();
  assert.equal(app.state().view, 'inbox');
  assert.ok(!app.created.some((el) => el.id === 'view-lab-locked' && shown(el)));
});

test('#388 a toast shown on one screen is hidden once showView changes screen; a lab link opens no toast', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('dashboard')");
  app.run("showToast('Saved', 'detail')");
  assert.equal(app.el('#toast').classList.contains('hidden'), false);
  app.run("showView('inbox')");
  await app.settle();
  assert.equal(app.el('#toast').classList.contains('hidden'), true, 'the toast closed with the screen change');
  app.run("showView('settings')");
  await app.settle();
  assert.equal(app.el('#toast').classList.contains('hidden'), true);
});
