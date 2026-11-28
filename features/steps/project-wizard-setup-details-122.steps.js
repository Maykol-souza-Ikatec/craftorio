// Steps of features/122-project-wizard-setup-details.feature (acceptance tests, written before the code). The
// wizard's other phrases are onboarding.steps.js's (the wizard, the repository list and its filter box, the review)
// and 79-84-import-push-and-kind.steps.js's (a local repository typed by its folder's path).
//
// What the screens expose:
// - step 2: wizard-repo (the URL field), wizard-repo-list with one wizard-repo-option data-repo="owner/name" each
//   (a click fills the URL and the name); wizard-provider, the provider tiles (buttons named by the provider,
//   "GitHub" / "GitLab", the lit one aria-pressed="true" and class "active");
// - the review: wizard-review, its Project type tiles wizard-kind-tile ("Detect from the files" is the one titled so,
//   data-value=""), and once a kind is detected wizard-kind-detected ("Detected: <kind>").
//
// DATA-TESTID THE DEVELOPER MUST ADD (#122, R2): data-testid="wizard-kind-detect-result" in the review's Project type
// field, shown once "Detect from the files" has run, reading what it found ("Detected: Frontend") or that it found
// nothing (e.g. "No kind detected in the files: choose one"). The existing wizard-kind-detected also satisfies the
// step when it reads "Detected: <kind>".

const { expect } = require('@playwright/test');
const { When, Then } = require('./fixtures');

const LOAD_TIMEOUT = 30000;
const DETECT_TIMEOUT = 60000;

const wizard = (page) => page.getByTestId('project-wizard');
const review = (page) => wizard(page).getByTestId('wizard-review');
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- G1: the first click right after filtering ---------------------------------------------------------------------

// one single click, with no wait or second try: the caret is still in the filter box, as right after typing
When("I click the repository {string} once in the wizard's list", async ({ e2e }, repo) => {
  const option = wizard(e2e.window).getByTestId('wizard-repo-list').getByTestId('wizard-repo-option').and(e2e.window.locator(`[data-repo="${repo}"]`));
  await expect(option).toBeVisible({ timeout: LOAD_TIMEOUT });
  await option.click();
});

// the URL field holds the repository's URL (https://<host>/owner/name, with or without .git)
Then("the wizard's repository field holds the repository {string}", async ({ e2e }, repo) => {
  const field = wizard(e2e.window).getByTestId('wizard-repo');
  await expect(field).toHaveValue(new RegExp(`/${escapeRe(repo)}(\\.git)?/?$`), { timeout: LOAD_TIMEOUT });
});

// ---- U2: a local path is not a GitHub repository -------------------------------------------------------------------

// no provider tile of that name is lit (no tile at all, or a "Local" one lit, are both fine)
Then("the wizard does not show {string} as the repository's provider", async ({ e2e }, provider) => {
  await expect(wizard(e2e.window).getByTestId('wizard-repo')).not.toHaveValue('');
  const tiles = wizard(e2e.window).getByTestId('wizard-provider').getByRole('button', { name: new RegExp(escapeRe(provider), 'i') });
  const count = await tiles.count();
  for (let i = 0; i < count; i += 1) {
    await expect(tiles.nth(i), `the "${provider}" tile is not lit`).not.toHaveAttribute('aria-pressed', 'true');
    await expect(tiles.nth(i), `the "${provider}" tile is not lit`).not.toHaveClass(/\bactive\b/);
  }
});

// ---- R2: "Detect from the files" shows its result ------------------------------------------------------------------

When('I ask the review to detect the Project type from the files', async ({ e2e }) => {
  const tile = review(e2e.window).getByTestId('wizard-kind-tile').and(e2e.window.getByRole('button', { name: /Detect from the files/i }));
  await expect(tile).toBeVisible({ timeout: LOAD_TIMEOUT });
  await tile.click();
});

Then('the review says which Project type it found in the files, or that it found none', async ({ e2e }) => {
  const result = review(e2e.window).getByTestId('wizard-kind-detect-result').or(review(e2e.window).getByTestId('wizard-kind-detected'));
  await expect(result.first()).toBeVisible({ timeout: DETECT_TIMEOUT });
  await expect(result.first()).toHaveText(/Detected:\s*\S|nothing|not detected|no kind|none|could not/i);
});
