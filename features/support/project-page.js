// A project's page (fronts/build/views/projects), for the steps of every front that read what its Settings
// tab holds (the Workflows block, the default workflow, the triggers card, the Ways of working button). The
// page opens on Summary since the project screen's tabs; data-testid="project-page" is the page (the hidden
// copies of earlier screens filtered out) and data-testid="project-tab-settings" its Settings tab. Opening the
// tab is idempotent (it stays selected), so a check that reads the Settings tab may call it first.
const { expect } = require('@playwright/test');

/** The visible project page. */
const projectPage = (page) => page.getByTestId('project-page').filter({ visible: true }).first();

/** Waits for the project page and selects its Settings tab. → the project page locator */
async function openProjectSettings(page, timeout = 30000) {
  const shown = projectPage(page);
  await expect(shown).toBeVisible({ timeout });
  await shown.getByTestId('project-tab-settings').click();
  return shown;
}

module.exports = { openProjectSettings, projectPage };
