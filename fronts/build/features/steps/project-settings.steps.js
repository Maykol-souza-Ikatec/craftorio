// Steps of the project's settings (#741): since the old New / Edit project dialog is gone, a project card's
// Edit opens the project's page with its settings open (data-testid="project-settings",
// fronts/analyser/views/project/project-settings.js). features/472-install-scripts.feature and
// fronts/build/features/workflows-repository.feature turn the per-project flags on there.
// Opening Edit reuses projects.steps.js ("I choose Edit on the project {string} in the Projects screen").
// #267: the settings are no longer one collapsible form but a page of five sections (Workflows, Workflow
// parameters, Documents, General, Advanced) with one save bar (fronts/build/features/projects/projects.feature).
//
// What the settings expose (the renderer's contract for these steps):
// - data-testid="project-settings": the settings panel, inside data-testid="project-page";
// - each per-project flag is a role="checkbox" named by its label ("Install dependencies without running
//   their scripts", "Prefer the repository's workflows"), in one of the sections: a step opens the section
//   that holds it (features/support/project-page.js revealInProjectSettings);
// - data-testid="project-settings-save": Save, in the save bar; a toast "Saved the settings of <name>" confirms it.
// #267 (NEW):
// - data-testid="project-settings-menu": the sections' list, on the left of data-testid="project-settings-content"
//   (the open section); at a narrow width (the app's minimum window, 1100 wide) the same items are pills above it;
// - data-testid="project-settings-nav-<id>" (only these carry the prefix): a section's item, <id> one of
//   workflows, params, documents, general, advanced (the same contract as the unit tests,
//   fronts/analyser/test/project-settings-sections-267.test.js); it holds the label and a summary of what the
//   section has chosen; the open one has aria-current="page" (or aria-selected="true");
// - Workflows: a row per kind, data-testid="settings-workflow-row-<kind>" (feature, fix, release, ci), its
//   choices tiles as in the new-project wizard's step 3 (role="button" with aria-pressed, or role="radio" with
//   aria-checked, named by the choice's label, e.g. "Remote PR · E2E first"); the workflow parameters the picked
//   tile sets are shown under the row (their labels and values as text, e.g. "Mode" … "Remote (pull request)");
// - Workflow parameters: one role="tab" per kind (named "Feature", "Fix", "Release", "CI"); each parameter
//   (a workflow input marked `project: true`) is data-testid="workflow-param-<input key>", shown only when its
//   `show_if` holds; an enum's choices are tiles (as above, named by the option's label), another input a
//   control named by its label; data-testid="param-origin-<key>" says where the value comes from ("workflow",
//   "repository", "detected" or "this project"), and data-testid="param-reset-<key>" ("Reset to default")
//   shows only on a value this project changed;
// - data-testid="project-settings-savebar": shown only with unsaved changes, it lists them (each change names
//   the parameter or the setting, e.g. "Push after the merge") and holds Discard
//   (data-testid="project-settings-discard") and Save (project-settings-save); nothing is saved before Save.

const { expect } = require('@playwright/test');
const { Then, When } = require('../../../../features/steps/fixtures');
const { projectSettings, revealInProjectSettings } = require('../../../../features/support/project-page');
const { fileOf } = require('../../../../features/support/workflows');

const LOAD_TIMEOUT = 30000;
const visible = (locator) => locator.filter({ visible: true });
const settings = (page) => projectSettings(page);
const setting = (page, label) => settings(page).getByRole('checkbox', { name: label, exact: true });
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slug = (label) => String(label).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SECTION_IDS = { 'workflow-parameters': 'params' };
const sectionId = (label) => SECTION_IDS[slug(label)] || slug(label);
const sectionItem = (page, label) => settings(page).getByTestId(`project-settings-nav-${sectionId(label)}`);
const sectionItems = (page) => settings(page).getByTestId(/^project-settings-nav-/);
const saveBar = (page) => visible(settings(page).getByTestId('project-settings-savebar'));
const workflowRow = (page, kind) => settings(page).getByTestId(`settings-workflow-row-${slug(kind)}`);
const param = (page, key) => settings(page).getByTestId(`workflow-param-${key}`);
// a tile (or a radio) of a row or a parameter, named by its label (a tile may add a description after it, and a
// workflow tile splits "Title · text" into two spans, its tooltip (title) holding the whole label)
const choice = (scope, label) => {
  const name = new RegExp(`^\\s*${escapeRe(label)}`);
  return scope.getByRole('button', { name }).or(scope.getByRole('radio', { name }))
    .or(scope.getByTitle(label, { exact: true })).first();
};
const isPicked = (el) => el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true';
const isOpen = (el) => ['page', 'true', 'step', 'location'].includes(el.getAttribute('aria-current') || '') || el.getAttribute('aria-selected') === 'true';
const rectOf = async (locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not laid out');
  return b;
};

Then('the project settings show {string} turned {word}', async ({ e2e }, label, state) => {
  const box = setting(e2e.window, label);
  await revealInProjectSettings(e2e.window, box, LOAD_TIMEOUT);
  await expect(box, `the project setting "${label}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  if (state === 'on') await expect(box).toBeChecked();
  else if (state === 'off') await expect(box).not.toBeChecked();
  else throw new Error(`"turned ${state}": expected "on" or "off"`);
});

When('I turn on {string} in the project settings', async ({ e2e }, label) => {
  const box = setting(e2e.window, label);
  await revealInProjectSettings(e2e.window, box, LOAD_TIMEOUT);
  await box.check();
});

When('I save the project settings', async ({ e2e }) => {
  await settings(e2e.window).getByTestId('project-settings-save').click();
  await expect(e2e.window.getByText(/^Saved the settings of /).first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  e2e.projectSettingsPicks = null; // the picks are the saved values now
});

// ---- #267: the sections, the Workflows rows, the Workflow parameters and the save bar ----------------------

// in this order, each item holding its label and a summary (more text than the label); the list on the left
// of the open section, its items one under the other
Then('the project settings list the sections {string}, {string}, {string}, {string} and {string} on the left, each with a summary', async ({ e2e }, a, b, c, d, e) => {
  const page = e2e.window;
  const labels = [a, b, c, d, e];
  await expect(sectionItems(page)).toHaveCount(labels.length, { timeout: LOAD_TIMEOUT });
  const ids = await sectionItems(page).evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
  expect(ids, 'the sections, in this order').toEqual(labels.map((l) => `project-settings-nav-${sectionId(l)}`));
  for (const label of labels) {
    const item = sectionItem(page, label);
    await expect(item).toBeVisible();
    await expect(item).toContainText(label);
    const text = (await item.innerText()).replace(/\s+/g, ' ').trim();
    expect.soft(text.length, `the section "${label}" shows a summary next to its label ("${text}")`).toBeGreaterThan(label.length);
  }
  const nav = await rectOf(settings(page).getByTestId('project-settings-menu'));
  const content = await rectOf(settings(page).getByTestId('project-settings-content'));
  expect(nav.x + nav.width, 'the sections are listed on the left of the open section').toBeLessThanOrEqual(content.x + 1);
  const first = await rectOf(sectionItem(page, a));
  const second = await rectOf(sectionItem(page, b));
  expect(second.y, 'the sections are one under the other').toBeGreaterThanOrEqual(first.y + first.height - 1);
});

// a narrow window: the same items as pills in a row above the open section
Then("the project settings' sections are pills above the open section", async ({ e2e }) => {
  const page = e2e.window;
  await expect(sectionItems(page).first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  const nav = await rectOf(settings(page).getByTestId('project-settings-menu'));
  const content = await rectOf(settings(page).getByTestId('project-settings-content'));
  expect(nav.y + nav.height, 'the sections sit above the open section').toBeLessThanOrEqual(content.y + 1);
  const first = await rectOf(sectionItems(page).nth(0));
  const second = await rectOf(sectionItems(page).nth(1));
  expect(Math.abs(second.y - first.y), 'the first two sections are pills side by side').toBeLessThan(first.height / 2);
});

When('I open the {string} section of the project settings', async ({ e2e }, label) => {
  const item = sectionItem(e2e.window, label);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await item.click();
  await expect.poll(() => item.evaluate(isOpen), { message: `the section "${label}" is open`, timeout: LOAD_TIMEOUT }).toBe(true);
});

Then("the project settings' Workflows section has a row for {string}, {string}, {string} and {string}", async ({ e2e }, a, b, c, d) => {
  for (const kind of [a, b, c, d]) {
    const row = workflowRow(e2e.window, kind);
    await expect(row, `the Workflows row of "${kind}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(row).toContainText(kind);
  }
});

// remembers the tile picked before, which a Discard puts back ("the project settings have no unsaved changes")
When('I pick {string} for the {string} workflow in the project settings', async ({ e2e }, label, kind) => {
  const row = workflowRow(e2e.window, kind);
  await expect(row).toBeVisible({ timeout: LOAD_TIMEOUT });
  const picked = row.locator('[aria-pressed="true"], [aria-checked="true"]');
  const before = (await picked.count())
    ? await picked.first().evaluate((el) => (el.getAttribute('title') || el.textContent || '').trim() || null)
    : null;
  const tile = choice(row, label);
  await tile.click();
  await expect.poll(() => tile.evaluate(isPicked), { message: `"${label}" is picked for "${kind}"` }).toBe(true);
  e2e.projectSettingsPicks = { ...(e2e.projectSettingsPicks || {}), [kind]: { label, before } };
});

// the workflow parameters the picked tile sets, shown under the row
Then('the {string} workflow row of the project settings shows {string} for {string}', async ({ e2e }, kind, value, label) => {
  const row = workflowRow(e2e.window, kind);
  await expect(row).toContainText(label, { timeout: LOAD_TIMEOUT });
  await expect(row).toContainText(value);
});

Then("the project settings' save bar lists the unsaved change {string}", async ({ e2e }, change) => {
  const bar = saveBar(e2e.window);
  await expect(bar, 'the save bar shows the unsaved changes').toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(bar).toContainText(change);
  await expect(bar.getByTestId('project-settings-discard')).toBeVisible();
  await expect(bar.getByTestId('project-settings-save')).toBeVisible();
});

// no save bar; a Workflows row picked in this scenario shows its earlier pick again (Discard put it back)
Then('the project settings have no unsaved changes', async ({ e2e }) => {
  const page = e2e.window;
  await expect(settings(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(saveBar(page)).toHaveCount(0, { timeout: LOAD_TIMEOUT });
  for (const [kind, { label, before }] of Object.entries(e2e.projectSettingsPicks || {})) {
    if (before === label) continue;
    const tile = choice(workflowRow(page, kind), label);
    await expect.poll(() => tile.evaluate(isPicked), { message: `"${label}" is no longer picked for "${kind}"` }).toBe(false);
    if (before) await expect.poll(() => choice(workflowRow(page, kind), before).evaluate(isPicked), { message: `"${before}" is picked again for "${kind}"` }).toBe(true);
  }
});

// #278 (NEW): the Workflows section lists the 11 issue types (packages/shared/issue-types.js ISSUE_TYPES), each a
// row data-testid="project-settings-kind-<type>" naming the type and holding one combobox (a select whose option
// values are workflow files) set to the workflow that type runs for this project: the project's own choice, else the
// manifest's `kinds`, else the bundled default; a type whose workflow is not installed shows the one it falls back to
// (feature, revert → fix). A table | type | workflow | (a workflow by its file, name or title).
const ISSUE_TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
const typeRow = (page, type) => settings(page).getByTestId(`project-settings-kind-${type}`);
Then("the project settings' Workflows section lists each issue type with its workflow", async ({ e2e }, table) => {
  const page = e2e.window;
  for (const type of ISSUE_TYPES) {
    await expect(typeRow(page, type), `the Workflows row of the issue type "${type}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(typeRow(page, type)).toContainText(type, { ignoreCase: true });
  }
  for (const { type, workflow } of table.hashes()) {
    await expect(typeRow(page, type).getByRole('combobox').first(), `the workflow of the issue type "${type}"`).toHaveValue(fileOf(workflow), { timeout: LOAD_TIMEOUT });
  }
});

When('I choose the workflow {string} for the issue type {string} in the project settings', async ({ e2e }, workflow, type) => {
  const select = typeRow(e2e.window, type).getByRole('combobox').first();
  await expect(select).toBeVisible({ timeout: LOAD_TIMEOUT });
  await select.selectOption(fileOf(workflow));
});

When("I discard the project settings' changes", async ({ e2e }) => {
  await saveBar(e2e.window).getByTestId('project-settings-discard').click();
});

When("I open the {string} tab of the project's workflow parameters", async ({ e2e }, kind) => {
  const tab = settings(e2e.window).getByRole('tab', { name: kind, exact: true });
  await expect(tab).toBeVisible({ timeout: LOAD_TIMEOUT });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
});

// an enum's tile, else the option of its select
When("I pick {string} for the project's workflow parameter {string}", async ({ e2e }, option, key) => {
  const field = param(e2e.window, key);
  await expect(field).toBeVisible({ timeout: LOAD_TIMEOUT });
  const select = field.getByRole('combobox');
  if (await select.count()) await select.first().selectOption({ label: option });
  else await choice(field, option).click();
});

// the value shown (the picked tile, or the select's option) and where it comes from; "Reset to default" shows
// only on a value this project changed
Then("the project's workflow parameter {string} is {string}, from {string}", async ({ e2e }, key, value, origin) => {
  const page = e2e.window;
  const field = param(page, key);
  await expect(field, `the workflow parameter "${key}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  const select = field.getByRole('combobox');
  if (await select.count()) {
    await expect.poll(() => select.first().evaluate((el) => el.selectedOptions?.[0]?.textContent?.trim() || ''), { message: `"${key}" shows "${value}"` }).toBe(value);
  } else {
    await expect.poll(() => choice(field, value).evaluate(isPicked), { message: `"${key}" shows "${value}"` }).toBe(true);
  }
  // only the exception is shown (owner, 2026-12-03): the badge of a value at the workflow's default is drawn, hidden
  const from = settings(page).getByTestId(`param-origin-${key}`);
  if (origin.toLowerCase() === 'workflow') await expect(from, `"${key}" shows no origin badge at the workflow's default`).toBeHidden();
  else await expect(from).toBeVisible();
  await expect(from).toContainText(new RegExp(escapeRe(origin), 'i'));
  const reset = visible(settings(page).getByTestId(`param-reset-${key}`));
  if (origin.toLowerCase() === 'this project') await expect(reset, `"${key}" offers Reset to default`).toHaveCount(1);
  else await expect(reset, `"${key}" offers no Reset to default`).toHaveCount(0);
});

// its show_if does not hold (e.g. push_after_merge out of the Local mode)
Then("the project's workflow parameter {string} is not shown", async ({ e2e }, key) => {
  await expect(visible(param(e2e.window, key))).toHaveCount(0, { timeout: LOAD_TIMEOUT });
});

When("I reset the project's workflow parameter {string} to its default", async ({ e2e }, key) => {
  const reset = settings(e2e.window).getByTestId(`param-reset-${key}`);
  await expect(reset).toBeVisible({ timeout: LOAD_TIMEOUT });
  await reset.click();
});

// ---- #290: the Documents section's "Commit and push automatically" -----------------------------------------
// - data-testid="project-docs": where the documents live (#259, a native select: "This repository" or another
//   project, named by its name);
// - data-testid="docs-push-switch" (NEW): "Commit and push automatically", a role="checkbox" named by its label
//   (as the other flags: "the project settings show … turned …", "I turn on … in the project settings"), off by
//   default, shown only while the documents live in another project's repository (as soon as it is picked,
//   before Save); saved as the project's docs.push;
// - data-testid="docs-push-warning" (NEW): one line next to it, shown only when that repository is public.

When("I keep the project's documents in the repository of {string}", async ({ e2e }, name) => {
  const where = settings(e2e.window).getByTestId('project-docs');
  await revealInProjectSettings(e2e.window, where, LOAD_TIMEOUT);
  await where.selectOption({ label: name });
});

// a setting the open section does not show
Then('the project settings do not offer {string}', async ({ e2e }, label) => {
  await expect(settings(e2e.window).getByTestId('project-settings-content')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(visible(setting(e2e.window, label)), `the project settings offer no "${label}"`).toHaveCount(0);
});

Then("the project settings warn that the documents' repository is public", async ({ e2e }) => {
  const warning = settings(e2e.window).getByTestId('docs-push-warning');
  await expect(warning, 'the warning that the documents repository is public').toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(warning).toContainText(/public/i);
});
