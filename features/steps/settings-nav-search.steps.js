// Steps of features/settings/general/settings-general.feature's #412 checks: Settings' menu
// (data-testid="settings-tabs", one button per section named by its label, the open one
// aria-current="page") shows every section without scrolling at 1400x900, its entries one line each; a
// labelled "Search settings" field (role="searchbox") finds a setting by its name across the sections and
// opens its section with the setting in view, and a name no setting has shows an empty state
// (data-testid="settings-search-empty"); each section's header says changes are saved automatically.
// Opening Settings and its sections reuses app.steps.js. Locators are roles and data-testid only
// (skills/ui-conventions).

const { expect } = require('@playwright/test');
const { When, Then } = require('./fixtures');

const LOAD_TIMEOUT = 30000;
const menu = (page) => page.getByTestId('settings-tabs').filter({ visible: true });
const section = (page, name) => menu(page).getByRole('button', { name, exact: true });
const search = (page) => page.getByRole('searchbox', { name: /search settings/i }).filter({ visible: true });
const listOf = (names) => names.split(',').map((n) => n.trim()).filter(Boolean);

// the window is the size the scenario names (the app opens at 1400x900, features/support/app.js); each
// entry lies whole inside the menu's visible box and the window, and the menu does not scroll
Then('in a {int}x{int} window the Settings menu shows {string} without scrolling', async ({ e2e }, width, height, names) => {
  const page = e2e.window;
  const nav = menu(page);
  await expect(nav).toBeVisible({ timeout: LOAD_TIMEOUT });
  expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([width, height]);
  const navBox = await nav.boundingBox();
  const bottom = Math.min(navBox.y + navBox.height, height);
  for (const name of listOf(names)) {
    const entry = section(page, name);
    await expect.soft(entry, `the "${name}" entry`).toBeInViewport({ ratio: 1 });
    const box = await entry.boundingBox();
    expect.soft(box && box.y >= navBox.y && box.y + box.height <= bottom + 0.5, `"${name}" lies inside the menu's visible box`).toBe(true);
  }
  const [scrollHeight, clientHeight] = await nav.evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect.soft(scrollHeight, 'the menu does not scroll').toBeLessThanOrEqual(clientHeight + 1);
});

// a query in the "Search settings" field, then Enter: the best match's section opens (assumed: typing
// filters, Enter opens; a live search that opens as you type takes the Enter too)
When('I search Settings for {string}', async ({ e2e }, query) => {
  const box = search(e2e.window);
  await expect(box).toBeVisible({ timeout: LOAD_TIMEOUT });
  await box.fill(query);
  await box.press('Enter');
});

// the section is the menu's current entry, its title shows, and its header (its title, then what it is
// for) says its changes save on their own
Then('the {string} settings section is open and says changes are saved automatically', async ({ e2e }, name) => {
  const page = e2e.window;
  await expect(section(page, name)).toHaveAttribute('aria-current', 'page', { timeout: LOAD_TIMEOUT });
  await expect(page.getByRole('heading', { name, exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByTestId('settings-saved-note').filter({ visible: true })).toHaveText(/saved automatically/i);
});

// a setting's control, named by the setting (its aria-label), whole in the window
Then('the {string} setting is in view', async ({ e2e }, name) => {
  const control = e2e.window.getByLabel(name, { exact: true }).filter({ visible: true });
  await expect(control).toBeInViewport({ timeout: LOAD_TIMEOUT });
});

Then('Settings search says no setting matches', async ({ e2e }) => {
  await expect(e2e.window.getByTestId('settings-search-empty')).toBeVisible({ timeout: LOAD_TIMEOUT });
});
