// Steps of fronts/ai/features/agents.feature (#297): the Agents screen's workflow agents, their "Customize
// look" editor with its full-size robot preview, the robots on their cards painted in their role
// colour, and the Analytics Agents tab's small card robots. Opening the screen, Home's tabs and
// Analytics' tabs reuse app.steps.js, home.steps.js and run.steps.js. Locators are roles and
// data-testid only (skills/ui-conventions):
//   agent-card           an agent's card on the Agents screen (data-id: the agent's id; a workflow's
//                        agent is `workflow:<file>:<agent key>`)
//   agent-card-robot     inside it, the card's robot (data-color: the colour it is painted in, the
//                        role's `color` of the workflow YAML while the look was never customised)
//   agent-editor-robot   the agent editor's robot preview
//   agents-card-robot    the robot of an Analytics › Agents card (agents-card-<id>, analytics-agents.steps.js)
// The editor's title is a heading; its prompt a textbox named "Prompt …"; it closes with "Cancel".
// #309, inside the editor (#agent-modal), each colour row `.ag-color[data-color]` (body: "Main
// color", shell: "Shell", visor: "Visor", glow: "Glow") holds:
//   agent-color-hex        the text field of the colour, #RRGGBB in upper case
//   agent-color-custom     the custom swatch, selected (class active or aria-pressed) for a typed colour
//   agent-color-hex-error  the message of an invalid hex
// The preview (agent-editor-robot) is painted with the colour: its data-color, or the hex in its svg.
// #409, the Agents and Skills screens' lists:
//   agents-search / skills-search                  the screen's search field (a textbox)
//   agents-origin-filter / skills-origin-filter    the origin filters: buttons (or radios) "System",
//                                                  "Mine", "Workflows" (aria-pressed / aria-checked)
//   agent-card                                     an agent's row or card, as above (also in the tables)
//   agent-name / skill-name                        inside a row, the name as shown
//   skill-row                                      a skill's row on the Skills screen (data-id: its id)
//   skill-used-by                                  inside it, the "Used by" cell (column header "Used by")
//   skill-menu                                     inside it, the ⋯ button (aria-haspopup="menu", an
//                                                  accessible name) opening the shared menu (role menu)
// Every action of a row is a <button> with an accessible name: Tab reaches it, Enter presses it.
// The confirmation of "Move to trash" is the app's confirm dialog (confirm-modal).

const { expect } = require('@playwright/test');
const { When, Then } = require('../../../../features/steps/fixtures');
// a size off by a pixel or two still matches the baseline (features/support/baseline-size.js)
const { fitToBaseline } = require('../../../../features/support/baseline-size');

const LOAD_TIMEOUT = 30000;
// a desktop window's preview: 280 px, give or take the rounding of borders and zoom
const TOLERANCE = 10;
const ANALYTICS_IDS = { Oracle: 'oracle', 'Product Owner': 'product-owner', Supervisor: 'supervisor' };

const workflowCard = (page, key, file) => page.locator(`[data-testid="agent-card"][data-id="workflow:${file}:${key}"]`);
const cardRobot = (page, key, file) => workflowCard(page, key, file).getByTestId('agent-card-robot');
const editorRobot = (page) => page.getByTestId('agent-editor-robot');

async function expectSize(locator, w, h, what) {
  await expect(locator, what).toBeVisible({ timeout: LOAD_TIMEOUT });
  const box = await locator.boundingBox();
  expect(box, `${what} has a size`).toBeTruthy();
  expect(box.width, `${what}'s width (${box.width})`).toBeGreaterThanOrEqual(w - TOLERANCE);
  expect(box.width, `${what}'s width (${box.width})`).toBeLessThanOrEqual(w + TOLERANCE);
  expect(box.height, `${what}'s height (${box.height})`).toBeGreaterThanOrEqual(h - TOLERANCE);
  expect(box.height, `${what}'s height (${box.height})`).toBeLessThanOrEqual(h + TOLERANCE);
}

Then('the workflow agent {string} of {string} offers {string} and not {string}', async ({ e2e }, key, file, shown, gone) => {
  const card = workflowCard(e2e.window, key, file);
  await card.scrollIntoViewIfNeeded({ timeout: LOAD_TIMEOUT });
  await expect(card.getByRole('button', { name: shown, exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: gone, exact: true })).toHaveCount(0);
});

When('I click {string} on the workflow agent {string} of {string}', async ({ e2e }, button, key, file) => {
  const card = workflowCard(e2e.window, key, file);
  await card.scrollIntoViewIfNeeded({ timeout: LOAD_TIMEOUT });
  await card.getByRole('button', { name: button, exact: true }).click();
});

Then('the agent editor is titled {string}', async ({ e2e }, title) => {
  await expect(e2e.window.getByRole('heading', { name: title, exact: true })).toBeVisible({ timeout: LOAD_TIMEOUT });
});

Then('the agent editor\'s robot preview is {int}x{int} pixels', async ({ e2e }, w, h) => {
  await expectSize(editorRobot(e2e.window), w, h, 'the agent editor\'s robot preview');
});

Then('the agent editor\'s prompt is read-only', async ({ e2e }) => {
  const prompt = e2e.window.getByRole('textbox', { name: /^Prompt\b/ }).filter({ visible: true }).first();
  await expect(prompt).toBeVisible();
  await expect(prompt).not.toBeEditable();
});

When('I close the agent editor', async ({ e2e }) => {
  const page = e2e.window;
  await page.getByRole('button', { name: 'Cancel', exact: true }).filter({ visible: true }).first().click();
  await expect(editorRobot(page)).toBeHidden();
});

Then('the robots of the Analytics agent cards {string}, {string} and {string} are {int}x{int} pixels', async ({ e2e }, a, b, c, w, h) => {
  for (const name of [a, b, c]) {
    const id = ANALYTICS_IDS[name];
    expect(id, `a known Analytics agent (${Object.keys(ANALYTICS_IDS).join(', ')})`).toBeTruthy();
    await expectSize(e2e.window.getByTestId(`agents-card-${id}`).getByTestId('agents-card-robot'), w, h, `the robot of the ${name} card`);
  }
});

Then('the card robot of the workflow agent {string} of {string} is painted {string}', async ({ e2e }, key, file, color) => {
  const robot = cardRobot(e2e.window, key, file);
  await robot.scrollIntoViewIfNeeded({ timeout: LOAD_TIMEOUT });
  await expect(robot).toHaveAttribute('data-color', new RegExp(`^${color}$`, 'i'));
});

// the drawings themselves differ, not only their data-color
Then('the card robots of the workflow agents {string} and {string} of {string} look different', async ({ e2e }, k1, k2, file) => {
  const page = e2e.window;
  const markup = async (key) => {
    const robot = cardRobot(page, key, file);
    await expect(robot.locator('svg').first()).toBeAttached({ timeout: LOAD_TIMEOUT });
    // the svg's own ids (gradients, filters) differ per drawing: compare without them
    return (await robot.innerHTML()).replace(/\b(id|filter|fill|clip-path|mask)="url\(#[^)]*\)"/g, '').replace(/\bid="[^"]*"/g, '');
  };
  expect(await markup(k1), `${k1} and ${k2} draw the same robot`).not.toEqual(await markup(k2));
});

// ---- a custom colour typed as a hex (#309) -------------------------------------------------------------

const COLOR_ROWS = { 'Main color': 'body', Shell: 'shell', Visor: 'visor', Glow: 'glow' };
const editor = (page) => page.locator('#agent-modal');
// the editor's card (the form), the key screen of the look: not the overlay around it
const editorCard = (page) => editor(page).locator('#agent-form');
const colorRow = (page, label) => {
  const key = COLOR_ROWS[label];
  expect(key, `a known colour row (${Object.keys(COLOR_ROWS).join(', ')})`).toBeTruthy();
  return editor(page).locator(`.ag-color[data-color="${key}"]`);
};
const hexField = (page, label) => colorRow(page, label).getByTestId('agent-color-hex');

// typed and committed (Tab), as a person leaves the field
When('I type {string} in the {string} colour field', async ({ e2e }, hex, label) => {
  const field = hexField(e2e.window, label);
  await expect(field).toBeVisible({ timeout: LOAD_TIMEOUT });
  await field.fill(hex);
  await field.press('Tab');
});

Then('the {string} colour field shows {string}', async ({ e2e }, label, hex) => {
  await expect(hexField(e2e.window, label)).toHaveValue(hex);
});

Then('the {string} custom colour swatch is selected', async ({ e2e }, label) => {
  const swatch = colorRow(e2e.window, label).getByTestId('agent-color-custom');
  await expect(swatch).toBeVisible();
  await expect.poll(() => swatch.evaluate((el) => el.classList.contains('active') || el.getAttribute('aria-pressed') === 'true'),
    { message: `the ${label} custom swatch is selected` }).toBe(true);
});

Then('the {string} colour field warns', async ({ e2e }, label) => {
  await expect(colorRow(e2e.window, label).getByTestId('agent-color-hex-error')).toHaveText(/\S/);
});

Then('the agent editor\'s robot preview is painted {string}', async ({ e2e }, color) => {
  const robot = editorRobot(e2e.window);
  await expect(robot).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.poll(() => robot.evaluate((el, hex) => (el.getAttribute('data-color') || '').toUpperCase() === hex
    || el.innerHTML.toUpperCase().includes(hex), color.toUpperCase()), { message: `the robot preview is painted ${color}` }).toBe(true);
});

When('I save the agent editor', async ({ e2e }) => {
  const page = e2e.window;
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editorRobot(page)).toBeHidden();
});

// ---- search, origin filters, "Used by" and the ⋯ menu (#409) --------------------------------------------

const SCREENS = { Agents: { prefix: 'agents', row: 'agent-card', name: 'agent-name' }, Skills: { prefix: 'skills', row: 'skill-row', name: 'skill-name' } };
const screenOf = (word) => {
  const s = SCREENS[word];
  expect(s, `a known screen (${Object.keys(SCREENS).join(', ')})`).toBeTruthy();
  return s;
};
// the rows of the screen whose shown name is exactly `name`
const rowsNamed = (page, s, name) => page.getByTestId(s.row).filter({ visible: true })
  .filter({ has: page.getByTestId(s.name).getByText(name, { exact: true }) });
const skillRow = (page, id) => page.locator(`[data-testid="skill-row"][data-id="${id}"]`);

// typed as a person types (an empty text clears the search)
When('I search the {word} screen for {string}', async ({ e2e }, word, text) => {
  const field = e2e.window.getByTestId(`${screenOf(word).prefix}-search`);
  await expect(field).toBeVisible({ timeout: LOAD_TIMEOUT });
  await field.fill('');
  if (text) await field.pressSequentially(text);
});

When('I filter the {word} screen by origin {string}', async ({ e2e }, word, origin) => {
  const group = e2e.window.getByTestId(`${screenOf(word).prefix}-origin-filter`);
  await expect(group).toBeVisible({ timeout: LOAD_TIMEOUT });
  const option = group.getByRole('button', { name: origin, exact: true }).or(group.getByRole('radio', { name: origin, exact: true }));
  await option.click();
  await expect.poll(() => option.evaluate((el) => el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' || el.checked === true),
    { message: `the "${origin}" origin filter is on` }).toBe(true);
});

Then('the {word} screen lists {string} and not {string}', async ({ e2e }, word, shown, gone) => {
  const s = screenOf(word);
  await expect(rowsNamed(e2e.window, s, shown).first(), `the ${word} screen lists "${shown}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(rowsNamed(e2e.window, s, gone), `the ${word} screen does not list "${gone}"`).toHaveCount(0);
});

Then('the skill {string} is used by {string} and {string}', async ({ e2e }, id, a, b) => {
  const page = e2e.window;
  await expect(page.getByRole('columnheader', { name: 'Used by', exact: true })).toBeVisible({ timeout: LOAD_TIMEOUT });
  const cell = skillRow(page, id).getByTestId('skill-used-by');
  await expect(cell).toContainText(a);
  await expect(cell).toContainText(b);
});

When('I choose {string} in the ⋯ menu of the skill {string}', async ({ e2e }, item, id) => {
  const page = e2e.window;
  const button = skillRow(page, id).getByTestId('skill-menu');
  await expect(button).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(button).toHaveAttribute('aria-haspopup', 'menu');
  await expect(button).toHaveAccessibleName(/\S/);
  await button.click();
  await page.getByRole('menu').filter({ visible: true }).getByRole('menuitem', { name: item, exact: true }).click();
});

Then('the confirm dialog names {string} and {string}', async ({ e2e }, a, b) => {
  const dialog = e2e.window.getByTestId('confirm-modal');
  await expect(dialog).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(dialog).toContainText(a);
  await expect(dialog).toContainText(b);
});

// keyboard only: Tab from where the focus is (the search field) until the row's named button has it
const MAX_TABS = 80;
When('I reach {string} of the workflow agent {string} of {string} with Tab and press Enter', async ({ e2e }, label, key, file) => {
  const page = e2e.window;
  const button = workflowCard(page, key, file).getByRole('button', { name: label, exact: true });
  await expect(button).toBeVisible({ timeout: LOAD_TIMEOUT });
  const focused = () => button.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < MAX_TABS && !(await focused()); i++) await page.keyboard.press('Tab');
  expect(await focused(), `Tab reaches "${label}" of ${key} (${file}) within ${MAX_TABS} presses`).toBe(true);
  await page.keyboard.press('Enter');
});

// modelled on "the board looks like the baseline" (backlog.steps.js): the config's toHaveScreenshot
Then('the look modal looks like the baseline {string}', async ({ e2e }, name) => {
  const card = editorCard(e2e.window);
  await expect(card).toBeVisible();
  await fitToBaseline(card, name);
  await expect(card).toHaveScreenshot(name);
});
