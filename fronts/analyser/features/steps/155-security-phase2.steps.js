// Steps of fronts/analyser/features/155-security-phase2.feature (#155, phase 2 of the Security tab): Semgrep,
// Electronegativity, Trivy, zizmor and actionlint are suggested when they apply, run (simulated) and their outputs
// become findings; a code finding opens its file in the Code tab; Trivy's and OSV-Scanner's report of one
// vulnerability is one finding.
// Reused: architecture.steps.js (the seeded "billing-service": src/billing.js and tools/export.py),
// security.steps.js ("the project {string} has a package-lock.json", "the Security tab lists the tool {string} as
// {string}", "I run all the security tools", "the finding {string} was found by {string}"), security-update-169
// .steps.js ("the Security tab shows the tool {string} as up to date"), projects.steps.js ("I open the {string}
// project tab", "the project tab {string} is selected") and app.steps.js (the sidebar). Locators are data-testid
// and roles only (skills/ui-conventions).
//
// What the engine needs (simulation only, CRAFTORIO_SIMULATION_ONLY=1):
// - security-tools.js: semgrep, electronegativity, trivy and zizmor are no longer phase-later "soon" tools, and a
//   new tool "actionlint" (suggested by .github/workflows, like zizmor) joins them; in the simulation all five are
//   installed (no CRAFTORIO_E2E_CLI_MISSING) so their state before a run is "never" ("Never run");
// - security-demo.js: recorded outputs, in each tool's own format, read by the parsers:
//   * Semgrep: one finding on src/billing.js, line 12 (a code finding: kind "code", file, line, tools ["semgrep"]);
//   * Trivy: minimist 1.2.5, CVE-2021-44906 (the vulnerability npm audit and OSV-Scanner already report as
//     GHSA-xvch-5gv4-984h, alias CVE-2021-44906): merged into the same finding, tools listing both;
//   * Electronegativity, zizmor, actionlint: any recorded output (not asserted here).
//   NOTE: once Semgrep applies to code, "Run all" on the seeded project also runs it, so the counts of the #154 /
//   #170 scenarios of security.feature ("shows 6 findings", "3 packages", the tab's count 6) and its
//   'lists the tool "semgrep" as "soon"' change with phase 2: they are the developer's to update.
//
// What the tab exposes (fronts/analyser/views/project/project-security-view.js):
// - existing: "security-section", a tool as "security-tool-<id>" (card / row) or "security-chip-<id>" (closed
//   line), its data-state, its Run button "security-run-<id>", "security-findings", a finding as
//   "security-finding" (its text has its place "<file>:<line>" for a code finding), "security-finding-tools";
// - new (#155): data-testid="security-finding-open" on a code finding: a button (or link) whose text is the
//   finding's place "<file>:<line>"; clicking it opens the file in the project's Code tab;
// - new (#155): data-testid="project-code-file" in the Code tab: the file the Code tab was asked to show, with its
//   line ("src/billing.js:12"), e.g. a banner over the City / the file's view.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const RUN_TIMEOUT = 60000;
const visible = (locator) => locator.filter({ visible: true });
const projectPage = (page) => visible(page.getByTestId('project-page')).first();
const section = (page) => visible(projectPage(page).getByTestId('security-section')).first();
const toolOf = (page, id) => visible(section(page).locator(`[data-testid="security-tool-${id}"], [data-testid="security-chip-${id}"]`)).first();
const findings = (page) => section(page).getByTestId('security-finding');
const finding = (page, target) => findings(page).filter({ hasText: target });

// the seeded project's folder (architecture.steps.js seedGitProject: <scratch>/repos/<name>)
const folderOf = (e2e, name) => path.join(e2e.scratch, 'repos', name);

function readPackage(file, name) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { name, private: true }; }
}

// a workflow under .github/workflows suggests zizmor and actionlint
Given('the project {string} has a GitHub Actions workflow', async ({ e2e }, name) => {
  const dir = path.join(folderOf(e2e, name), '.github', 'workflows');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ci.yml'), [
    'name: CI',
    'on: [push, pull_request]',
    'jobs:',
    '  test:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - run: npm test',
    '',
  ].join('\n'));
});

// an electron dependency in package.json suggests Electronegativity (kept with what package.json already has)
Given('the project {string} depends on electron', async ({ e2e }, name) => {
  const file = path.join(folderOf(e2e, name), 'package.json');
  const pkg = readPackage(file, name);
  pkg.devDependencies = { ...(pkg.devDependencies || {}), electron: '^31.0.0' };
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2));
});

// a Dockerfile at the root suggests Trivy
Given('the project {string} has a Dockerfile', async ({ e2e }, name) => {
  fs.writeFileSync(path.join(folderOf(e2e, name), 'Dockerfile'), 'FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nRUN npm ci\nCMD ["node", "src/billing.js"]\n');
});

When('I run the security tool {string}', async ({ e2e }, id) => {
  await expect(section(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const button = visible(section(e2e.window).getByTestId(`security-run-${id}`)).first();
  await expect(button).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await button.click();
  // the findings card comes with the run; the tool is done once its state left running / queued
  await expect(section(e2e.window).getByTestId('security-findings')).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(toolOf(e2e.window, id)).not.toHaveAttribute('data-state', /^(running|queued)$/, { timeout: RUN_TIMEOUT });
});

Then('the finding {string} offers to open {string}', async ({ e2e }, target, place) => {
  const open = finding(e2e.window, target).first().getByTestId('security-finding-open');
  await expect(open).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(open).toContainText(place);
  await expect(open).toBeEnabled();
});

When('I open the file of the finding {string}', async ({ e2e }, target) => {
  const open = finding(e2e.window, target).first().getByTestId('security-finding-open');
  await expect(open).toBeVisible({ timeout: RUN_TIMEOUT });
  await open.click();
});

Then('the Code tab shows the file {string} at line {int}', async ({ e2e }, file, line) => {
  const shown = visible(projectPage(e2e.window).getByTestId('project-code-file')).first();
  await expect(shown).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(shown).toContainText(`${file}:${line}`);
});

// one finding for the vulnerability, its tools naming each of them (whatever their order)
Then('the Security tab shows 1 finding {string}, found by {string} and {string}', async ({ e2e }, target, a, b) => {
  const rows = finding(e2e.window, target);
  await expect(rows).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const tools = rows.getByTestId('security-finding-tools');
  for (const name of [a, b]) await expect(tools, name).toContainText(name);
});
