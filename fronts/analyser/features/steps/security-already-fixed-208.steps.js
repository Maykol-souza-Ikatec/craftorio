// Steps of the #208 scenarios of fronts/analyser/features/security.feature: a fix package whose findings are all
// gone at the latest scan (fixed on main by another change) is shown as fixed in the Security tab, with nothing left
// to do, and its planned roadmap item is shown as already fixed (done or skipped) instead of being started.
// The seeded git project is architecture.steps.js's, its package-lock.json, "I run all the security tools" and the
// roadmap's finding rows security.steps.js's, the packages security-packages-170.steps.js's, "I reload the app"
// app.steps.js's, "I open the Roadmap" backlog.steps.js's and "I switch the roadmap to {string}" roadmap.steps.js's.
// Locators are data-testid and roles only (skills/ui-conventions).
//
// The simulated tools always report the demo's findings (packages/engine/domains/security/security-demo.js), so
// "a later scan no longer reports" is written into the project's findings store
// (<workspace>/security/<project id>/findings.json, security-findings.js) as applyRun leaves a finding no tool
// reports any more: no reports left, `fixedAt` set, the store's and the tools' last run after it. Then the app is
// reloaded so the tab reads the store again.
//
// What the screen exposes:
// - existing: a package "security-package" with its findings "security-package-finding" and its button
//   "security-package-create"; a roadmap row "roadmap-item" (data-status = the item's status) with its findings
//   "roadmap-item-finding";
// - new (#208): the package's state data-testid="security-package-state", text "Fixed" when every finding of the
//   package is fixed (no "security-package-create" then); the roadmap row of such an item has data-status "done" or
//   "skipped" and says "already fixed" in its row.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const RUN_TIMEOUT = 60000;
const visible = (locator) => locator.filter({ visible: true });
const projectPage = (page) => visible(page.getByTestId('project-page')).first();
const section = (page) => visible(projectPage(page).getByTestId('security-section')).first();
const innerFinding = (page, target) => page.getByTestId('security-package-finding').filter({ hasText: target });
const packageOf = (page, target) => section(page).getByTestId('security-package').filter({ has: innerFinding(page, target) });
const roadmapItemOf = (page, target) =>
  page.getByTestId('roadmap-item').filter({ has: page.getByTestId('roadmap-item-finding').filter({ hasText: target }) });

// a finding as the tab names it: "<package> <version>", or the place of a secret / code finding
const labelOf = (f) => (f.kind === 'dependency' ? `${f.package} ${f.version}` : `${f.file}${f.line ? `:${f.line}` : ''}`);

// the findings store that holds the finding named `target`
function storeOf(e2e, target) {
  const root = path.join(e2e.scratch, 'workspace', 'security');
  const files = fs.existsSync(root) ? fs.readdirSync(root).map((d) => path.join(root, d, 'findings.json')).filter((f) => fs.existsSync(f)) : [];
  for (const file of files) {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    const hit = Object.values(state.findings || {}).find((f) => labelOf(f).startsWith(target));
    if (hit) return { file, state, hit };
  }
  throw new Error(`no findings store holds the finding "${target}" (under ${root})`);
}

// every finding filed with the target's issue (its package) is no longer reported by any tool
Given('a later scan of main no longer reports any finding of the package of the finding {string}', async ({ e2e }, target) => {
  const { file, state, hit } = storeOf(e2e, target);
  expect(hit.filed?.issue, `the finding "${target}" was filed (its package prioritized) before the later scan`).toBeTruthy();
  const at = new Date().toISOString();
  const same = (f) => f.filed && f.filed.issue === hit.filed.issue && (f.filed.where || null) === (hit.filed.where || null);
  let gone = 0;
  for (const [id, f] of Object.entries(state.findings)) {
    if (!same(f)) continue;
    state.findings[id] = { ...f, reports: {}, fixedAt: at };
    gone += 1;
  }
  expect(gone, `findings of the package of "${target}"`).toBeGreaterThan(0);
  state.lastRun = `later-scan-208-${Date.now()}`;
  for (const id of Object.keys(state.tools || {})) state.tools[id] = { ...state.tools[id], lastRun: at, status: 'ok', error: null };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(tmp, file);
});

Then('the package of the finding {string} is shown as fixed, with nothing left to do', async ({ e2e }, target) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  await expect(pkg.getByTestId('security-package-state')).toHaveText(/^\s*fixed\s*$/i, { timeout: LOAD_TIMEOUT });
  await expect(pkg.getByTestId('security-package-create')).toHaveCount(0);
});

Then('the roadmap item of the finding {string} is shown as already fixed, not started', async ({ e2e }, target) => {
  const item = roadmapItemOf(e2e.window, target);
  await expect(item).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(item).toHaveAttribute('data-status', /^(done|skipped)$/, { timeout: LOAD_TIMEOUT });
  await expect(item).toContainText(/already fixed/i);
});
