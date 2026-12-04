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
//   NOTE: once Semgrep applies to code, "Run all" on the seeded project also runs it (1 medium finding on
//   src/billing.js:12), so the counts of the #154 / #169 / #170 scenarios of security.feature include it; that file
//   is an acceptance file kept by the test writer, never by the developer.
//
// What the tab exposes (fronts/analyser/views/project/project-security-view.js):
// - existing: "security-section", a tool as "security-tool-<id>" (card / row) or "security-chip-<id>" (closed
//   line), its data-state, its Run button "security-run-<id>", "security-findings", a finding as
//   "security-finding" (its text has its place "<file>:<line>" for a code finding), "security-finding-tools";
// - new (#155): data-testid="security-finding-open" on a code finding: a button (or link) whose text is the
//   finding's place "<file>:<line>"; clicking it opens the file view (#256; #155 opened the Code tab);
// - new (#256): data-testid="security-finding-map" ("Show on the map") on a code finding: the Code tab at the file;
//   "security-file-view" (the file's path, its lines "security-file-line" with data-line, data-marked="true" on a
//   finding's lines, data-focused="true" on the clicked one's; "security-file-finding" entries with title, rule,
//   severity and tool, data-focused="true" on the clicked one; "security-file-missing" when the file is not there;
//   nothing editable);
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
// #256: the tab's read-only file view a finding's file:line opens
const fileView = (page) => visible(projectPage(page).getByTestId('security-file-view')).first();
const ROOT = path.join(__dirname, '..', '..', '..', '..');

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

// #256: the finding's file:line opens the tab's read-only file view (no longer the Code tab)
When('I open the file of the finding {string}', async ({ e2e }, target) => {
  const open = finding(e2e.window, target).first().getByTestId('security-finding-open');
  await expect(open).toBeVisible({ timeout: RUN_TIMEOUT });
  await open.click();
});

// #256: "Show on the map" (secondary) does what file:line did before: the Code tab's City at the file, its banner
When('I show the finding {string} on the map', async ({ e2e }, target) => {
  const map = finding(e2e.window, target).first().getByTestId('security-finding-map');
  await expect(map).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(map).toContainText('Show on the map');
  await map.click();
});

// #256: the file view names the file; the finding's lines (a single-line finding: that line only) are marked, the
// clicked finding's are focused and the view scrolled them into sight
Then('the file view shows {string} with only line {int} marked, focused and in view', async ({ e2e }, file, line) => {
  const view = fileView(e2e.window);
  await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(view).toContainText(file);
  const shown = view.locator(`[data-testid="security-file-line"][data-line="${line}"]`);
  await expect(shown).toHaveAttribute('data-marked', 'true');
  await expect(shown).toHaveAttribute('data-focused', 'true');
  await expect(shown).toBeInViewport();
  await expect(view.locator('[data-testid="security-file-line"][data-marked="true"]')).toHaveCount(1);
});

// #256: beside the code, the focused finding's title, tool, rule and severity (the severity's case aside)
Then('the file view names the finding {string} found by {string}, its rule {string} and its severity {string}', async ({ e2e }, title, tool, rule, severity) => {
  const entry = fileView(e2e.window).locator('[data-testid="security-file-finding"][data-focused="true"]');
  await expect(entry).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(entry).toContainText(title);
  await expect(entry).toContainText(tool);
  await expect(entry).toContainText(rule);
  await expect(entry).toContainText(new RegExp(severity, 'i'));
});

Then('the file view is read-only', async ({ e2e }) => {
  const view = fileView(e2e.window);
  await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(view.locator('textarea, input, [contenteditable="true"], [contenteditable=""]')).toHaveCount(0);
});

// #256: a file that is not in the project says so, never an empty view
Then('the file view says the file {string} is missing', async ({ e2e }, file) => {
  const view = fileView(e2e.window);
  await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
  const missing = view.getByTestId('security-file-missing');
  await expect(missing).toBeVisible();
  await expect(missing).toContainText(file);
  await expect(view.getByTestId('security-file-line')).toHaveCount(0);
});

// #256: a project on GitHub (its repository URL saved) gets the platform alerts, among them a code scanning alert
Given('the project {string} is on GitHub as {string}', async ({ e2e }, name, repo) => {
  const projects = require(path.join(ROOT, 'packages', 'engine', 'domains', 'project', 'projects'));
  const dir = path.join(e2e.scratch, 'workspace', 'projects');
  const project = projects.listProjects(dir).find((p) => p.name === name);
  if (!project) throw new Error(`no project "${name}" in the scratch workspace`);
  projects.updateProject(dir, project.id, { repo });
  await e2e.window.reload();
  await e2e.window.waitForLoadState('domcontentloaded');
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
