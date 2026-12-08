// Steps of fronts/build/features/474-workflows-are-code.feature (#474, SEC-9): workflows, skills and seeds are
// code. The Workflows screen's notice (data-testid="workflows-code-notice": "workflows, skills and
// seeds are code; install only ones you trust") and the one-time warning on the first import or save
// of a file that is not bundled (data-testid="code-trust-warning", role="dialog"; its confirm button
// saves, Cancel saves nothing), remembered per file by its fingerprint. A not-bundled workflow is a
// copy of a bundled one under another file name in <scratch>/workspace/workflows (origin "custom").
// #408: the Builder's Save / Run buttons, Run's missing reason and its labels in Português (Brasil).
// Locators are roles and data-testid only (skills/ui-conventions).

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');
const { LOAD_TIMEOUT } = require('../../../../features/support/run-screen');

const root = path.join(__dirname, '..', '..', '..', '..');
const TRUST_TEXT = /install only (the )?ones you trust/i;
const workflowsDir = (e2e) => path.join(e2e.scratch, 'workspace', 'workflows');
const codeWarning = (page) => page.getByTestId('code-trust-warning').filter({ visible: true });
const readWorkflow = (e2e, file) => {
  try { return fs.readFileSync(path.join(workflowsDir(e2e), file), 'utf8'); } catch { return ''; }
};

Then('the Workflows screen notes that workflows, skills and seeds are code, to install only ones you trust', async ({ e2e }) => {
  const notice = e2e.window.getByTestId('workflows-code-notice').filter({ visible: true });
  await expect.soft(notice).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.soft(notice).toContainText(/workflows, skills and seeds are code/i);
  await expect.soft(notice).toContainText(TRUST_TEXT);
});

// a copy of the bundled retrospective.yaml (run-retrospective before #631) under another file and
// name: not bundled, never confirmed
Given('the workspace\'s workflows folder has a workflow {string} that is not bundled', async ({ e2e }, file) => {
  const name = file.replace(/\.ya?ml$/, '');
  const yaml = fs.readFileSync(path.join(root, 'workflows', 'retrospective.yaml'), 'utf8')
    .replace(/^(\s*name:\s*)(run-)?retrospective\s*$/m, `$1${name}`);
  fs.mkdirSync(workflowsDir(e2e), { recursive: true });
  fs.writeFileSync(path.join(workflowsDir(e2e), file), yaml);
  await e2e.window.reload();
  await e2e.window.waitForLoadState('domcontentloaded');
});

When('I open the workflow {string} in the builder', async ({ e2e }, file) => {
  const select = e2e.window.getByRole('combobox', { name: 'Open a workflow in the builder', exact: true });
  await expect(select.locator(`option[value="${file}"]`)).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await select.selectOption(file);
  await expect(e2e.window.getByRole('textbox', { name: 'Description', exact: true })).toBeEditable({ timeout: LOAD_TIMEOUT });
});

When('I set the builder\'s description to {string}', async ({ e2e }, text) => {
  await e2e.window.getByRole('textbox', { name: 'Description', exact: true }).fill(text);
});

When('I save the workflow in the builder', async ({ e2e }) => {
  await e2e.window.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).click();
});

Then('a warning says workflows, skills and seeds are code, to install only ones you trust', async ({ e2e }) => {
  const warning = codeWarning(e2e.window);
  await expect(warning).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(warning).toHaveAttribute('role', /^(alert)?dialog$/);
  await expect(warning).toContainText(/code/i);
  await expect(warning).toContainText(TRUST_TEXT);
});

// the warning's confirm button: any button of the dialog but Cancel
When('I confirm the code warning', async ({ e2e }) => {
  const warning = codeWarning(e2e.window);
  await expect(warning).toBeVisible({ timeout: LOAD_TIMEOUT });
  await warning.getByRole('button').filter({ hasNotText: /^\s*Cancel\s*$/ }).last().click();
  await expect(warning).toHaveCount(0);
});

Then('no code warning shows', async ({ e2e }) => {
  await expect(codeWarning(e2e.window)).toHaveCount(0);
});

Then('the workflow file {string} holds {string}', async ({ e2e }, file, text) => {
  await expect.poll(() => readWorkflow(e2e, file), { timeout: LOAD_TIMEOUT }).toContain(text);
});

Then('the workflow file {string} does not hold {string}', async ({ e2e }, file, text) => {
  expect(readWorkflow(e2e, file)).not.toContain(text);
});

// ---- #408: the Builder's Save / Run buttons and its labels ---------------------------------------------
// Save is the primary button (class "primary"), Run (#wb-run) a secondary one; Run is disabled until the
// workflow has a name and every step a task, the reason next to it (data-testid="wb-run-reason",
// "Missing: name and step 1 task"). The Builder's area is data-testid="workflow-builder"; its text
// (textContent: the category select's options too) holds no English label in Português (Brasil).
const builder = (page) => page.getByTestId('workflow-builder').filter({ visible: true });
const builderButton = (page, name) => builder(page).getByRole('button', { name, exact: true }).filter({ visible: true });
const runReason = (page) => builder(page).getByTestId('wb-run-reason');
const list = (s) => s.split(', ');
const wordRe = (s) => new RegExp(`(^|[^\\p{L}])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u');

Then('{string} is the builder\'s primary button and {string} a secondary one', async ({ e2e }, primary, secondary) => {
  await expect(builderButton(e2e.window, primary)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.soft(builderButton(e2e.window, primary)).toHaveClass(/\bprimary\b/);
  await expect.soft(builderButton(e2e.window, secondary)).toBeVisible();
  await expect.soft(builderButton(e2e.window, secondary)).not.toHaveClass(/\bprimary\b/);
});

Then('the builder\'s {string} button is disabled, saying {string}', async ({ e2e }, name, reason) => {
  await expect(builderButton(e2e.window, name)).toBeDisabled({ timeout: LOAD_TIMEOUT });
  await expect(runReason(e2e.window)).toBeVisible();
  await expect(runReason(e2e.window)).toHaveText(reason);
});

Then('the builder\'s {string} button is enabled, with no missing reason', async ({ e2e }, name) => {
  await expect(builderButton(e2e.window, name)).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await expect(runReason(e2e.window).filter({ visible: true })).toHaveCount(0);
});

// a field of the bar ("Workflow name") or of the selected desk ("What the agent does in this step": its task)
When('I fill the builder\'s {string} with {string}', async ({ e2e }, name, text) => {
  await builder(e2e.window).getByRole('textbox', { name, exact: true }).fill(text);
});

When('I click {string} in the builder', async ({ e2e }, name) => {
  // "+ Desk" / "+ Approval gate" exist in the toolbar (after the selected step) and after each arrow: the toolbar's is the first
  await builderButton(e2e.window, name).first().click();
});

Then('the builder shows {string}', async ({ e2e }, texts) => {
  await expect(builder(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  for (const text of list(texts)) await expect.soft(builder(e2e.window)).toContainText(text);
});

// whole words: "Custom" is not found inside "Customizar"
Then('the builder does not show {string}', async ({ e2e }, texts) => {
  await expect(builder(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  for (const text of list(texts)) await expect.soft(builder(e2e.window)).not.toContainText(wordRe(text));
});
