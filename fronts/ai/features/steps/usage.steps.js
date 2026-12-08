// Steps of fronts/ai/features/usage.feature (#783): in a browser tab against the engine server, the ▶ of
// the GitHub Actions card's `gh auth refresh -s user` asks for confirmation, then opens a terminal tab of
// the dock running that command on the engine (term:open kind 'command'). The served engine and its
// browser UI come from features/support/served.js ("Given the engine is served on this machine" and
// "When I open the served UI in the browser" in features/steps/engine-version.steps.js); "the confirm
// dialog asks {string}" is fronts/build/features/steps/roadmap-stage-menu.steps.js's.
//
// Locators are roles and data-testid only (skills/ui-conventions), all existing:
//   button "Run in a terminal: <command>"   the ▶ of a suggested command (packages/ui-kit/command-hint.js)
//   confirm-modal                           the app's confirm dialog (index.html)
//   region "Terminals"                      the terminal dock (#term-dock); its tabs are role tab
//   toast                                   a toast
//   usage-provider-card                     a CLI's card on Usage (#410: its stats' labels)
//   usage-prices                            the model prices table (#410: to add on #usage-prices; its
//                                           inputs get real labels, by role textbox and name)
//   link/button "…Agents & CLIs…"           #410: in the GitHub Actions card when gh is not signed in

const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
// what getActionsUsage answers when gh lacks the `user` scope (packages/engine/domains/usage/actions-usage.js)
const NO_SCOPE = { error: 'GitHub billing usage needs the gh "user" scope', hint: 'gh auth refresh -s user', includedMinutes: 2000 };

// #410: what getActionsUsage answers when gh has no account signed in (gh api user fails)
const NOT_SIGNED_IN_ERROR = 'gh api user failed: To get started with GitHub CLI, please run:  gh auth login';
const NOT_SIGNED_IN = { error: NOT_SIGNED_IN_ERROR, includedMinutes: 2000 };

const apiPath = (url) => decodeURIComponent(new URL(url).pathname);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const actionsCard = (page) => page.locator('[data-provider="actions"]').filter({ visible: true }).first();
// #410: a CLI's card on Usage by the name in its title; the model prices table (data-testid="usage-prices",
// to add on #usage-prices)
const providerCard = (page, name) => page.getByTestId('usage-provider-card').filter({ visible: true }).filter({ hasText: name }).first();
const pricesTable = (page) => page.getByTestId('usage-prices').filter({ visible: true });
const confirmModal = (page) => page.getByTestId('confirm-modal');
const termDock = (page) => page.getByRole('region', { name: 'Terminals', exact: true });
const termTabs = (page) => termDock(page).getByRole('tab');

// The served engine's gh has no account in the scenario's HOME: its answer without the scope is faked at
// the HTTP surface the browser sees (set before the served UI opens, the window is still on about:blank).
Given('gh on the served engine lacks the {string} scope for GitHub\'s billing usage', async ({ e2e }, scope) => {
  expect(scope).toBe('user');
  await e2e.window.route((url) => apiPath(url.href) === '/api/usage:actions', (route) => route.fulfill({ json: { result: NO_SCOPE } }));
});

// #410: the same, gh with no account signed in (getActionsUsage's answer when `gh api user` fails)
Given('gh on the served engine is not signed in', async ({ e2e }) => {
  await e2e.window.route((url) => apiPath(url.href) === '/api/usage:actions', (route) => route.fulfill({ json: { result: NOT_SIGNED_IN } }));
});

// #410: in the default Tokens display mode a card's stats are labelled as tokens, not as cost
Then('the {string} card on Usage labels its stats {string} and {string}', async ({ e2e }, name, first, second) => {
  const card = providerCard(e2e.window, name);
  await expect(card).toBeVisible({ timeout: LOAD_TIMEOUT });
  for (const label of [first, second]) await expect(card.getByText(label, { exact: true }), `the stat "${label}" of ${name}'s card`).toBeVisible();
});

// #410: every input of the model prices table has a real label (its accessible name starts with the
// column's word; it may carry the model too), and no column header is empty
Then('the model prices table labels its inputs {string}, {string}, {string} and {string}', async ({ e2e }, model, input, output, cacheRead) => {
  const labels = [model, input, output, cacheRead];
  const table = pricesTable(e2e.window);
  await expect(table).toBeVisible({ timeout: LOAD_TIMEOUT });
  for (const label of labels) {
    await expect(table.getByRole('textbox', { name: new RegExp(`^${escapeRe(label)}`) }).first(), `a price input labelled "${label}"`).toBeVisible();
  }
  const headers = table.getByRole('columnheader');
  const count = await headers.count();
  for (let i = 0; i < count; i++) {
    const text = ((await headers.nth(i).getAttribute('aria-label')) || (await headers.nth(i).innerText())).trim();
    expect(text, `column header ${i + 1} of the model prices table is not empty`).not.toBe('');
  }
});

// #410: the card says why in plain words, links to where to fix it, and gh's raw error waits behind a
// disclosure (absent or hidden until asked for)
Then('the GitHub Actions card says {string}, links to {string} and keeps gh\'s raw error out of sight', async ({ e2e }, text, linkName) => {
  const card = actionsCard(e2e.window);
  await expect(card).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(card).toContainText('GitHub Actions');
  await expect(card).toContainText(text, { timeout: LOAD_TIMEOUT });
  const name = new RegExp(escapeRe(linkName));
  await expect(card.getByRole('link', { name }).or(card.getByRole('button', { name })).first()).toBeVisible();
  await expect(card.getByText('gh api user failed')).toBeHidden();
});

When('I follow {string} on the GitHub Actions card', async ({ e2e }, linkName) => {
  const card = actionsCard(e2e.window);
  const name = new RegExp(escapeRe(linkName));
  await card.getByRole('link', { name }).or(card.getByRole('button', { name })).first().click();
});

Then('the GitHub Actions card says {string} and suggests {string}', async ({ e2e }, text, command) => {
  const card = actionsCard(e2e.window);
  await expect(card).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(card).toContainText('GitHub Actions');
  await expect(card).toContainText(text, { timeout: LOAD_TIMEOUT });
  await expect(card.getByRole('button', { name: `Run in a terminal: ${command}`, exact: true })).toBeVisible();
});

// The browser's calls to the engine's term:open from here on are recorded (e2e.termOpens), with the
// engine's HTTP status, to check the terminal is the engine's and the engine accepted the command.
When('I click the ▶ of {string}', async ({ e2e }, command) => {
  const page = e2e.window;
  e2e.termOpens = [];
  page.on('response', (res) => {
    if (res.request().method() !== 'POST' || apiPath(res.url()) !== '/api/term:open') return;
    let arg = null;
    try { arg = JSON.parse(res.request().postData() || '{}').arg; } catch { arg = null; }
    e2e.termOpens.push({ arg, status: res.status() });
  });
  await page.getByRole('button', { name: `Run in a terminal: ${command}`, exact: true }).filter({ visible: true }).first().click();
});

When('I click {string} in the confirm dialog', async ({ e2e }, name) => {
  const dialog = confirmModal(e2e.window);
  await expect(dialog).toBeVisible({ timeout: LOAD_TIMEOUT });
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog).toBeHidden();
});

Then('a terminal tab opens in the dock running {string}', async ({ e2e }, command) => {
  const page = e2e.window;
  await expect(termDock(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(termTabs(page)).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(termDock(page).getByRole('tab', { selected: true })).toBeVisible();
  // the engine was asked for that exact command, kind 'command', and accepted it
  await expect.poll(() => e2e.termOpens.length, { timeout: LOAD_TIMEOUT, message: 'the browser called the engine\'s term:open' }).toBeGreaterThan(0);
  expect(e2e.termOpens.map((o) => ({ kind: o.arg?.kind, command: o.arg?.command }))).toEqual([{ kind: 'command', command }]);
  expect(e2e.termOpens[0].status, 'the engine accepted the command (term:open answered 200)').toBe(200);
  // the tab shows the command it runs (its pane, its title or its label)
  const tab = termDock(page).getByRole('tab', { selected: true });
  const said = async () => `${await tab.getAttribute('title') || ''} ${await tab.getAttribute('aria-label') || ''} ${await termDock(page).innerText()}`;
  await expect.poll(said, { timeout: LOAD_TIMEOUT }).toContain(command);
});

Then('no terminal tab opens in the dock', async ({ e2e }) => {
  // the dialog has closed on Cancel (the click step waits for it): a declined command opens nothing after
  await expect(termTabs(e2e.window)).toHaveCount(0);
  expect(e2e.termOpens || [], 'the browser never called the engine\'s term:open').toEqual([]);
});

Then('no toast says {string}', async ({ e2e }, text) => {
  await expect(e2e.window.getByTestId('toast').filter({ hasText: text })).toHaveCount(0);
});
