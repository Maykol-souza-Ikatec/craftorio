// Steps of features/207-local-issue-ids.feature (#207): a local issue (a private Security issue filed from the Security
// tab, an issue of a local backlog) has its own identity, shown "L-n" on the roadmap cards, the run list and the
// Security tab; a platform issue keeps "#n". Before #207 a local issue took the next number of the platform's (#17),
// which a later GitHub issue of the same number collided with.
// Reuses app.steps.js (the app, the sidebar, the header's project), architecture.steps.js and security.steps.js (the
// seeded git project, its Security tab, Run all, "Create issue and prioritize"), backlog-archive.steps.js (the Board's
// list, selecting a row), backlog-plan-roadmap.steps.js (the Assign dialog), backlog.steps.js (the Roadmap, "the
// roadmap shows the item"), roadmap-stage-menu.steps.js (scrolling to a stage), outside-issues.steps.js ("the roadmap
// does not show the item"), sidebar-run-attempts.steps.js (a failed run of a roadmap item), display-names.steps.js
// (searching the runs). Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screens expose (the renderer's contract for these steps):
// - data-testid="roadmap-item-issue-id" (NEW): on a roadmap card, the id of each of its issues (today the span
//   .rm-num "#17"): "#n" for a platform issue, "L-n" for a local one;
// - data-testid="security-finding-issue" (exists): the Security tab's issue of a finding, "L-n" for a local issue;
// - data-testid="roadmap-item-finding" (exists): a Security item's finding lines on its roadmap card;
// - data-testid="run-list-row" with data-run (exists) and its title data-testid="run-title-text" (exists): the run
//   list's row, titled with its issue's id and title ("L-n Rotate the payments key").
//
// The seed is the workspace as the version before #207 left it: the demo project's local issues file
// (<workspace>/backlog/<project>.local-issues.json, local-backlog.js) holding a private Security issue numbered #17
// (local: true, no url, the `security` label), and the synced cache (<project>.json) holding the GitHub issue #17
// filed later. The roadmap item and the run of the local issue name it as they did then: { number: 17, url: '' }.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, Then } = require('./fixtures');
const { FEATURE } = require('../support/workflows');

const LOAD_TIMEOUT = 30000;
const LOCAL_ID = /^\s*L-\d+\s*$/;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const backlogDir = (e2e) => path.join(e2e.scratch, 'workspace', 'backlog');

function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function demoBacklog(e2e) {
  if (!e2e.scratch || !e2e.project) throw new Error('no demo project: open the app first');
  const file = path.join(backlogDir(e2e), `${e2e.project.id}.json`);
  return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

// ---- the workspace as the version before #207 left it -------------------------------------------------

Given('the demo project has the private Security issue {string} filed locally as #{int} before local issue ids', async ({ e2e }, title, number) => {
  const { data } = demoBacklog(e2e);
  expect(data.issues.map((i) => i.number), `#${number} is free in the demo backlog`).not.toContain(number);
  const now = new Date().toISOString();
  const body = `${title}.\n\nFiled from the Security tab (private: never pushed to the platform).`;
  const issue = {
    number, title, state: 'open', labels: [{ name: 'security', color: null }], url: null, local: true, author: null,
    assignees: [], body, createdAt: now, updatedAt: now, tasks: { done: 0, total: 0 },
  };
  fs.mkdirSync(backlogDir(e2e), { recursive: true });
  writeJson(path.join(backlogDir(e2e), `${e2e.project.id}.local-issues.json`), { projectId: e2e.project.id, issues: [issue] });
  e2e.localIssue = { number, title };
});

// a GitHub issue of the demo repository, as a sync leaves it, modelled on the demo's plain issue #10 (no epic)
Given('the backlog has the platform issue #{int} {string}', async ({ e2e }, number, title) => {
  const { file, data } = demoBacklog(e2e);
  expect(data.issues.map((i) => i.number), `#${number} is free in the demo backlog`).not.toContain(number);
  const model = data.issues.find((i) => i.number === 10);
  expect(model, "the demo backlog's issue #10").toBeTruthy();
  const issue = { ...model, number, title, body: '', state: 'open', labels: [], url: model.url.replace(/\d+$/, String(number)), updatedAt: new Date().toISOString() };
  delete issue.epic;
  delete issue.isEpic;
  writeJson(file, { ...data, issues: [issue, ...data.issues] });
});

// a planned item of the local issue, in a stage of its own at the end of the demo roadmap (stage 6), as the version
// before #207 recorded it: { number, url: '' }
Given('the roadmap has a planned item for the local issue {string}', async ({ e2e }, title) => {
  expect(e2e.localIssue?.title, `the local issue "${title}" seeded first`).toBe(title);
  const file = path.join(backlogDir(e2e), `${e2e.project.id}.roadmap.json`);
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  const model = r.stages.flatMap((s) => s.items).find((x) => x.status === 'planned' && !x.runId && !x.error);
  expect(model, 'a planned item in the demo roadmap').toBeTruthy();
  const base = JSON.parse(JSON.stringify(model));
  for (const k of ['issues', 'reason', 'modeReason', 'origin', 'cost', 'files', 'release', 'then', 'findings', 'inputs']) delete base[k];
  const issue = { number: e2e.localIssue.number, url: '', title, body: '', knownPullRequests: [] };
  const item = { ...base, id: 'item-207-local', ...issue, issues: [issue], workflow: FEATURE.file, workflowName: FEATURE.name, status: 'planned', runId: null, runs: [], error: null };
  r.stages.push({ id: 'stage-207-local', name: 'Local issue', note: '', items: [item] });
  writeJson(file, { ...r, updatedAt: new Date().toISOString() });
});

// ---- the Security tab ---------------------------------------------------------------------------------

const securityFinding = (page, target) => page.getByTestId('project-page').filter({ visible: true }).first()
  .getByTestId('security-finding').filter({ hasText: target }).first();

Then('the finding {string} shows its issue with a local issue id', async ({ e2e }, target) => {
  const issue = securityFinding(e2e.window, target).getByTestId('security-finding-issue');
  await expect(issue).toHaveText(LOCAL_ID, { timeout: LOAD_TIMEOUT });
  e2e.securityIssueId = (await issue.textContent()).trim();
});

// ---- the roadmap cards --------------------------------------------------------------------------------

const roadmapItem = (page, title) => page.getByTestId('roadmap-item').filter({ hasText: title }).first();
const issueIds = (item) => item.getByTestId('roadmap-item-issue-id');

Then('the roadmap item {string} shows the issue id {string}', async ({ e2e }, title, id) => {
  const ids = issueIds(roadmapItem(e2e.window, title));
  await expect(ids.first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(ids).toHaveText([new RegExp(`^\\s*${escapeRe(id)}\\s*$`)]);
});

Then('the roadmap item {string} shows a local issue id', async ({ e2e }, title) => {
  const ids = issueIds(roadmapItem(e2e.window, title));
  await expect(ids.first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(ids).toHaveText([LOCAL_ID]);
  e2e.roadmapIssueIds = { ...e2e.roadmapIssueIds, [title]: (await ids.first().textContent()).trim() };
});

Then('the roadmap item of the finding {string} shows the issue id the Security tab shows', async ({ e2e }, target) => {
  expect(e2e.securityIssueId, "the finding's issue id, read on the Security tab first").toBeTruthy();
  const page = e2e.window;
  const item = page.getByTestId('roadmap-item').filter({ has: page.getByTestId('roadmap-item-finding').filter({ hasText: target }) }).first();
  const ids = issueIds(item);
  await expect(ids.first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(ids).toHaveText([new RegExp(`^\\s*${escapeRe(e2e.securityIssueId)}\\s*$`)]);
});

// ---- the run list -------------------------------------------------------------------------------------

Then('the run {string} in the run list is titled with the issue id and title of the roadmap item {string}', async ({ e2e }, fragment, title) => {
  const id = e2e.roadmapIssueIds?.[title];
  expect(id, `the issue id of the roadmap item "${title}", read on the Roadmap first`).toBeTruthy();
  const row = e2e.window.locator(`[data-testid="run-list-row"][data-run$="${fragment}"]`).filter({ visible: true }).first();
  await expect(row.getByTestId('run-title-text')).toHaveText(new RegExp(`^\\s*${escapeRe(id)} ${escapeRe(title)}\\s*$`), { timeout: LOAD_TIMEOUT });
});
