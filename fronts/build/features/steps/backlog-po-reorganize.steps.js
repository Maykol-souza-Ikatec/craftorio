// Steps of fronts/build/features/product-owner-reorganize-160.feature (#160): the Product Owner reorganizes the
// planned part of the roadmap (merge items, move them between stages, empty stages); its answer shows the
// roadmap before and after, Apply rewrites it in one save (Undo in its toast, "Restore an earlier version").
// Reuses backlog.steps.js ("I open the Product Owner", "I ask the Product Owner {string}", "the Product Owner
// answers", "I open the Roadmap"), backlog-po-recommendations.steps.js ("I close the Product Owner"),
// roadmap.steps.js (the toast, "stage {int} is the stage {string}", the ⋮ menu and "I restore the most recent
// earlier version") and app.steps.js ("I open {string} in the sidebar").
// The roadmap is seeded by editing the demo project's roadmap file before the screen opens (the app follows
// the file), as roadmap.steps.js does. Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screen exposes (the renderer's contract for these steps; NEW for #160, the developer adds them),
// inside the drawer (aside "Product Owner"):
// - po-pill (exists): the suggestion "Reorganize the roadmap", among the first three or behind
//   po-suggestion-more (exists, "+ more");
// - po-reorganize: the reorganization proposal of an answer, with
//   - po-reorganize-before / po-reorganize-after: the roadmap before and after;
//   - in each, po-reorganize-stage: a stage (its text holds the stage's name and its items); in the after view
//     a stage that goes carries data-change="removed";
//   - in each stage, po-reorganize-item: an item (its text holds its issues' titles), with data-status (its
//     status id: planned, running, waiting, done, failed, parked) and, in the after view, data-change =
//     merged | moved | removed | unchanged;
//   - po-reorganize-workflow: for a merged item, the workflow it keeps (its display title) and why;
//   - po-reorganize-apply: the button "Apply" (rewrites the roadmap in one save, then the toast with "Undo");
// - po-reorganize-empty: the answer's note when nothing is planned (no po-reorganize-apply then).
// On the Roadmap (exist): roadmap-stage ("Stage N"), roadmap-item with data-status.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');
const workflows = require('../../../../features/support/workflows');

const LOAD_TIMEOUT = 30000;
const SUGGESTION = 'Reorganize the roadmap';

const poDrawer = (page) => page.getByRole('complementary', { name: 'Product Owner', exact: true });
const proposal = (page) => poDrawer(page).getByTestId('po-reorganize').last();
const before = (page) => proposal(page).getByTestId('po-reorganize-before');
const after = (page) => proposal(page).getByTestId('po-reorganize-after');
const stageOf = (page, n) => page.getByTestId('roadmap-stage').filter({ hasText: new RegExp(`\\bStage ${n}\\b`) }).first();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (titles) => new RegExp(titles.map(escapeRe).join('|'));

// ---- the demo roadmap, edited before the screen opens ----------------------------------------------------

const roadmapFile = (e2e) => path.join(e2e.scratch, 'workspace', 'backlog', `${e2e.project.id}.roadmap.json`);
function editRoadmap(e2e, fn) {
  const file = roadmapFile(e2e);
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(r);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...r, updatedAt: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, file);
}

// Keeps only what has started (an item with a run: running, waiting, done, failed, parked) and the stages
// holding it; the items that never ran (the planned ones and the refused start) and the emptied stages go,
// and the roadmap is paused with nothing to settle. → a planned demo item, the model of the seeded ones
function keepStarted(r) {
  const model = r.stages.flatMap((s) => s.items).find((x) => x.status === 'planned' && !x.runId && !x.error);
  expect(model, 'a planned item in the demo roadmap').toBeTruthy();
  r.stages = r.stages
    .map((s) => ({ ...s, items: s.items.filter((x) => x.runId) }))
    .filter((s) => s.items.length > 0);
  Object.assign(r, { state: 'paused', pausedBy: null, error: null, scope: null, budget: null, live: false });
  return model;
}

// a planned item of one made-up issue on `workflow` (a file of features/support/workflows.js)
function plannedItem(model, number, title, workflow) {
  const issue = { number, url: `https://github.com/example/demo-app/issues/${number}`, title, body: `A small finding (${title}).`, knownPullRequests: [] };
  const base = JSON.parse(JSON.stringify(model));
  for (const k of ['issues', 'reason', 'modeReason', 'origin', 'cost', 'files', 'release']) delete base[k];
  return {
    ...base, id: `reorganize-item-${number}`, workflow: workflow.file, workflowName: workflow.name, ...issue, mock: true,
    inputs: { language: 'js', mode: 'auto' }, status: 'planned', runId: null, runs: [], error: null,
  };
}

// the first two issues on Feature, the third on Fix, each in a stage of its own after the started stages
Given("the roadmap's planned stages are three stages of one issue each: {string}, {string} and {string}", async ({ e2e }, a, b, c) => {
  editRoadmap(e2e, (r) => {
    const model = keepStarted(r);
    [[a, workflows.FEATURE], [b, workflows.FEATURE], [c, workflows.FIX]].forEach(([title, workflow], k) => {
      const number = 3961 + k;
      r.stages.push({ id: `stage-finding-${number}`, name: '', note: '', items: [plannedItem(model, number, title, workflow)] });
    });
  });
});

Given('the roadmap has nothing planned', async ({ e2e }) => {
  editRoadmap(e2e, (r) => { keepStarted(r); });
});

// ---- the question ---------------------------------------------------------------------------------------

// the suggestion, opened from "+ more" when it is not among the first three
When('I ask the Product Owner to reorganize the roadmap', async ({ e2e }) => {
  const drawer = poDrawer(e2e.window);
  const pill = drawer.getByTestId('po-pill').filter({ hasText: SUGGESTION }).first();
  await expect(drawer.getByTestId('po-pill').first()).toBeVisible({ timeout: LOAD_TIMEOUT });
  if (!(await pill.isVisible())) await drawer.getByTestId('po-suggestion-more').click();
  await expect(pill).toBeVisible();
  await pill.click();
});

// ---- the proposal: the roadmap before and after ----------------------------------------------------------

Then('the reorganization shows the roadmap before, with {string}, {string} and {string} in three stages', async ({ e2e }, a, b, c) => {
  const view = before(e2e.window);
  await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
  const stages = view.getByTestId('po-reorganize-stage');
  for (const title of [a, b, c]) await expect(stages.filter({ hasText: title }), `"${title}" in one stage before`).toHaveCount(1);
  await expect(stages.filter({ hasText: anyOf([a, b, c]) }), 'the three issues in three stages before').toHaveCount(3);
});

Then('the reorganization shows the roadmap after, with {string}, {string} and {string} merged into one item and two stages going', async ({ e2e }, a, b, c) => {
  const view = after(e2e.window);
  await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
  const merged = view.locator('[data-testid="po-reorganize-item"][data-change="merged"]');
  await expect(merged.filter({ hasText: a }).filter({ hasText: b }).filter({ hasText: c }), 'one merged item holding the three issues').toHaveCount(1);
  await expect(view.locator('[data-testid="po-reorganize-stage"]:not([data-change="removed"])').filter({ hasText: anyOf([a, b, c]) }), 'the three issues in one stage after').toHaveCount(1);
  await expect(view.locator('[data-testid="po-reorganize-stage"][data-change="removed"]'), 'the two emptied stages go').toHaveCount(2);
});

// the workflow's display title, and a reason beyond it
Then('the reorganization says the merged item keeps the workflow {string}, and why', async ({ e2e }, title) => {
  const kept = after(e2e.window).getByTestId('po-reorganize-workflow');
  await expect(kept).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(kept).toContainText(title);
  const why = (await kept.textContent()).replace(title, '').replace(/\s+/g, ' ').trim();
  expect(why.length, `a reason next to "${title}": "${why}"`).toBeGreaterThan(10);
});

// shown in its stage before, and the same in the same stage after
Then('the reorganization shows the {word} item {string} unchanged in the stage {string}', async ({ e2e }, status, title, stageName) => {
  const page = e2e.window;
  for (const [view, label] of [[before(page), 'before'], [after(page), 'after']]) {
    await expect(view).toBeVisible({ timeout: LOAD_TIMEOUT });
    const item = view.getByTestId('po-reorganize-stage').filter({ hasText: stageName })
      .locator(`[data-testid="po-reorganize-item"][data-status="${status}"]`).filter({ hasText: title });
    await expect(item, `the ${status} item "${title}" in the stage "${stageName}" ${label}`).toHaveCount(1);
    if (label === 'after') await expect(item).toHaveAttribute('data-change', 'unchanged');
  }
});

When('I apply the reorganization', async ({ e2e }) => {
  const apply = proposal(e2e.window).getByTestId('po-reorganize-apply');
  await expect(apply).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await expect(apply).toHaveAccessibleName('Apply');
  await apply.click();
});

// ---- nothing planned -------------------------------------------------------------------------------------

Then('the Product Owner says there is nothing planned to reorganize', async ({ e2e }) => {
  await expect(poDrawer(e2e.window).getByTestId('po-reorganize-empty').last()).toBeVisible({ timeout: LOAD_TIMEOUT });
});

Then("the Product Owner's answer offers no way to apply a reorganization", async ({ e2e }) => {
  const drawer = poDrawer(e2e.window);
  await expect(drawer.getByTestId('po-reorganize-empty').last()).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(drawer.getByTestId('po-reorganize-apply')).toHaveCount(0);
  await expect(drawer.getByTestId('po-reorganize-after')).toHaveCount(0);
});

// ---- the Roadmap after Apply, after Undo ------------------------------------------------------------------

Then('stage {int} is the last stage of the roadmap, with one item holding {string}, {string} and {string}', async ({ e2e }, n, a, b, c) => {
  const page = e2e.window;
  const target = stageOf(page, n);
  await expect(target).toBeAttached({ timeout: LOAD_TIMEOUT });
  await expect(page.getByTestId('roadmap-stage').last()).toContainText(new RegExp(`\\bStage ${n}\\b`));
  await expect(stageOf(page, n + 1)).toHaveCount(0);
  const items = target.getByTestId('roadmap-item');
  await expect(items).toHaveCount(1);
  await expect(items.filter({ hasText: a }).filter({ hasText: b }).filter({ hasText: c })).toHaveCount(1);
});

// each title in a row of its own, alone in its stage, three different stages
Then('the roadmap plans {string}, {string} and {string} in three stages of their own', async ({ e2e }, a, b, c) => {
  const page = e2e.window;
  const stages = page.getByTestId('roadmap-stage');
  for (const title of [a, b, c]) {
    const holding = stages.filter({ has: page.getByTestId('roadmap-item').filter({ hasText: title }) });
    await expect(holding, `one stage holds "${title}"`).toHaveCount(1, { timeout: LOAD_TIMEOUT });
    await expect(holding.getByTestId('roadmap-item'), `"${title}" alone in its stage`).toHaveCount(1);
  }
  await expect(stages.filter({ has: page.getByTestId('roadmap-item').filter({ hasText: anyOf([a, b, c]) }) }), 'three stages').toHaveCount(3);
});

Then('the {word} item {string} is in stage {int} of the roadmap', async ({ e2e }, status, title, n) => {
  const item = stageOf(e2e.window, n).locator(`[data-testid="roadmap-item"][data-status="${status}"]`).filter({ hasText: title });
  await expect(item).toHaveCount(1, { timeout: LOAD_TIMEOUT });
});
