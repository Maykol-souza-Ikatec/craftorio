// Steps of features/140-project-wizard-analysis-terminal.feature (#140, acceptance tests written before the code):
// step 3's read-only terminal following the onboarding analysis log, under the phases list. The wizard's other
// phrases (opening it, importing, "Analyze with AI", the E2E hooks HOLD / FAIL, a failed job's row) are
// onboarding.steps.js's.
//
// What the screen exposes (the renderer's contract for these steps):
// - NEW data-testid="wizard-analysis-terminal": the terminal, role="log" (read-only: no text field in it), shown
//   open by default on step 3 while the analysis runs, under the phases list (wizard-cost's job rows, the last one
//   data-part="projectMap", "City and architecture"); one line per log entry: the git commands as run
//   ("git clone <url> <folder>", "git log …"), the files read, the facts tools, the Oracle's tools in the interface
//   language (never a raw "mcp__…" id), and each phase's end naming the phase (onboarding.job_<id>: "Clone",
//   "Facts", …) with its time (m:ss or "12s"/"1.2 s") and cost. A failed phase's line holds its error, and the
//   terminal stays open, scrolled to that line;
// - NEW the toggle: a <button> in the wizard named "Hide terminal" (pt-BR "Ocultar terminal") while the terminal is
//   open, aria-expanded="true"; a click hides the terminal and the same button reads "View terminal" (pt-BR "Ver
//   terminal"), aria-expanded="false"; a click opens it again;
// - GONE: the three loose lines of the analysis, wizard-phase-git / wizard-phase-files / wizard-phase-oracle and
//   their texts (onboarding.phase_git "Reading the git history", phase_git_done "Git history read",
//   phase_oracle_running "The Oracle is reading the project").

const { expect } = require('@playwright/test');
const { When, Then } = require('./fixtures');

const IMPORT_TIMEOUT = 45000;
// the simulated analysis reads the git history and runs its jobs
const ANALYSIS_TIMEOUT = 90000;

const LOOSE_LINE_IDS = ['wizard-phase-git', 'wizard-phase-files', 'wizard-phase-oracle'];
const LOOSE_LINE_TEXTS = ['Reading the git history', 'Git history read', 'The Oracle is reading the project'];
// a phase's time: AgentChat.elapsed's m:ss, or seconds / milliseconds
const TIME = '(?:\\d+:\\d{2}|\\d+(?:[.,]\\d+)?\\s?(?:ms|s|sec)\\b)';

const wizard = (page) => page.getByTestId('project-wizard');
const terminal = (page) => wizard(page).getByTestId('wizard-analysis-terminal');
const toggle = (page, name) => wizard(page).getByRole('button', { name, exact: true });
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

Then("the wizard's analysis terminal is open under the analysis phases", async ({ e2e }) => {
  const page = e2e.window;
  const term = terminal(page);
  await expect(term).toBeVisible({ timeout: IMPORT_TIMEOUT });
  await expect(term).toHaveRole('log');
  await expect(term.getByRole('textbox'), 'the terminal is read-only').toHaveCount(0);
  const hide = toggle(page, 'Hide terminal');
  await expect(hide).toBeVisible();
  await expect(hide).toBeEnabled();
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle(page, 'View terminal')).toHaveCount(0);
  // under the phases list: below its last phase, "City and architecture"
  const lastPhase = wizard(page).getByTestId('wizard-cost').locator('[data-part="projectMap"]');
  await expect(lastPhase).toBeVisible();
  const phase = await lastPhase.boundingBox();
  const box = await term.boundingBox();
  expect(box.y, 'the terminal is under the phases list').toBeGreaterThanOrEqual(phase.y + phase.height - 1);
});

Then("the wizard's analysis terminal shows a {string} command line", async ({ e2e }, command) => {
  await expect(terminal(e2e.window)).toContainText(new RegExp(`(^|\\s|\\$ )${escapeRe(command)}\\s`), { timeout: ANALYSIS_TIMEOUT });
});

Then("the wizard's analysis terminal shows the end of the {string} phase with its time", async ({ e2e }, phase) => {
  const term = terminal(e2e.window);
  // one line naming the phase (as the phases list does, case kept: "Clone", not git's "clone") with its time
  const line = new RegExp(`^.*\\b${escapeRe(phase)}\\b.*${TIME}.*$`, 'm');
  await expect.poll(() => term.innerText(), { message: `the "${phase}" phase's end line with its time`, timeout: ANALYSIS_TIMEOUT }).toMatch(line);
});

Then("the wizard's analysis terminal shows no raw tool id", async ({ e2e }) => {
  const term = terminal(e2e.window);
  await expect(term).toBeVisible();
  await expect(term).not.toContainText(/mcp__/);
});

Then('the wizard no longer shows the loose lines of the analysis', async ({ e2e }) => {
  const w = wizard(e2e.window);
  for (const id of LOOSE_LINE_IDS) await expect(w.getByTestId(id), `no ${id}`).toHaveCount(0);
  for (const text of LOOSE_LINE_TEXTS) await expect(w.getByText(text, { exact: true }), `no "${text}" line`).toHaveCount(0);
});

When("I hide the wizard's analysis terminal", async ({ e2e }) => {
  const hide = toggle(e2e.window, 'Hide terminal');
  await expect(hide).toBeVisible({ timeout: IMPORT_TIMEOUT });
  await hide.click();
});

Then("the wizard's analysis terminal is collapsed, with a {string} button", async ({ e2e }, name) => {
  const page = e2e.window;
  await expect(terminal(page)).toBeHidden();
  const view = toggle(page, name);
  await expect(view).toBeVisible();
  await expect(view).toBeEnabled();
  await expect(view).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle(page, 'Hide terminal')).toHaveCount(0);
});

When("I view the wizard's analysis terminal again", async ({ e2e }) => {
  const view = toggle(e2e.window, 'View terminal');
  await expect(view).toBeVisible({ timeout: IMPORT_TIMEOUT });
  await view.click();
});

Then("the wizard's analysis terminal stays open on the line {string}", async ({ e2e }, text) => {
  const page = e2e.window;
  const term = terminal(page);
  const line = term.getByText(new RegExp(escapeRe(text))).last();
  await expect(line).toBeVisible({ timeout: ANALYSIS_TIMEOUT });
  await expect(term).toBeVisible();
  await expect(toggle(page, 'Hide terminal'), 'the terminal stays open').toHaveAttribute('aria-expanded', 'true');
  // scrolled to the failing line: it is in view, not clipped by the terminal's scroll
  await expect(line).toBeInViewport();
});
