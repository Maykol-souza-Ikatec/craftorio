// #388 a lab screen opened while Developer mode is off shows its lab panel in place (view-registry.js showView,
// LabPanel.toggle in lab-panel.js): the screen's title, the notice, "Turn on Developer mode" (opens the screen at once)
// and a link to Settings › Advanced; no toast, and a toast still shown when the screen changes closes.
// Through the real page (sidebar-nav-helpers.js page(), renderer-app-harness.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { page } = require('../sidebar-nav-helpers');
const { loadApp } = require('../renderer-app-harness');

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

// acceptance tests (#388, written by the test writer from the issue's criteria)
const titleOf = (html) => (/<h2 class="lab-locked-title">([\s\S]*?)<\/h2>/.exec(html) || [])[1] || '';

for (const [view, name] of [['inbox', 'Inbox'], ['discovery', 'Discovery'], ['errors', 'Errors']]) {
  test(`#388 the lab panel of ${view} is titled with the screen's name and names Developer mode`, async () => {
    const app = await page({ settings: { developerMode: false } });
    app.run(`showView('${view}')`);
    await app.settle();
    const html = String(panel(app).innerHTML);
    assert.match(titleOf(html), new RegExp(`^${name}\\b`));
    assert.match(html, /Lab screen: not finished yet/);
    assert.match(html, />Turn on Developer mode</);
    assert.equal(app.state().view, view, 'not Home');
    assert.ok(shown(panel(app)), 'the panel shows');
  });
}

test('#388 the panel\'s link opens Settings on its Advanced tab', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('inbox')");
  await app.settle();
  assert.match(String(panel(app).innerHTML), /Open Settings › Advanced/);
  app.run('window.__tabs = []; window.showSettingsTab = (id) => window.__tabs.push(id);');
  await app.click('[data-testid="lab-locked-settings"]');
  await app.settle(10);
  assert.equal(app.state().view, 'settings');
  assert.equal(app.run('JSON.stringify(window.__tabs)'), '["advanced"]');
});

test('#388 a lab link while Developer mode is off opens no toast', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('dashboard')");
  await app.settle();
  for (const view of ['inbox', 'discovery', 'errors']) {
    app.run(`showView('${view}')`);
    await app.settle();
    assert.equal(app.el('#toast').classList.contains('hidden'), true, view);
  }
});

test('#388 a Home card leading to the Inbox (InboxActions.openCard) shows the Inbox lab panel while Developer mode is off', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('dashboard')");
  await app.settle();
  app.run("InboxActions.openCard('c1')");
  await app.settle();
  assert.equal(app.state().view, 'inbox');
  assert.ok(shown(panel(app)), 'the panel shows');
  assert.match(String(panel(app).innerHTML), /data-lab-view="inbox"/);
  assert.equal(app.el('#toast').classList.contains('hidden'), true);
});

test('#388 Developer mode turned on elsewhere while a lab panel shows: the screen opens at once', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('errors')");
  await app.settle();
  for (const fn of app.apiHandlers.onSettingsChanged || []) fn({ setupDone: true, developerMode: true });
  await app.settle(30);
  assert.equal(app.state().view, 'errors');
  assert.equal(shown(panel(app)), false, 'the panel hides');
  assert.equal(app.run('developerMode()'), true);
});

test('#388 the panel follows the interface language', async () => {
  const app = await page({ settings: { developerMode: false } });
  app.run("showView('inbox')");
  await app.settle();
  app.run("I18n.setLanguage('pt-BR'); I18n.notify()"); // as interface-language.js does
  await app.settle();
  const html = String(panel(app).innerHTML);
  assert.match(html, /Tela lab: ainda não está pronta/);
  assert.match(html, />Ligar o Modo desenvolvedor</);
  assert.match(titleOf(html), /^Caixa de entrada\b/);
});

test('#388 the button, when saving the setting fails: an error toast, the panel stays', async () => {
  const app = loadApp({
    api: {
      getSettings: async () => ({ setupDone: true, developerMode: false }),
      setSettings: async () => { throw new Error('disk full'); },
    },
  });
  await app.boot();
  app.run("showView('inbox')");
  await app.settle();
  await app.click('[data-testid="lab-locked-enable"]');
  await app.settle(10);
  assert.equal(app.run('developerMode()'), false);
  assert.equal(app.state().view, 'inbox');
  assert.ok(shown(panel(app)), 'the panel stays');
  assert.equal(app.el('#toast').classList.contains('hidden'), false);
  assert.match(String(app.el('#toast').innerHTML), /disk full/);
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
