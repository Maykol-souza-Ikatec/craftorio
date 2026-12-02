// Steps of the #170 scenarios of fronts/analyser/features/security.feature: the Security tab suggests packages of
// findings above the findings list (the non-major upgrades of one package manager together, each major upgrade
// alone, code findings by folder/rule, each secret alone, malicious packages alone and first), each with its count
// and its tools, and "Create issue and prioritize the package" files one issue and plans one item on the Security
// workflow. The seeded git project is architecture.steps.js's, its package-lock.json, "I run all the security
// tools", the roadmap steps and the finding rows security.steps.js's, opening the project and its tabs
// projects.steps.js's. Locators are data-testid and roles only (skills/ui-conventions).
//
// The findings are the demo's (packages/engine/domains/security/security-demo.js, read in simulation): minimist
// 1.2.5, axios 0.21.1, lodash 4.17.20 (two advisories), cookie 0.4.0 (major upgrade to 0.7.0) and a gitleaks secret
// in config/payments.js:14. A finding is named in a package as in the list ("<package> <version>", or the place of
// a secret / code finding).
//
// What the tab exposes (fronts/analyser/views/project/project-security-view.js):
// - existing: "security-section", "security-findings", a finding row "security-finding" with its issue
//   "security-finding-issue" and its stage "security-finding-stage";
// - new (#170): the suggested packages in data-testid="security-packages", placed above the first finding row;
//   one data-testid="security-package" each, with its count "security-package-count" (e.g. "3 npm packages · 4
//   findings"), its tools "security-package-tools" (tool names joined by " · ", as "security-finding-tools"), its
//   findings "security-package-finding" (one per finding, each with a checkbox, checked while it is in the package,
//   and the finding's issue / roadmap stage once filed) and its button "security-package-create" ("Create issue and
//   prioritize the package"); a checkbox "security-finding-select" on each finding row of the list, and the button
//   "security-package-make" that makes a package of the findings selected there. "Fix all without a major upgrade"
//   (data-testid="security-fix-all-no-major", #159) is gone.

const { expect } = require('@playwright/test');
const { When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const RUN_TIMEOUT = 60000;
const visible = (locator) => locator.filter({ visible: true });
const projectPage = (page) => visible(page.getByTestId('project-page')).first();
const section = (page) => visible(projectPage(page).getByTestId('security-section')).first();
const findings = (page) => section(page).getByTestId('security-finding');
const finding = (page, target) => findings(page).filter({ hasText: target });
const packages = (page) => section(page).getByTestId('security-package');
// a `has:` locator is relative to the package element: it must not start from the page
const innerFinding = (page, target) => page.getByTestId('security-package-finding').filter({ hasText: target });
const packageOf = (page, target) => packages(page).filter({ has: innerFinding(page, target) });
// the package of a finding that also holds the other findings named
const packageHolding = (page, target, others) =>
  others.reduce((loc, other) => loc.filter({ has: innerFinding(page, other) }), packageOf(page, target));

Then('the Security tab suggests {int} packages above the findings', async ({ e2e }, count) => {
  const page = e2e.window;
  // soft checks (#220): in the security journey a failed check leaves the next original's checks in the report
  await expect.soft(packages(page)).toHaveCount(count, { timeout: RUN_TIMEOUT });
  // above the findings: the packages come before the first finding row of the list
  const box = await section(page).getByTestId('security-packages').boundingBox();
  const first = await findings(page).first().boundingBox();
  expect.soft(box, 'the suggested packages are shown').toBeTruthy();
  expect.soft(first, 'a finding row is shown').toBeTruthy();
  if (box && first) expect.soft(box.y, 'the packages are above the findings').toBeLessThan(first.y);
});

Then('the package of the finding {string} says {string}', async ({ e2e }, target, text) => {
  const pkg = packageOf(e2e.window, target);
  await expect.soft(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  await expect.soft(pkg.getByTestId('security-package-count')).toHaveText(text);
});

Then('the package of the finding {string} holds the findings {string} and {string}', async ({ e2e }, target, a, b) => {
  await expect.soft(packageHolding(e2e.window, target, [a, b]).first()).toBeVisible({ timeout: RUN_TIMEOUT });
});

Then('the package of the finding {string} was found by {string}', async ({ e2e }, target, tools) => {
  const pkg = packageOf(e2e.window, target);
  await expect.soft(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  await expect.soft(pkg.getByTestId('security-package-tools')).toHaveText(tools);
});

Then('the package of the finding {string} holds {int} finding(s) found by {string}', async ({ e2e }, target, count, tools) => {
  const pkg = packageOf(e2e.window, target);
  await expect.soft(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  await expect.soft(pkg.getByTestId('security-package-finding')).toHaveCount(count);
  await expect.soft(pkg.getByTestId('security-package-tools')).toHaveText(tools);
});

Then('the Security tab does not offer {string}', async ({ e2e }, label) => {
  const page = e2e.window;
  await expect.soft(section(page).getByTestId('security-findings')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.soft(section(page).getByRole('button', { name: label })).toHaveCount(0);
  await expect.soft(section(page).getByTestId('security-fix-all-no-major')).toHaveCount(0);
});

When('I create the issue and prioritize the package of the finding {string}', async ({ e2e }, target) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const button = pkg.getByTestId('security-package-create');
  await expect(button).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await button.click();
});

// every finding row of each name (lodash 4.17.20 has two) shows one and the same issue, on a roadmap stage
async function expectSameIssueOnStage(page, targets) {
  const shown = [];
  for (const target of targets) {
    const rows = finding(page, target);
    await expect(rows.first(), target).toBeVisible({ timeout: RUN_TIMEOUT });
    const n = await rows.count();
    for (let i = 0; i < n; i += 1) {
      const row = rows.nth(i);
      await expect(row.getByTestId('security-finding-issue'), `the issue of ${target}`).toBeVisible({ timeout: RUN_TIMEOUT });
      await expect(row.getByTestId('security-finding-stage'), `the stage of ${target}`).toHaveText(/roadmap stage/i);
      shown.push((await row.getByTestId('security-finding-issue').textContent()).trim());
    }
  }
  expect.soft(new Set(shown).size, `the issues shown: ${shown.join(', ')}`).toBe(1);
}

Then('the findings {string}, {string} and {string} show the same issue on a roadmap stage', async ({ e2e }, a, b, c) => {
  await expectSameIssueOnStage(e2e.window, [a, b, c]);
});

Then('the findings {string} and {string} show the same issue on a roadmap stage', async ({ e2e }, a, b) => {
  await expectSameIssueOnStage(e2e.window, [a, b]);
});

Then('the finding {string} has no issue', async ({ e2e }, target) => {
  const rows = finding(e2e.window, target);
  await expect.soft(rows.first()).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect.soft(rows.getByTestId('security-finding-issue')).toHaveCount(0);
});

When('I unselect the finding {string} from the package of the finding {string}', async ({ e2e }, other, target) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const box = pkg.getByTestId('security-package-finding').filter({ hasText: other }).first().getByRole('checkbox');
  await expect(box).toBeChecked({ timeout: LOAD_TIMEOUT });
  await box.uncheck();
  await expect(box).not.toBeChecked();
});

When('I make a package of the findings {string} and {string} selected in the list', async ({ e2e }, a, b) => {
  const page = e2e.window;
  for (const target of [a, b]) {
    const select = finding(page, target).first().getByTestId('security-finding-select');
    await expect(select, target).toBeVisible({ timeout: LOAD_TIMEOUT });
    await select.check();
  }
  const make = section(page).getByTestId('security-package-make');
  await expect(make).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await make.click();
});
