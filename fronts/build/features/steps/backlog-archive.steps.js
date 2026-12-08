// Steps of fronts/build/features/backlog.feature's Archive scenarios (#238): archiving issues from the Backlog's
// selection bar (closed as not planned, labelled `archived`), the Archived state chip, Restore, and
// the guard of an issue planned in the roadmap. The demo backlog (scripts/screenshot.js) gets extra
// issues written to the scratch workspace before the Backlog opens (it reads the file when shown).
// Locators are roles and data-testid only (skills/ui-conventions).

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

// ---- the demo backlog with added issues -------------------------------------------------------------

const backlogFile = (e2e) => path.join(e2e.scratch, 'workspace', 'backlog', `${e2e.project.id}.json`);
function addIssues(e2e, specs) {
  const file = backlogFile(e2e);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  // the demo's plain issue (#10: no epic, no body) as the model of the added ones
  const model = data.issues.find((i) => i.number === 10);
  expect(model, "the demo backlog's issue #10").toBeTruthy();
  let next = Math.max(...data.issues.map((i) => i.number)) + 1;
  const plain = { ...model };
  delete plain.epic;
  delete plain.isEpic;
  const added = specs.map(({ title, state = 'open', labels = [] }) => {
    const number = next++;
    return { ...plain, number, title, state, labels, url: model.url.replace(/\d+$/, String(number)), updatedAt: new Date().toISOString() };
  });
  data.issues = [...added, ...data.issues];
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
  return added;
}

// #17 and #18 (the demo's issues end at #16)
Given('the backlog has the open issues {string} and {string}', async ({ e2e }, a, b) => {
  addIssues(e2e, [{ title: a }, { title: b }]);
});

// #278: two open issues, each labelled with its type ("type:docs", "type:perf"; packages/shared/issue-types.js)
Given('the backlog has the open issue {string} of type {string} and the open issue {string} of type {string}', async ({ e2e }, a, typeA, b, typeB) => {
  const label = (type) => [{ name: `type:${type}`, color: '#c5def5' }];
  addIssues(e2e, [{ title: a, labels: label(typeA) }, { title: b, labels: label(typeB) }]);
});

Given('the backlog has the archived issue {string}', async ({ e2e }, title) => {
  addIssues(e2e, [{ title, state: 'closed', labels: [{ name: 'archived', color: '#ededed' }] }]);
});

// #288: a demo issue gets one more label in the scratch workspace's backlog (e.g. "breaking", a breaking
// change); the Board rows and the Roadmap items read the issue's labels from this file when shown
Given('the issue {string} is labelled {string}', async ({ e2e }, title, label) => {
  const file = backlogFile(e2e);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const issue = data.issues.find((i) => i.title === title);
  expect(issue, `the demo backlog's issue "${title}"`).toBeTruthy();
  issue.labels = [...(issue.labels || []).filter((l) => l.name !== label), { name: label, color: '#b60205' }];
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
});

// ---- the Board's list, its state chips and its rows ---------------------------------------------------

const list = (page) => page.getByTestId('backlog-list');
const issueRow = (page, title) => list(page).getByTestId('backlog-issue').filter({ hasText: title }).first();
const stateChip = (page, name) => page.getByTestId(`backlog-state-${name.toLowerCase()}`);

When('I open the Board as a list', async ({ e2e }) => {
  const page = e2e.window;
  // #404: the issues tab may read "Issues · N" (it read "Board" before)
  await page.getByRole('tab', { name: /^(Board|Issues)\b/ }).first().click();
  await page.getByRole('group', { name: 'Board view' }).getByRole('button', { name: 'List', exact: true }).click();
  await expect(list(page)).toBeVisible();
});

When('I select the issue {string}', async ({ e2e }, title) => {
  await issueRow(e2e.window, title).getByRole('checkbox', { name: /^Select #\d+$/ }).check();
});

When('I click {string} in the selection bar', async ({ e2e }, name) => {
  const button = e2e.window.getByTestId('backlog-archive-selection');
  await expect(button).toHaveText(name);
  await expect(button).toBeEnabled();
  await button.click();
});

When('I show the {string} issues', async ({ e2e }, name) => {
  const chip = stateChip(e2e.window, name);
  await chip.click();
  await expect(chip).toHaveClass(/\bactive\b/);
});

Then('the list shows the issue {string}', async ({ e2e }, title) => {
  await expect(issueRow(e2e.window, title)).toBeVisible();
});

// matched by the row's title, not its whole text: a member issue's epic badge carries the epic's title (#253)
Then('the list does not show the issue {string}', async ({ e2e }, title) => {
  await expect(list(e2e.window).getByTestId('backlog-issue').locator('.bl-title').getByText(title, { exact: true })).toHaveCount(0);
});

// "at once": the Open chip still active, the issues gone without a reload or a filter change
Then('the Open view does not show {string}', async ({ e2e }, title) => {
  const page = e2e.window;
  await expect(stateChip(page, 'Open')).toHaveClass(/\bactive\b/);
  await expect(list(page).getByTestId('backlog-issue').filter({ hasText: title })).toHaveCount(0);
});

// ---- the archive confirm -----------------------------------------------------------------------------

const confirmModal = (page) => page.getByTestId('confirm-modal');

Then('the archive confirm names {string} and {string}, closed as not planned on GitHub and labelled archived', async ({ e2e }, a, b) => {
  const dialog = confirmModal(e2e.window);
  await expect(dialog).toBeVisible();
  for (const n of [a, b]) await expect(dialog).toContainText(n);
  await expect(dialog).toContainText(/not planned on GitHub/);
  await expect(dialog).toContainText(/label(led|s)? (them|it) archived/);
});

When('I confirm the archive', async ({ e2e }) => {
  const dialog = confirmModal(e2e.window);
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(dialog).toBeHidden();
});

// ---- Restore -----------------------------------------------------------------------------------------

When('I restore the issue {string}', async ({ e2e }, title) => {
  const page = e2e.window;
  await issueRow(page, title).getByRole('button', { name: 'Restore', exact: true }).click();
  // a confirm, if Restore asks one (it reopens the issue on the platform): wait for it or for the row to go
  const dialog = confirmModal(page);
  const rows = list(page).getByTestId('backlog-issue').filter({ hasText: title });
  await expect.poll(async () => (await dialog.isVisible()) || (await rows.count()) === 0).toBe(true);
  if (await dialog.isVisible()) {
    await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(dialog).toBeHidden();
  }
});
