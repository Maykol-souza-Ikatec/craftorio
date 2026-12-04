// Steps of the #255 checks of fronts/analyser/features/security/155-security-phase2.feature: a package of code
// findings with hundreds of findings (one had 1925) no longer lists them all as checkboxes. The seeded git project
// is architecture.steps.js's, "I run the security tool" security.steps.js's, the packages ("says", "I unselect the
// finding ... from the package") security-packages-170.steps.js's, "I reload the app" app.steps.js's, opening the
// project and its tabs projects.steps.js's. Locators are data-testid and roles only (skills/ui-conventions).
//
// The simulated Semgrep always reports the demo's one finding (packages/engine/domains/security/security-demo.js), so
// "a later Semgrep scan reports" is written into the project's findings store
// (<workspace>/security/<project id>/findings.json, security-findings.js) as applyRun leaves a Semgrep finding (its
// id, its `reports.semgrep`, first seen in the store's last run), like security-already-fixed-208.steps.js. Then the
// app is reloaded so the tab reads the store again.
//
// What the screen exposes:
// - existing: a package "security-package" with its count "security-package-count" and its findings
//   "security-package-finding" (each a checkbox and the finding's label: "<file>:<line>" for a code finding);
// - new (#255): a package shows its first 20 findings (sorted by file, then line), the others folded; below them a
//   button "Show <n> more" expands the rest and "Show less" folds them back (data-testid="security-package-more",
//   located here by its role and name); "Uncheck all" / "Check all" buttons act on the whole package, folded findings
//   included; the package's header subject data-testid="security-package-subject" names at most 3 folders then
//   "+ <n> folders", the full list in its title (tooltip); a package over ~200 findings shows a suggestion to split
//   it by folder, data-testid="security-package-split"; a code finding with no file is labelled by its rule and
//   title, never a bare ":<line>".

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const RUN_TIMEOUT = 60000;
const visible = (locator) => locator.filter({ visible: true });
const projectPage = (page) => visible(page.getByTestId('project-page')).first();
const section = (page) => visible(projectPage(page).getByTestId('security-section')).first();
const innerFinding = (page, target) => page.getByTestId('security-package-finding').filter({ hasText: target });
const packageOf = (page, target) => section(page).getByTestId('security-package').filter({ has: innerFinding(page, target) });

// the findings store of the project `name` (its folder is the project's id): the one named after it, or the only one
function storeOf(e2e, name) {
  const root = path.join(e2e.scratch, 'workspace', 'security');
  const dirs = fs.existsSync(root) ? fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'findings.json'))) : [];
  const dir = dirs.find((d) => d.includes(name)) || (dirs.length === 1 ? dirs[0] : null);
  if (!dir) throw new Error(`no findings store of the project "${name}" under ${root} (stores: ${dirs.join(', ') || 'none'}): run a security tool first`);
  const file = path.join(root, dir, 'findings.json');
  return { file, state: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

// a Semgrep code finding as applyRun stores it (security-findings.js idOf / merged)
function semgrepFinding(state, { rule, file, line, title }) {
  const at = new Date().toISOString();
  const raw = { kind: 'code', rule, file, line, title, severity: 'medium', ids: [], urls: [] };
  const id = crypto.createHash('sha1').update(`code:${rule}:${file}:${line}`).digest('hex').slice(0, 16);
  return { id, ...raw, cvss: null, package: '', ecosystem: '', version: '', commit: '', fixedIn: null, major: null, path: [], tools: ['semgrep'], reports: { semgrep: { ...raw, tool: 'semgrep' } }, firstSeen: at, firstRun: state.lastRun, lastSeen: at };
}

function addFindings(e2e, name, list) {
  const { file, state } = storeOf(e2e, name);
  for (const f of list) {
    const stored = semgrepFinding(state, f);
    state.findings[stored.id] = stored;
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

// `count` findings of one rule spread evenly over the folders, four per file at lines 5, 8, 11 and 14 (so that a
// line order by text, 11 before 5, shows): <folder>mod-00.js:5, <folder>mod-00.js:8, ..., <folder>mod-01.js:5, ...
Given('a later Semgrep scan of the project {string} reports {int} findings of the rule {string} over the folders {string}', async ({ e2e }, name, count, rule, folderList) => {
  const folders = folderList.split(',').map((s) => s.trim()).filter(Boolean);
  expect(folders.length, 'the folders').toBeGreaterThan(0);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const folder = folders[i % folders.length];
    const j = Math.floor(i / folders.length);
    list.push({ rule, file: `${folder}mod-${String(Math.floor(j / 4)).padStart(2, '0')}.js`, line: 5 + (j % 4) * 3, title: `${rule}: a response written from user input` });
  }
  addFindings(e2e, name, list);
});

Given('a later Semgrep scan of the project {string} reports a finding of the rule {string} titled {string} at line {int}, with no file', async ({ e2e }, name, rule, title, line) => {
  addFindings(e2e, name, [{ rule, file: '', line, title }]);
});

// the package's visible findings: `count` of them, each labelled "<file>:<line>", in the order of file then line
Then('the package of the finding {string} shows {int} of its findings by file and line, and offers {string}', async ({ e2e }, target, count, label) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const shown = visible(pkg.getByTestId('security-package-finding'));
  await expect(shown).toHaveCount(count, { timeout: LOAD_TIMEOUT });
  const labels = (await shown.allTextContents()).map((s) => s.trim().split(/\s+/)[0]);
  const places = labels.map((s) => {
    const m = /^(.+):(\d+)$/.exec(s);
    expect.soft(m, `the finding "${s}" shows its file:line`).toBeTruthy();
    return m ? { file: m[1], line: Number(m[2]) } : { file: s, line: 0 };
  });
  const sorted = [...places].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  expect.soft(places.map((p) => `${p.file}:${p.line}`), 'the findings by file, then line').toEqual(sorted.map((p) => `${p.file}:${p.line}`));
  await expect(pkg.getByRole('button', { name: label, exact: true })).toBeVisible();
});

When('I press {string} in the package of the finding {string}', async ({ e2e }, label, target) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const button = pkg.getByRole('button', { name: label, exact: true });
  await expect(button).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await button.click();
});

// the header names 3 of the folders then the rest's count ("+ 2 folders"); its tooltip lists every folder
Then('the package of the finding {string} names 3 folders then {string} in its header, and all {int} in its tooltip', async ({ e2e }, target, rest, all) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  const subject = pkg.getByTestId('security-package-subject');
  await expect(subject).toBeVisible({ timeout: LOAD_TIMEOUT });
  const text = (await subject.textContent()).trim();
  const tooltip = String(await subject.getAttribute('title') || '');
  const folders = tooltip.split(',').map((s) => s.trim()).filter(Boolean);
  expect.soft(folders, `the folders of the tooltip "${tooltip}"`).toHaveLength(all);
  expect.soft(text.endsWith(rest), `the header "${text}" ends with "${rest}"`).toBe(true);
  const named = text.slice(0, text.length - rest.length).split(',').map((s) => s.trim()).filter(Boolean);
  expect.soft(named, `the folders named in the header "${text}"`).toHaveLength(3);
  for (const folder of named) expect.soft(folders, `the header's folder "${folder}" is in the tooltip`).toContain(folder);
});

Then('the package of the finding {string} suggests splitting it by folder', async ({ e2e }, target) => {
  const pkg = packageOf(e2e.window, target);
  await expect(pkg).toHaveCount(1, { timeout: RUN_TIMEOUT });
  await expect(pkg.getByTestId('security-package-split')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(pkg.getByTestId('security-package-split')).toContainText(/folder/i);
});

// in its package and in the findings list: the rule and the title, never a label that starts with ":<line>"
Then('the finding of the rule {string} with no file shows its rule and the title {string}, never a bare line', async ({ e2e }, rule, title) => {
  const page = e2e.window;
  const inPackage = visible(section(page).getByTestId('security-package-finding').filter({ hasText: rule })).first();
  await expect(inPackage).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect.soft(inPackage).toContainText(title);
  await expect.soft(inPackage).not.toContainText(/(^|\s):\d+/);
  const row = visible(section(page).getByTestId('security-finding').filter({ hasText: rule })).first();
  await expect.soft(row).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.soft(row).toContainText(title);
  await expect.soft(row).not.toContainText(/(^|\s):\d+/);
});
