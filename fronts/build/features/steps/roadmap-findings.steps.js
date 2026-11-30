// Steps of fronts/build/features/roadmap.feature's #187 scenarios: a Security item's findings on the Roadmap, folded.
// #159 lists every finding of a Security item's fix package under its title (backlog-roadmap.js findingsHtml); #187
// merges the repeated labels into one line with their count ("brace-expansion 1.1.11 ×8") and, past 3 lines, shows
// the first 3 and a "Show more (+n)" toggle (n: the merged lines not shown), "Show less" once open. The toggle never
// opens the row's details.
//
// What the screen exposes (the renderer's contract for these steps):
// - the row data-testid="roadmap-item"; its findings data-testid="roadmap-item-findings", one
//   data-testid="roadmap-item-finding" per merged line; a folded line is not rendered or is hidden;
// - the toggle: a <button> data-testid="roadmap-item-findings-toggle" in the findings area, "Show more (+n)" with
//   aria-expanded="false", "Show less" with aria-expanded="true"; none at 3 merged lines or fewer;
// - the row's details data-testid="roadmap-item-panel" stay hidden, its control data-testid="roadmap-item-toggle"
//   keeps aria-expanded="false" (features/support/roadmap-row.js).
// The Security item is seeded into the demo roadmap's file before the screen opens (as roadmap.steps.js does):
// a copy of a planned demo item on security.yaml, in a stage of its own at the end, with `findings` as
// roadmap-findings.js stores them ([{ id, label }]).

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');
const { SECURITY } = require('../../../../features/support/workflows');

const LOAD_TIMEOUT = 30000;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const roadmapFile = (e2e) => path.join(e2e.scratch, 'workspace', 'backlog', `${e2e.project.id}.roadmap.json`);
function editRoadmap(e2e, fn) {
  const file = roadmapFile(e2e);
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(r);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...r, updatedAt: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, file);
}

const roadmapItem = (page, title) => page.getByTestId('roadmap-item').filter({ hasText: title }).first();
const shownLines = (page, title) => roadmapItem(page, title).getByTestId('roadmap-item-finding').filter({ visible: true });
const findingsToggle = (page, title) => roadmapItem(page, title).getByTestId('roadmap-item-findings-toggle');

// a planned Security item titled `title` whose fix package holds the table's findings (| finding | times |: a
// label repeated `times` times, as several advisories of one package version), each with its own id
Given('the roadmap has a planned Security item {string} fixing these findings:', async ({ e2e }, title, table) => {
  const findings = table.hashes().flatMap(({ finding, times }) => Array.from({ length: Number(times) }, () => finding))
    .map((label, k) => ({ id: `GHSA-e2e-187-${String(k + 1).padStart(2, '0')}`, label }));
  editRoadmap(e2e, (r) => {
    const model = r.stages.flatMap((s) => s.items).find((x) => x.status === 'planned' && !x.runId && !x.error);
    expect(model, 'a planned item in the demo roadmap').toBeTruthy();
    const number = 1870 + r.stages.length;
    const issue = { number, url: `https://github.com/example/demo-app/issues/${number}`, title, body: `Security fix package (${title}).`, knownPullRequests: [] };
    const base = JSON.parse(JSON.stringify(model));
    for (const k of ['issues', 'reason', 'modeReason', 'origin', 'cost', 'files', 'release', 'then']) delete base[k];
    const item = {
      ...base, id: `security-187-${number}`, workflow: SECURITY.file, workflowName: SECURITY.name, ...issue, issues: [issue],
      inputs: { tool: 'npm-audit', kind: 'dependency', mode: 'local' }, findings, status: 'planned', runId: null, runs: [], error: null,
    };
    r.stages.push({ id: `stage-security-187-${number}`, name: `Security ${number}`, note: '', items: [item] });
  });
});

Then('the roadmap item {string} shows {int} finding lines', async ({ e2e }, title, count) => {
  await expect(roadmapItem(e2e.window, title).getByTestId('roadmap-item-findings')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(shownLines(e2e.window, title)).toHaveCount(count);
});

// a merged line: the label, then "×" and its count ("brace-expansion 1.1.11 ×8")
Then('the roadmap item {string} shows the finding line {string}', async ({ e2e }, title, text) => {
  const m = /^(.*\S)\s*×\s*(\d+)$/.exec(text);
  const re = m ? new RegExp(`^\\s*${escapeRe(m[1])}\\s*×\\s*${m[2]}\\s*$`) : new RegExp(`^\\s*${escapeRe(text)}\\s*$`);
  await expect(shownLines(e2e.window, title).filter({ hasText: re }), `the line "${text}"`).toHaveCount(1, { timeout: LOAD_TIMEOUT });
});

// "Show more (+n)" folded (aria-expanded false), "Show less" open (aria-expanded true)
Then('the findings of the roadmap item {string} offer {string}', async ({ e2e }, title, label) => {
  const toggle = findingsToggle(e2e.window, title);
  await expect(toggle).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(toggle).toHaveRole('button');
  await expect(toggle).toHaveText(new RegExp(`^\\s*${escapeRe(label)}\\s*$`));
  await expect(toggle).toHaveAttribute('aria-expanded', /^Show less$/i.test(label) ? 'true' : 'false');
});

Then('the findings of the roadmap item {string} offer no toggle', async ({ e2e }, title) => {
  await expect(roadmapItem(e2e.window, title).getByTestId('roadmap-item-findings')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(findingsToggle(e2e.window, title)).toHaveCount(0);
});

When('I click {string} in the findings of the roadmap item {string}', async ({ e2e }, label, title) => {
  const toggle = findingsToggle(e2e.window, title);
  await expect(toggle).toHaveText(new RegExp(`^\\s*${escapeRe(label)}\\s*$`), { timeout: LOAD_TIMEOUT });
  await toggle.click();
});

Then('the run details of the roadmap item {string} stay closed', async ({ e2e }, title) => {
  const item = roadmapItem(e2e.window, title);
  await expect(item.getByTestId('roadmap-item-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(item.getByTestId('roadmap-item-panel')).toBeHidden();
});
