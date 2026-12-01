// Steps of fronts/analyser/features/project-lizard.feature (#202): when a project's facts are generated and code
// files would stay without a complexity measurement on a machine without lizard, the Quality tab asks to install
// it ("N code files stay without complexity measurement (Python…). Install lizard now?") with Install / Not now /
// Don't ask again. Acceptance tests, written before the code.
// Reused: app.steps.js ("I open {string} in the sidebar", "I reload the app"), projects.steps.js /
// project-health.steps.js (the project, its tabs), architecture.steps.js (the seeded git project "with a JavaScript
// and a Python file", the measure note "Health tab lists … / says how to measure it with …"), run.steps.js
// ("the terminal shows {string}", the dock's region "Terminals").
//
// What the engine needs (simulation only, CRAFTORIO_SIMULATION_ONLY=1; outside simulation the hooks do nothing):
// - CRAFTORIO_E2E_CLI_MISSING=lizard (existing hook, new id): the facts' lizard lookup
//   (packages/engine/domains/project/architecture-facts.js measureLizard → resolveCommand('lizard')) finds no
//   lizard, through domains/machine/simulated-clis.js simulatedState('lizard'), even on a machine that has it;
// - the lizard install command ("pip install lizard", LIZARD_INSTALL) is one the command terminal accepts
//   (packages/engine/service/areas/terminals.js commandSpec's allow list); in simulation the virtual terminal
//   shows "$ pip install lizard" and runs nothing (#783);
// - "Don't ask again" is kept per machine (it survives a reload of the app), with a setting that undoes it.
//
// What the Quality tab exposes (fronts/analyser/views/project/project-health.js), data-testid and roles only:
//   architecture-lizard-prompt        NEW: the prompt, inside the shown project tab (#project-panel-health), its text
//                          "<n> code file(s) stay(s) without complexity measurement (<languages>…). Install lizard now?"
//   architecture-lizard-install  NEW: its button "Install": opens the command terminal with the engine machine's
//                          lizard install command (pip install --user lizard / pipx install lizard, Python first),
//                          then the facts are measured again
//   architecture-lizard-later    NEW: its button "Not now": hides the prompt (asked again the next time)
//   architecture-lizard-never    NEW: its button "Don't ask again": hides it on this machine for good
//   architecture-measure-note / architecture-unmeasured-language (existing, #385): the "not measured" sentence
//                          with "pip install lizard", kept whatever the answer

const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const visible = (locator) => locator.filter({ visible: true });
const healthTab = (page) => visible(page.getByTestId('project-page')).first().locator('#project-panel-health');
const prompt = (page) => visible(healthTab(page).getByTestId('architecture-lizard-prompt'));
const ANSWERS = { Install: 'architecture-lizard-install', 'Not now': 'architecture-lizard-later', "Don't ask again": 'architecture-lizard-never' };
const answerId = (label) => {
  const id = ANSWERS[label];
  if (!id) throw new Error(`unknown lizard prompt answer "${label}" (one of ${Object.keys(ANSWERS).join(', ')})`);
  return id;
};

Given('the app is open on a machine without lizard', async ({ e2e }) => {
  await e2e.open({ env: { CRAFTORIO_E2E_CLI_MISSING: 'lizard' } });
});

Then('the Quality tab asks to install lizard for {int} code file(s) in {string}', async ({ e2e }, count, languages) => {
  const box = prompt(e2e.window).first();
  await expect(box).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(box).toContainText(new RegExp(`\\b${count}\\s+code files?\\b`, 'i'));
  await expect(box).toContainText(/without complexity measurement/i);
  await expect(box).toContainText(languages);
  await expect(box).toContainText(/install lizard now\?/i);
});

Then('the lizard prompt offers {string}, {string} and {string}', async ({ e2e }, a, b, c) => {
  const box = prompt(e2e.window).first();
  for (const label of [a, b, c]) {
    const button = box.getByTestId(answerId(label));
    await expect(button).toBeVisible();
    await expect(button).toHaveRole('button');
    await expect(button).toHaveAccessibleName(label);
    await expect(button).toBeEnabled();
  }
});

When('I answer {string} to the lizard prompt', async ({ e2e }, label) => {
  const button = prompt(e2e.window).first().getByTestId(answerId(label));
  await expect(button).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await button.click();
});

// the facts are loaded (the measure note, maybe folded under "Git numbers"), and no prompt with them
Then('the Quality tab does not ask to install lizard', async ({ e2e }) => {
  await expect(healthTab(e2e.window).getByTestId('architecture-measure-note').first()).toBeAttached({ timeout: LOAD_TIMEOUT });
  await expect(prompt(e2e.window)).toHaveCount(0, { timeout: LOAD_TIMEOUT });
});
