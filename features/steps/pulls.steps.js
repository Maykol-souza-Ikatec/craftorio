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

// a row of the table → gh's `pr view --json` answer; an open one is ready to merge (#812's fields).
// #226: its detail fields too: body, labels, createdAt and reviews (the PR's side of the timeline); a row with
// `run` "yes" says "Closes #<issue>" and has ana's request for changes before the run's fix round; a row with a
// `read error` carries it as e2eReadError (the fake platform fails that pull request's detail with it)
function pullInState(e2e, row) {
  const number = Number(row.number);
  const state = String(row.state || 'open').trim().toLowerCase();
  expect(['open', 'merged', 'closed'], `a pull request's state (open, merged, closed): "${row.state}"`).toContain(state);
  const open = { ...pullOf(e2e, { ...row, state: 'ready to merge' }), ...detailFieldsOf(row, number) };
  if (state === 'open') return open;
  const at = new Date(Date.now() - Number(row['hours ago'] || 1) * HOUR).toISOString();
  const by = String(row.by || '').trim() || 'e2e-owner';
  if (state === 'merged') return { ...open, number, state: 'MERGED', mergeStateStatus: 'UNKNOWN', mergedAt: at, closedAt: at, mergedBy: { login: by }, mergeCommit: { oid: `e2e225merge${number}` } };
  return { ...open, number, state: 'CLOSED', closedAt: at, mergedAt: null, mergedBy: null };
}

// #226: minutes ago of a run's story (writeStoryRunOf) and its pull request's events, in time order
const STORY = { started: 300, gateAsked: 240, gateApproved: 235, opened: 230, changesAsked: 180, fixAsked: 170, fixed: 150, approved: 60, finished: 30 };
const ago = (min) => new Date(Date.now() - min * MINUTE).toISOString();
const issueOf = (number) => 3000 + number;
const yes = (cell) => /^yes$/i.test(String(cell || '').trim());

function detailFieldsOf(row, number) {
  const run = yes(row.run);
  const labels = String(row.labels || '').split(',').map((l) => l.trim()).filter(Boolean).map((name) => ({ name }));
  const review = (state, min, body) => ({ id: `PRR_${number}_${min}`, author: { login: 'ana' }, state, body, submittedAt: ago(min) });
  const reviews = run
    ? [review('CHANGES_REQUESTED', STORY.changesAsked, 'Please answer 503 while the database is down.'), review('APPROVED', STORY.approved, '')]
    : [review('APPROVED', 20, '')];
  const readError = String(row['read error'] || '').trim();
  return {
    body: run ? `Closes #${issueOf(number)}. ${row.title}.` : `${row.title}.`,
    labels,
    createdAt: ago(run ? STORY.opened : 120),
    reviews,
    reviewRequests: [],
    ...(readError ? { e2eReadError: readError } : {}),
  };
}

// The run of Feature (Remote, Validated) that opened the pull request, with a gate and a fix round (#226): its
// events are the run's side of the details' timeline. Remembered in e2e.pullRuns[number] = { runId, issue,
// gates: { <step id>: <answered at> } }
function writeStoryRunOf(e2e, pull) {
  const startedAt = ago(STORY.started);
  const stamp = startedAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const runId = `${stamp}-pr${pull.number}`;
  const runDir = path.join(e2e.scratch, 'workspace', 'runs', runId);
  const { name: workflow, file } = workflows.FEATURE;
  const inputs = { ...workflows.REMOTE, ...workflows.VALIDATED };
  const number = issueOf(pull.number);
  const issue = { number, url: `${e2e.project.repo}/issues/${number}`, title: pull.title, body: `A small change for the scenarios of #226: ${pull.title}.`, knownPullRequests: [] };
  const summary = {
    run_id: runId, workflow, project_id: e2e.project.id, status: 'success', mock: false, started_at: startedAt, finished_at: ago(STORY.finished), inputs, issues: [issue], sessions: [],
  };
  const gate = 'developer_check';
  const fix = { step_id: 'pr_monitor', url: pull.url, round: 1, ids: [`review:PRR_${pull.number}_${STORY.changesAsked}`], note: '', requests: [{ kind: 'changes_requested', author: 'ana' }] };
  const events = [
    { ts: startedAt, type: 'workflow.started', workflow, file, project_id: e2e.project.id, inputs, issues: [issue], mock: false, run_dir: runDir },
    { ts: ago(STORY.gateAsked), type: 'step.started', step_id: gate, step_type: 'human_approval' },
    { ts: ago(STORY.gateAsked), type: 'approval.requested', step_id: gate, approval_id: `gate-${gate}-226`, message: 'The developer finished the implementation. Try it before the review and the tests run.' },
    { ts: ago(STORY.gateApproved), type: 'approval.resolved', step_id: gate, approval_id: `gate-${gate}-226`, choice: 'continue', by: 'e2e-owner', wait_ms: (STORY.gateAsked - STORY.gateApproved) * MINUTE },
    { ts: ago(STORY.gateApproved), type: 'step.finished', step_id: gate, duration_ms: (STORY.gateAsked - STORY.gateApproved) * MINUTE },
    { ts: ago(STORY.gateApproved), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: ago(STORY.opened), type: 'step.finished', step_id: 'pr_open', duration_ms: (STORY.gateApproved - STORY.opened) * MINUTE, output: { pr_url: pull.url, pr_number: pull.number } },
    { ts: ago(STORY.opened), type: 'step.started', step_id: 'pr_monitor', step_type: 'pr_monitor' },
    { ts: ago(STORY.fixAsked), type: 'pr.fix', ...fix, status: 'requested', by: 'e2e-owner' },
    { ts: ago(STORY.fixed), type: 'pr.fix', ...fix, status: 'fixed', commit: `e2e226fix${pull.number}`, tokens: 12400 },
    { ts: ago(STORY.finished), type: 'step.finished', step_id: 'pr_monitor', duration_ms: (STORY.opened - STORY.finished) * MINUTE, output: { state: 'open', url: pull.url } },
    { ts: ago(STORY.finished), type: 'workflow.finished', status: 'success', summary },
  ];
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: runId, ...e })).join('\n')}\n`);
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary));
  (e2e.pullRuns ||= {})[pull.number] = { runId, issue: number, gates: { [gate]: events[3].ts } };
}

// | number | title | author | state (open / merged / closed) | by (who merged it) | hours ago (when) |
// #226, optional: | labels (comma-separated) | run (yes: a run opened it) | read error (its detail fails with it) |
Given('the app is open with these pull requests on the platform:', async ({ e2e }, table) => {
  await e2e.open({ env: { CRAFTORIO_E2E_PR_FILE: PR_FILE } });
  const rows = table.hashes();
  const pulls = rows.map((row) => pullInState(e2e, row));
  writePulls(e2e, pulls);
  rows.forEach((row, i) => { if (yes(row.run)) writeStoryRunOf(e2e, pulls[i]); });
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

// from a pull request's details (#226) it goes back to the list first
When('I open the Preview\'s {string} tab', async ({ e2e }, state) => {
  await backToList(e2e.window);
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

// ---- #226: a pull request's details (pulls:detail) -------------------------------------------------------
//
// What the details expose (the renderer's contract for these steps; pulls-preview.js detailsHtml):
// - data-testid="pulls-preview-details"      the selected pull request's "PR details" button (exists)
// - the details' "← Preview list" button      a button whose name starts with "←" (exists)
// - data-testid="pull-detail-head"           NEW: the header: the title, the body, the labels and reviewers; in it
//   data-testid="pull-detail-label"          NEW: one per label, its name
//   data-testid="pull-detail-reviewer"       NEW: one per reviewer, its login (and its review state)
//   the "GitHub ↗" link                       a link whose name starts with "GitHub", href the pull request's URL
// - data-testid="pull-detail-run"            NEW: the run that opened it, absent for a pull request no run opened;
//                                            data-run-id="<run id>", its text has the workflow and "#<issue>"; in it
//   data-testid="pull-detail-gate"           NEW: one per gate, data-status="approved | passed | failed | waiting",
//                                            data-at="<ISO time>", its text the gate's name and who
//   data-testid="pull-detail-fix-rounds"     NEW: "<used> of <max>" fix rounds
// - data-testid="pull-detail-timeline"       NEW: the run's and the pull request's events in time order; in it
//   data-testid="pull-detail-event"          NEW: one per event, data-kind="run_started | gate | opened | checks |
//                                            review | fix_round | commit | comment" (mock-data.js's kinds)
//   data-testid="pull-detail-actor"          NEW: inside each event, who did it
// - data-testid="pull-detail-error"          NEW: the details of a pull request that cannot be read: why (the
//                                            platform's message), role="alert"

const detailHead = (page) => preview(page).getByTestId('pull-detail-head');
const detailRun = (page) => preview(page).getByTestId('pull-detail-run');
const backButton = (page) => preview(page).getByRole('button', { name: /^←/ });

// from the details (or the review) back to the Preview's list; nothing to do on the list
async function backToList(page) {
  if (await backButton(page).first().isVisible().catch(() => false)) {
    await backButton(page).first().click();
    if (await backButton(page).first().isVisible().catch(() => false)) await backButton(page).first().click(); // review → details → list
  }
}

When('I open the details of the pull request #{int} in the Preview', async ({ e2e }, number) => {
  const page = e2e.window;
  await expect(preview(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await backToList(page);
  const entry = previewEntry(page, number);
  await expect(entry, `the pull request #${number} in the Preview`).toHaveCount(1, { timeout: READ_TIMEOUT });
  await entry.click();
  await preview(page).getByTestId('pulls-preview-details').click({ timeout: READ_TIMEOUT });
  await expect(backButton(page).first()).toBeVisible({ timeout: READ_TIMEOUT });
});

// | title | body | labels (comma-separated) | reviewers (comma-separated) | GitHub (the link's URL) |, one per row
Then('the pull request\'s details read:', async ({ e2e }, table) => {
  const page = e2e.window;
  const want = table.rowsHash();
  const head = detailHead(page);
  await expect(head).toBeVisible({ timeout: READ_TIMEOUT });
  const list = (cell) => String(cell || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (want.title) await expect(head).toContainText(want.title);
  if (want.body) await expect(head).toContainText(want.body, { timeout: READ_TIMEOUT });
  for (const label of list(want.labels)) await expect(head.getByTestId('pull-detail-label').filter({ hasText: label }), `the label "${label}"`).toHaveCount(1);
  for (const who of list(want.reviewers)) await expect(head.getByTestId('pull-detail-reviewer').filter({ hasText: who }), `the reviewer "${who}"`).toHaveCount(1);
  if (want.GitHub) {
    const link = preview(page).getByRole('link', { name: /^GitHub/ }).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', want.GitHub);
  }
});

// | gate | status | by |: the gate's name in words ("developer check" for developer_check); data-at is when it was
// answered in the run's events
Then('the details show the run that opened the pull request, workflow {string} for the issue #{int}, {int} of {int} fix rounds used, and its gates:', async ({ e2e }, workflow, issue, used, max, table) => {
  const page = e2e.window;
  const run = detailRun(page);
  await expect(run, 'the run panel').toBeVisible({ timeout: READ_TIMEOUT });
  const seeded = Object.values(e2e.pullRuns || {}).find((r) => r.issue === issue);
  if (seeded) await expect(run).toHaveAttribute('data-run-id', seeded.runId);
  await expect(run).toContainText(new RegExp(`\\b${escapeRe(workflow)}\\b`, 'i'));
  await expect(run).toContainText(`#${issue}`);
  await expect(run.getByTestId('pull-detail-fix-rounds')).toContainText(new RegExp(`\\b${used}\\s*(of|/)\\s*${max}\\b`));
  for (const row of table.hashes()) {
    const name = new RegExp(row.gate.trim().split(/[\s_]+/).map(escapeRe).join('[\\s_-]+'), 'i');
    const gate = run.getByTestId('pull-detail-gate').filter({ hasText: name });
    await expect(gate, `the gate "${row.gate}"`).toHaveCount(1);
    await expect(gate).toHaveAttribute('data-status', row.status.trim());
    await expect(gate).toContainText(row.by.trim());
    await expect(gate).toHaveAttribute('data-at', /^\d{4}-\d{2}-\d{2}T/);
    const answered = seeded?.gates?.[row.gate.trim().toLowerCase().replace(/[\s-]+/g, '_')];
    if (answered) expect(Math.abs(Date.parse(await gate.getAttribute('data-at')) - Date.parse(answered)), `the gate "${row.gate}" says when it was answered`).toBeLessThan(MINUTE);
  }
});

Then('the details show no run', async ({ e2e }) => {
  const page = e2e.window;
  await expect(detailHead(page)).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(preview(page).getByTestId('pull-detail-timeline')).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(detailRun(page)).toHaveCount(0);
  await expect(preview(page).getByTestId('pull-detail-gate')).toHaveCount(0);
});

// | event (run started, gate, opened, checks, review, fix round, commit, comment) | actor (empty: any) |: these
// events appear in this order (other events may sit between them), each with its actor
Then('the details\' timeline holds, in time order:', async ({ e2e }, table) => {
  const page = e2e.window;
  const timeline = preview(page).getByTestId('pull-detail-timeline');
  await expect(timeline).toBeVisible({ timeout: READ_TIMEOUT });
  const want = table.hashes().map((r) => ({ kind: r.event.trim().toLowerCase().replace(/\s+/g, '_'), actor: String(r.actor || '').trim() }));
  const events = timeline.getByTestId('pull-detail-event');
  const read = async () => events.evaluateAll((els) => els.map((el) => ({
    kind: el.getAttribute('data-kind'),
    actor: (el.querySelector('[data-testid="pull-detail-actor"]')?.textContent || '').trim(),
  })));
  // the wanted events as a subsequence of the shown ones, in order
  const matches = (shown) => {
    let i = 0;
    for (const e of shown) if (i < want.length && e.kind === want[i].kind && e.actor && (!want[i].actor || e.actor.includes(want[i].actor))) i++;
    return i === want.length;
  };
  await expect.poll(async () => matches(await read()), { timeout: READ_TIMEOUT, message: `the timeline holds ${JSON.stringify(want)} in this order` }).toBe(true);
  const shown = await read();
  expect(shown.filter((e) => !e.actor), 'every event says who did it').toEqual([]);
});

Then('the details say the pull request cannot be read: {string}', async ({ e2e }, why) => {
  const page = e2e.window;
  const error = preview(page).getByTestId('pull-detail-error');
  await expect(error).toBeVisible({ timeout: READ_TIMEOUT });
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(error).toContainText(why);
  await expect(detailRun(page)).toHaveCount(0);
  await expect(preview(page).getByTestId('pull-detail-timeline')).toHaveCount(0);
});
