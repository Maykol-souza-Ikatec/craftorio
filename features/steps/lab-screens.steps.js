// Steps of features/215-lab-screens-developer-mode.feature (#215): Settings › Execution's old "Developer mode"
// (simulated runs) is now "Simulation mode" (data-setting="simulationMode", data-testid="settings-simulation-mode");
// a new "Developer mode" switch (data-setting="developerMode", data-testid="settings-developer-mode", off by
// default) shows the sidebar's lab screens: Inbox, Discovery, Documents, Findings, Errors, each with a blue LAB
// flag (span.nav-badge.nav-lab, text "LAB") in its usual place. Off, they are not in the sidebar, and a lab
// screen that is open goes back to Home.
// The switches are turned with control-channel.steps.js ("I turn on the {string} switch", by the checkbox's
// accessible name), the sidebar is read with app.steps.js. Locators are roles and data-testid only
// (skills/ui-conventions), plus the LAB flag's class the issue names.
// The demo workspace (features/support/app.js) has both switches on, so the suite's scenarios that open a lab
// screen keep working; these scenarios start from a workspace that never saved either of them (the defaults).

const { expect } = require('@playwright/test');
const { Given, When, Then } = require('./fixtures');

const LOAD_TIMEOUT = 30000;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const navItem = (page, name) => page.getByRole('navigation')
  .getByRole('button', { name: new RegExp(`^${escapeRe(name)}(\\s+LAB)?(\\s+\\d+)?(\\s+LAB)?$`) });

// a key set to undefined is dropped from settings.json when the launch merges the settings in (JSON.stringify)
Given('the app is open on a workspace that never turned on Simulation mode nor Developer mode', async ({ e2e }) => {
  await e2e.open({ settings: { simulationMode: undefined, developerMode: undefined } });
  await expect(navItem(e2e.window, 'Home')).toBeVisible({ timeout: LOAD_TIMEOUT });
});

Then('the sidebar offers {string} with a LAB flag', async ({ e2e }, name) => {
  const item = navItem(e2e.window, name);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(item.locator('.nav-badge.nav-lab')).toHaveText('LAB');
});

// what Settings › Execution saves, from another window of the app (an agents window): every window follows the
// pushed settings:changed (packages/ui-kit/interface-language.js), so this one hides its lab screens at once
When('Developer mode is turned off in another window of the app', async ({ e2e }) => {
  await e2e.window.evaluate(async () => { await window.api.setSettings({ developerMode: false }); });
});

// Home's own tabs show only on Home (home.steps.js)
Then('the app is back on Home', async ({ e2e }) => {
  const page = e2e.window;
  await expect(page.getByTestId('home-tab-overview')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(page.getByRole('main').getByRole('heading', { name: 'Errors', exact: true })).toBeHidden();
});
