// Steps of features/121-ptbr-leftover-texts.feature (#121): with the interface in Português (Brasil), the
// texts left in English read in Portuguese: Settings › General's refusal to change the workspace while a
// run is in progress, the project City's warning when WebGL cannot draw it, the Product Owner's plan.
// Reused: app.steps.js ("I open {string} in the sidebar", "I open the {string} settings tab"),
// settings-language.steps.js ("I choose {string} as the {string} language"),
// settings-workspace-folder.steps.js ("an empty folder", "I change the workspace folder to the empty folder",
// "the workspace folder shown is still the demo workspace"), interface-language.steps.js ("the open screen
// shows none of these English texts:", "the Product Owner's drawer shows none of these English texts:"),
// fronts/build/features/steps (run.steps.js, projects.steps.js, backlog.steps.js) and
// fronts/analyser/features/steps/architecture.steps.js (the seeded "billing-service" project).
// Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screens expose (the renderer's contract for these steps):
//   workspace-folder-error   Settings › General's workspace message, role="alert" (exists, #ws-error)
//   project-city-message     the City stage's message (exists: project-city.js stageMessage's default test id)

const { expect } = require('@playwright/test');
const { When, Then } = require('./fixtures');

const LOAD_TIMEOUT = 30000;
const englishTexts = (table) => table.raw().map((r) => String(r[0] || '').trim()).filter(Boolean);

// A window without WebGL, whatever the machine (a GPU would draw the city and hide the warning): the
// canvas gives no WebGL context from now on. The City checks WebGL once, the first time it is shown, so
// this comes before the City tab is opened (and after any reload).
When('this window cannot use WebGL', async ({ e2e }) => {
  await e2e.window.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) {
      if (/webgl/i.test(String(kind))) return null;
      return original.call(this, kind, ...rest);
    };
  });
});

// the City's stage says why it draws nothing (its wording is checked by the next step)
Then('the City tab says the city cannot be drawn in this window', async ({ e2e }) => {
  const message = e2e.window.getByTestId('project-city-message').filter({ visible: true }).first();
  await expect(message).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(message).toHaveText(/\S/);
  await expect(message, 'the warning names WebGL').toContainText('WebGL');
});

// Settings › General's message about the workspace folder is shown, and none of its words is English
Then('Settings shows a workspace folder message with none of these English texts:', async ({ e2e }, table) => {
  const message = e2e.window.getByTestId('workspace-folder-error').filter({ visible: true });
  await expect(message).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(message).toHaveAttribute('role', 'alert');
  await expect(message).toHaveText(/\S/);
  const texts = englishTexts(table);
  await expect.poll(async () => {
    const shown = await message.innerText();
    return texts.filter((t) => shown.includes(t));
  }, { message: 'English texts left in the workspace folder message', timeout: LOAD_TIMEOUT }).toEqual([]);
});
