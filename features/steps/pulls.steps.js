// Steps of features/pulls.feature: the PRs / MRs screen, every open pull request of the project grouped
// by what it needs, the menu entry's count, Merge from the list, stacks and the empty state (#812). The
// sidebar's entry is app.steps.js's (`I open "PRs" in the sidebar`) and the platform's record of a merge
// is pr-merge.steps.js's (#810), reused. Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screen exposes (the renderer's contract for these steps):
// - the sidebar's entry "PRs" (GitHub) / "MRs" (GitLab), a role="button" in the navigation; inside it
//   data-testid="pulls-menu-count"  NEW: how many pull requests need me (a number), absent at 0
// - data-testid="pulls-screen"         NEW: the screen
// - data-testid="pulls-group"          NEW: a group, data-group="need-you" ("Need you"), "waiting"
//                                      ("Waiting") or "others" ("Others"), its heading reading its name
//                                      (the same ids as fronts/build/test/renderer-pulls-812.test.js)
// - data-testid="pulls-entry"          NEW: one per pull request (data-number="<n>"), its text has
//                                      "#<number>" and its title;
//                                      it is the Run screen's PR card, so its buttons keep #810's and
//                                      #811's ids: data-testid="pr-merge" ("Merge"), "pr-merge-admin"
//                                      ("Merge ignoring protection"), "pr-close" ("Close"), "pr-ask-fix"
//                                      ("Ask for a fix", never on a pull request no run opened)
// - data-testid="pulls-stack"          NEW: the stacked pull requests, their pulls-entry inside it from
//                                      the bottom of the stack (merged first) to its top
// - data-testid="pulls-empty"          NEW: the empty state; data-reason="none" (no open pull request),
//                                      "no_remote" or "no_cli" (no gh / glab)
//
// The platform's side (the feature's comment): the open pull requests are the E2E PR file's `pulls`
// (gh's `pr view --json` vocabulary), read by the fake platform of features/support/electron-main.js.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('./fixtures');
const { LOAD_TIMEOUT, escapeRe } = require('../support/run-screen');
const workflows = require('../support/workflows');

const PR_FILE = 'pull-requests.json'; // in the launch's scratch folder (CRAFTORIO_E2E_PR_FILE)
const READ_TIMEOUT = 60000;
const MINUTE = 60000;

const GROUPS = { 'Need you': 'need-you', Waiting: 'waiting', Others: 'others' };

const entryName = (name) => new RegExp(`^${escapeRe(name)}(\\s+\\d+)?$`);
const menuEntry = (page, name) => page.getByRole('navigation').getByRole('button', { name: entryName(name) });
const screen = (page) => page.getByTestId('pulls-screen').filter({ visible: true }).first();
const pullCards = (scope) => scope.getByTestId('pulls-entry');
const pullCard = (scope, number) => pullCards(scope).filter({ hasText: new RegExp(`#${number}\\b`) });
const groupOf = (scope, key) => scope.getByTestId('pulls-group').and(scope.locator(`[data-group="${key}"]`));
const group = (page, name) => {
  const key = GROUPS[name];
  expect(key, `a group of the PRs screen (${Object.keys(GROUPS).join(', ')})`).toBeTruthy();
  return groupOf(screen(page), key);
};

// ---- the platform's pull requests, in gh's vocabulary ------------------------------------------------

const check = (name, status, conclusion) => ({ __typename: 'CheckRun', name, workflowName: 'CI', status, conclusion });
const passed = [check('unit-tests', 'COMPLETED', 'SUCCESS'), check('lint', 'COMPLETED', 'SUCCESS')];

// what a pull request needs, as the table says it → gh's fields
const STATES = {
  'ready to merge': () => ({ mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', statusCheckRollup: passed, reviewDecision: 'APPROVED', latestReviews: [{ author: { login: 'ana' }, state: 'APPROVED' }] }),
  'changes requested': () => ({ mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', statusCheckRollup: passed, reviewDecision: 'CHANGES_REQUESTED', latestReviews: [{ author: { login: 'maria' }, state: 'CHANGES_REQUESTED' }] }),
  conflict: () => ({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', statusCheckRollup: passed, reviewDecision: 'APPROVED', latestReviews: [{ author: { login: 'ana' }, state: 'APPROVED' }] }),
  'CI running': () => ({ mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', statusCheckRollup: [check('unit-tests', 'IN_PROGRESS', null), check('lint', 'COMPLETED', 'SUCCESS')], reviewDecision: 'APPROVED', latestReviews: [{ author: { login: 'ana' }, state: 'APPROVED' }] }),
  "someone else's review": () => ({ mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', statusCheckRollup: passed, reviewDecision: 'REVIEW_REQUIRED', latestReviews: [], reviewRequests: [{ login: 'maria' }] }),
};

// "dependabot[bot]" is gh's app author; anyone else a person
const authorOf = (who) => (/\[bot\]$/.test(who)
  ? { login: `app/${who.replace(/\[bot\]$/, '')}`, name: who.replace(/\[bot\]$/, ''), is_bot: true }
  : { login: who, is_bot: false });

function pullOf(e2e, row) {
  const number = Number(row.number);
  const state = STATES[row.state];
  expect(state, `a pull request's state (${Object.keys(STATES).join(', ')})`).toBeTruthy();
  return {
    number,
    title: row.title,
    url: `${e2e.project.repo}/pull/${number}`,
    author: authorOf(row.author || 'e2e-owner'),
    baseRefName: row.base || 'main',
    headRefName: row.head || `e2e/pr-${number}`,
    state: 'OPEN',
    isDraft: false,
    comments: [],
    ...state(),
  };
}

function writePulls(e2e, pulls) {
  const file = path.join(e2e.scratch, PR_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ pulls }));
  fs.renameSync(tmp, file); // the app reads it at any moment: never half a file
}

// A finished run of Feature in Remote mode that opened the pull request (#797's shape): the PR has a run
function writeRunOf(e2e, pull, index) {
  const now = Date.now();
  const startedAt = new Date(now - (40 + index) * MINUTE).toISOString();
  const finishedAt = new Date(now - (10 + index) * MINUTE).toISOString();
  const stamp = startedAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const runId = `${stamp}-pr${pull.number}`;
  const runDir = path.join(e2e.scratch, 'workspace', 'runs', runId);
  const { name: workflow, file } = workflows.FEATURE;
  const issue = { number: 3000 + pull.number, url: `${e2e.project.repo}/issues/${3000 + pull.number}`, title: pull.title, body: `A small change for the scenarios of #812: ${pull.title}.`, knownPullRequests: [] };
  const summary = {
    run_id: runId, workflow, project_id: e2e.project.id, status: 'success', mock: false, started_at: startedAt, finished_at: finishedAt, inputs: workflows.REMOTE, issues: [issue], sessions: [],
  };
  const events = [
    { ts: startedAt, type: 'workflow.started', workflow, file, project_id: e2e.project.id, inputs: workflows.REMOTE, issues: [issue], mock: false, run_dir: runDir },
    { ts: startedAt, type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: finishedAt, type: 'step.finished', step_id: 'pr_open', duration_ms: 30 * MINUTE, output: { pr_url: pull.url, pr_number: pull.number } },
    { ts: finishedAt, type: 'workflow.finished', status: 'success', summary },
  ];
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: runId, ...e })).join('\n')}\n`);
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary));
}

// | number | title | author | state | run (yes/no) | base | head |: the platform's open pull requests; a
// "yes" run is written as the run that opened it
Given('the app is open with these pull requests open on the platform:', async ({ e2e }, table) => {
  await e2e.open({ env: { CRAFTORIO_E2E_PR_FILE: PR_FILE } });
  const rows = table.hashes();
  const pulls = rows.map((row) => pullOf(e2e, row));
  writePulls(e2e, pulls);
  rows.forEach((row, i) => { if (/^yes$/i.test(String(row.run || '').trim())) writeRunOf(e2e, pulls[i], i); });
  e2e.pulls = pulls;
  await reloadWithPulls(e2e);
});

Given('the app is open with no pull request open on the platform', async ({ e2e }) => {
  await e2e.open({ env: { CRAFTORIO_E2E_PR_FILE: PR_FILE } });
  writePulls(e2e, []);
  e2e.pulls = [];
  await reloadWithPulls(e2e);
});

// The scratch folder exists only once the app is open, so the PR file and the runs are written after the launch;
// the page is reloaded so its first read (the menu's count, at boot) already sees them, instead of waiting for the
// next timed read minutes later (as app.steps.js addProject)
async function reloadWithPulls(e2e) {
  await e2e.window.reload();
  await e2e.window.waitForLoadState('domcontentloaded');
}

// ---- the menu's entry --------------------------------------------------------------------------------

Then('the {string} menu entry counts {int} pull request(s) that need(s) me', async ({ e2e }, name, count) => {
  const entry = menuEntry(e2e.window, name);
  await expect(entry).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(entry.getByTestId('pulls-menu-count')).toHaveText(String(count), { timeout: READ_TIMEOUT });
});

Then('the {string} menu entry shows no count', async ({ e2e }, name) => {
  const entry = menuEntry(e2e.window, name);
  await expect(entry).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(entry.getByTestId('pulls-menu-count')).toHaveCount(0);
  await expect(entry).toHaveAccessibleName(entryName(name));
  await expect(entry).not.toHaveAccessibleName(/\d/);
});

// ---- the screen's groups -----------------------------------------------------------------------------

async function expectUnder(e2e, numbers, name) {
  const page = e2e.window;
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const g = group(page, name);
  await expect(g).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(g).toContainText(name);
  for (const n of numbers) {
    await expect(pullCard(g, n), `the pull request #${n} under "${name}"`).toHaveCount(1, { timeout: READ_TIMEOUT });
    const title = e2e.pulls?.find((p) => p.number === n)?.title;
    if (title) await expect(pullCard(g, n)).toContainText(title);
    // in that group only
    for (const other of Object.keys(GROUPS).filter((x) => x !== name)) {
      await expect(pullCard(group(page, other), n), `the pull request #${n} not under "${other}"`).toHaveCount(0);
    }
  }
}

Then('the PRs screen lists the pull requests #{int} and #{int} under {string}', async ({ e2e }, a, b, name) => {
  await expectUnder(e2e, [a, b], name);
});

Then('the PRs screen lists the pull request #{int} under {string}', async ({ e2e }, n, name) => {
  await expectUnder(e2e, [n], name);
});

// ---- a pull request's card ---------------------------------------------------------------------------

const cardOf = async (page, number) => {
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const c = pullCard(screen(page), number);
  await expect(c, `the pull request #${number} on the PRs screen`).toHaveCount(1, { timeout: READ_TIMEOUT });
  return c;
};

Then('the pull request #{int} offers Merge and Close', async ({ e2e }, number) => {
  const c = await cardOf(e2e.window, number);
  const merge = c.getByTestId('pr-merge');
  await expect(merge).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(merge).toBeEnabled();
  await expect(merge).toHaveAccessibleName(/^Merge\b/);
  await expect(c.getByTestId('pr-close')).toBeVisible();
  await expect(c.getByTestId('pr-close')).toHaveAccessibleName(/^Close\b/);
});

Then('the pull request #{int} offers no Merge', async ({ e2e }, number) => {
  const c = await cardOf(e2e.window, number);
  await expect(c.getByTestId('pr-close')).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(c.getByTestId('pr-merge')).toHaveCount(0);
  await expect(c.getByRole('button', { name: /^Merge$/ })).toHaveCount(0);
});

// "Ask for a fix" (pr-ask-fix) or another of the card's buttons, by its name
Then('the pull request #{int} offers no {string}', async ({ e2e }, number, button) => {
  const c = await cardOf(e2e.window, number);
  await expect(c.getByTestId('pr-close')).toBeVisible({ timeout: READ_TIMEOUT });
  if (button === 'Ask for a fix') await expect(c.getByTestId('pr-ask-fix')).toHaveCount(0);
  await expect(c.getByRole('button', { name: button, exact: true })).toHaveCount(0);
});

When('I merge the pull request #{int} from the PRs screen', async ({ e2e }, number) => {
  const c = await cardOf(e2e.window, number);
  await c.getByTestId('pr-merge').click({ timeout: READ_TIMEOUT });
});

// merged: it leaves "Need you" (gone from the screen, or shown as merged)
Then('the pull request #{int} no longer waits for me on the PRs screen', async ({ e2e }, number) => {
  const page = e2e.window;
  const left = async () => {
    const c = pullCard(group(page, 'Need you'), number);
    if (!(await c.count())) return 'left';
    return /\bMerged\b/.test(await c.first().innerText()) ? 'left' : 'still waiting';
  };
  await expect.poll(left, { timeout: READ_TIMEOUT }).toBe('left');
  await expect(pullCard(screen(page), number).getByTestId('pr-merge')).toHaveCount(0);
});

// ---- a stack -----------------------------------------------------------------------------------------

Then('the PRs screen shows the pull requests #{int}, #{int} and #{int} together as a stack, in that order', async ({ e2e }, a, b, c) => {
  const page = e2e.window;
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const stack = screen(page).getByTestId('pulls-stack').filter({ has: pullCard(page, a) });
  await expect(stack, `one stack holds the pull request #${a}`).toHaveCount(1, { timeout: READ_TIMEOUT });
  const numbers = async () => (await pullCards(stack).allInnerTexts()).map((t) => Number((/#(\d+)\b/.exec(t) || [])[1]));
  await expect.poll(numbers, { timeout: READ_TIMEOUT }).toEqual([a, b, c]);
});

// ---- the empty state ---------------------------------------------------------------------------------

Then('the PRs screen says the project has no open pull request', async ({ e2e }) => {
  const page = e2e.window;
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const empty = screen(page).getByTestId('pulls-empty');
  await expect(empty).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(empty).toHaveAttribute('data-reason', 'none');
  await expect(empty).toContainText(/no open pull request/i);
});

Then('the PRs screen lists no pull request', async ({ e2e }) => {
  const page = e2e.window;
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(pullCards(screen(page))).toHaveCount(0);
  for (const key of Object.values(GROUPS)) await expect(pullCards(groupOf(screen(page), key))).toHaveCount(0);
});

// ---- #225: the Preview tab reads the platform's open, merged and closed pull requests -----------------
//
// What the Preview exposes (the renderer's contract for these steps; pulls-preview.js):
// - data-testid="pulls-tab-preview"          the PRs screen's "Preview" tab (exists, #215)
// - data-testid="pulls-preview"              the Preview's box (exists)
// - data-testid="pulls-preview-state-tab"    NEW: one per state, data-state="open" | "merged" | "closed",
//                                            its text the state's name ("Open", "Merged", "Closed"); inside it
//   data-testid="pulls-preview-count"        NEW: how many pull requests the state holds (the number only)
// - data-testid="pulls-preview-entry"        a pull request of the list (exists), data-number="<n>"; inside a
//                                            merged or closed one
//   data-testid="pulls-preview-closed-by"    NEW: "Merged by <login> · <age>" (or "Closed · <age>"), the age in
//                                            the Preview's words ("3 h ago")
// - data-testid="pulls-preview-search"       NEW: the text search (an input), it narrows the list as I type
// - data-testid="pulls-preview-empty"        NEW: the list's empty result, "No pull request matches these filters."
// The state tabs and the search may sit in the screen's head (the tools slot), so they are looked for in the
// whole PRs screen; the entries in the Preview's box.

const preview = (page) => screen(page).getByTestId('pulls-preview');
const previewEntries = (page) => preview(page).getByTestId('pulls-preview-entry');
const previewEntry = (page, number) => previewEntries(page).and(page.locator(`[data-number="${number}"]`));
const stateTab = (page, state) => screen(page).getByTestId('pulls-preview-state-tab').and(page.locator(`[data-state="${String(state).toLowerCase()}"]`));
const HOUR = 60 * MINUTE;

// a row of the table → gh's `pr view --json` answer; an open one is ready to merge (#812's fields)
function pullInState(e2e, row) {
  const number = Number(row.number);
  const state = String(row.state || 'open').trim().toLowerCase();
  expect(['open', 'merged', 'closed'], `a pull request's state (open, merged, closed): "${row.state}"`).toContain(state);
  const open = pullOf(e2e, { ...row, state: 'ready to merge' });
  if (state === 'open') return open;
  const at = new Date(Date.now() - Number(row['hours ago'] || 1) * HOUR).toISOString();
  const by = String(row.by || '').trim() || 'e2e-owner';
  if (state === 'merged') return { ...open, number, state: 'MERGED', mergeStateStatus: 'UNKNOWN', mergedAt: at, closedAt: at, mergedBy: { login: by }, mergeCommit: { oid: `e2e225merge${number}` } };
  return { ...open, number, state: 'CLOSED', closedAt: at, mergedAt: null, mergedBy: null };
}

// | number | title | author | state (open / merged / closed) | by (who merged it) | hours ago (when) |
Given('the app is open with these pull requests on the platform:', async ({ e2e }, table) => {
  await e2e.open({ env: { CRAFTORIO_E2E_PR_FILE: PR_FILE } });
  const pulls = table.hashes().map((row) => pullInState(e2e, row));
  writePulls(e2e, pulls);
  e2e.pulls = pulls;
  await reloadWithPulls(e2e);
});

When('I open the PRs screen\'s Preview tab', async ({ e2e }) => {
  const page = e2e.window;
  await expect(screen(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await screen(page).getByTestId('pulls-tab-preview').click({ timeout: LOAD_TIMEOUT });
  await expect(preview(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
});

Then('the Preview\'s state tabs read:', async ({ e2e }, table) => {
  const page = e2e.window;
  for (const row of table.hashes()) {
    const tab = stateTab(page, row.state);
    await expect(tab, `the Preview's "${row.state}" tab`).toBeVisible({ timeout: READ_TIMEOUT });
    await expect(tab).toContainText(row.state);
    await expect(tab.getByTestId('pulls-preview-count'), `the count of the "${row.state}" tab`).toHaveText(String(row.count), { timeout: READ_TIMEOUT });
  }
});

When('I open the Preview\'s {string} tab', async ({ e2e }, state) => {
  await stateTab(e2e.window, state).click({ timeout: READ_TIMEOUT });
});

async function expectPreviewLists(page, numbers) {
  await expect(preview(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const listed = async () => (await previewEntries(page).evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-number'))))).sort((x, y) => x - y);
  await expect.poll(listed, { timeout: READ_TIMEOUT }).toEqual([...numbers].sort((x, y) => x - y));
}

Then('the Preview lists only the pull requests #{int} and #{int}', async ({ e2e }, a, b) => {
  await expectPreviewLists(e2e.window, [a, b]);
});

Then('the Preview lists only the pull request #{int}', async ({ e2e }, n) => {
  await expectPreviewLists(e2e.window, [n]);
});

Then('the Preview lists no pull request', async ({ e2e }) => {
  await expectPreviewLists(e2e.window, []);
});

Then('the pull request #{int} in the Preview says it was merged by {string} {int} hours ago', async ({ e2e }, number, who, hours) => {
  const page = e2e.window;
  const entry = previewEntry(page, number);
  await expect(entry, `the pull request #${number} in the Preview`).toHaveCount(1, { timeout: READ_TIMEOUT });
  const title = e2e.pulls?.find((p) => p.number === number)?.title;
  if (title) await expect(entry).toContainText(title);
  const closed = entry.getByTestId('pulls-preview-closed-by');
  await expect(closed).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(closed).toContainText(/\bMerged\b/);
  await expect(closed).toContainText(new RegExp(`\\bby\\s+${escapeRe(who)}\\b`));
  await expect(closed).toContainText(new RegExp(`\\b${hours}\\s*(h|hours?)\\s+ago\\b`));
});

When('I search the Preview for {string}', async ({ e2e }, text) => {
  const search = screen(e2e.window).getByTestId('pulls-preview-search');
  await expect(search).toBeVisible({ timeout: READ_TIMEOUT });
  await search.fill(text);
});

Then('the Preview says no pull request matches', async ({ e2e }) => {
  const empty = preview(e2e.window).getByTestId('pulls-preview-empty');
  await expect(empty).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(empty).toContainText(/no pull request matches/i);
});
