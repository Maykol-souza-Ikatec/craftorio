// Steps of fronts/build/features/run-dependency-guard-166.feature (#166), written before the code.
// Reused: the Start panel, "I pick {string} for {string}" and the simulated run (run.steps.js), "I choose
// {string} on the gate card" (roadmap.steps.js), "the gate card of the step {string} waits for my approval"
// (features/steps/run-environment.steps.js). Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screens expose (the renderer's contract for these steps):
// - data-testid="run-gate" (existing): the gate card, its summary "step: dependency_gate" for this gate;
// - data-testid="dependency-gate" (NEW): inside the card, the "New dependency" gate's body;
// - data-testid="dependency-gate-package" (NEW): one per package, holding its name, version and the
//   developer's reason; its warnings as data-testid="dependency-gate-warning" (NEW), e.g. "name close to lodash".
//
// E2E HOOK THE DEVELOPER MUST ADD, read only when CRAFTORIO_SIMULATION_ONLY=1 (engine/simulation.js):
// - CRAFTORIO_E2E_DEPENDENCY_CHANGES=<JSON array>: the simulated developer's dependency changes and the
//   registry's and OSV's answers for each package (shape in the feature file's comment); no network.

const { expect } = require('@playwright/test');
const { Given, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
// a simulated run of feature reaches a gate in well under a minute (run.steps.js GATE_TIMEOUT)
const GATE_TIMEOUT = 120000;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const visibleGates = (page) => page.getByTestId('run-gate').or(page.getByTestId('run-chat-gate')).filter({ visible: true });
const dependencyGate = (page) => visibleGates(page).filter({ has: page.getByTestId('dependency-gate') }).first();
const packageLine = (page, name) => dependencyGate(page).getByTestId('dependency-gate-package')
  .filter({ hasText: new RegExp(`(^|\\W)${escapeRe(name)}(\\W|$)`) }).first();

// a package as the registry and OSV would answer for a well-known, clean one: old, much used, signed,
// no advisory, no install script, no recent maintainer change
const cleanRegistry = () => ({
  publishedDaysAgo: 2000,
  weeklyDownloads: 2000000,
  maintainerChangedDaysAgo: null,
  signatures: 'valid',
  advisories: [],
  installScript: null,
});

const openWithChanges = (e2e, changes) => e2e.open({ env: { CRAFTORIO_E2E_DEPENDENCY_CHANGES: JSON.stringify(changes) } });

Given("the app is open where a simulated run's developer adds the new dependency {string} {string} because {string}", async ({ e2e }, name, version, reason) => {
  await openWithChanges(e2e, [{ name, version, from: null, direct: true, reason, registry: cleanRegistry(), alternatives: [] }]);
});

Given("the app is open where a simulated run's developer bumps the dependency {string} from {string} to {string}", async ({ e2e }, name, from, version) => {
  await openWithChanges(e2e, [{ name, version, from, direct: true, reason: `bump ${name} to ${version}`, registry: cleanRegistry(), alternatives: [] }]);
});

Then('the "New dependency" gate waits for my approval', async ({ e2e }) => {
  const card = dependencyGate(e2e.window);
  await expect(card).toBeVisible({ timeout: GATE_TIMEOUT });
  await expect(card).toContainText('New dependency');
  await expect(card.getByTestId('run-gate-choice').first()).toBeEnabled();
});

Then('the "New dependency" gate names the package {string} with the reason {string}', async ({ e2e }, name, reason) => {
  const line = packageLine(e2e.window, name);
  await expect(line).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(line).toContainText(reason);
});

Then('the "New dependency" gate warns {string} for the package {string}', async ({ e2e }, warning, name) => {
  const line = packageLine(e2e.window, name);
  await expect(line).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(line.getByTestId('dependency-gate-warning').filter({ hasText: new RegExp(escapeRe(warning), 'i') })).toHaveCount(1);
});

// no "New dependency" gate in view, and no gate card of the step dependency_gate (the run reached a later gate
// without one: nothing answered it)
Then('the run did not stop at the "New dependency" gate', async ({ e2e }) => {
  const page = e2e.window;
  await expect(page.getByTestId('dependency-gate')).toHaveCount(0, { timeout: LOAD_TIMEOUT });
  await expect(visibleGates(page).filter({ hasText: /step:\s*dependency_gate\b/ })).toHaveCount(0);
});
