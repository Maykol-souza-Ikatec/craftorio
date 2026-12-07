// Steps of fronts/plan/features/mockups.feature (#625): Plan & Design > Mockups and the mockup editor
// window. Opening the screen reuses app.steps.js ("I open {string} in the sidebar"). Locators are
// roles and data-testid only (skills/ui-conventions); the developer adds these data-testids:
//   mockups-view                 the screen's root
//   mockups-empty                the empty state (no kit and no screens), with the kit's cost estimate
//   mockups-build-kit            its "Build the visual kit" button
//   mockups-new                  the "New mockup" button
//   mockups-gallery              the gallery of the project's screens
//   mockups-card                 a screen's card (its text has the screen's title)
//   mockups-open                 in a card: opens the screen in the editor window
//   mockup-editor                the editor window's root (a second Electron window)
//   mockup-canvas                the sandboxed iframe that shows the screen (elements carry data-mid)
//   mockup-chat                  the designer chat
//   mockup-selection-chip        in the chat's composer, one per selected element
// "New mockup" opens a dialog (role=dialog, named "New mockup") with a "Title" textbox, a textbox for
// the prompt (named "Prompt" or "Describe the screen") and a "Create" / "Generate" button; the
// simulated designer (CRAFTORIO_SIMULATION_ONLY) writes the screen.
// A seeded mockup is written in the scratch workspace through the mockups domain
// (packages/engine/fronts/plan/domains/mockups.js createScreen), required inside the step. The editor window
// is found among the app's windows (e2e.app.windows()) by its root and kept as e2e.mockupWindow; the
// fixture closes every window after the scenario.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');
const { VISUAL_NOW } = require('../../../../features/support/fixed-clock');
const { fitToBaseline } = require('../../../../features/support/baseline-size');

const LOAD_TIMEOUT = 30000;
// the simulated designer writes the screen and the gallery lists it
const DESIGNER_TIMEOUT = 60000;

const view = (page) => page.getByTestId('mockups-view');
const card = (page, title) => view(page).getByTestId('mockups-gallery').getByTestId('mockups-card').filter({ hasText: title });

function mockupWindow(e2e) {
  expect(e2e.mockupWindow, 'the mockup editor window was opened in this scenario').toBeTruthy();
  return e2e.mockupWindow;
}

// the app's window, other than the main one, whose editor shows
async function findMockupWindow(e2e) {
  for (const win of e2e.app.windows()) {
    if (win === e2e.window || win.isClosed()) continue;
    if (await win.getByTestId('mockup-editor').isVisible().catch(() => false)) return win;
  }
  return null;
}

Given('the project has the mockup {string} with a button {string}', async ({ e2e }, title, label) => {
  const mockups = require('@craftorio/engine/fronts/plan/domains/mockups');
  const html = `<main class="page"><header class="page-head"><h1>${title}</h1><button class="export">${label}</button></header></main>`;
  const { slug, commit } = mockups.createScreen(path.join(e2e.scratch, 'workspace'), e2e.project.id, { title, html, source: { kind: 'prompt' } });
  expect(slug).toBeTruthy();
  e2e.seededMockups = { ...(e2e.seededMockups || {}), [title]: { slug, commit } };
});

// #836 (#258): only a Ready card, at or above the clarity bar (85%), can be committed. The card is
// recorded through the app's service like discovery.steps.js seedCard, then the seeded mockup's current
// version is attached to it as the editor's Attach does (mockups attachment + discovery:add-attachment).
Given('the mockup {string} is attached to the Discovery card {string}, in Ready and {int}% clear', async ({ e2e }, title, cardTitle, score) => {
  const seeded = e2e.seededMockups?.[title];
  expect(seeded, `the mockup "${title}" was seeded in this scenario`).toBeTruthy();
  const mockups = require('@craftorio/engine/fronts/plan/domains/mockups');
  const att = mockups.attachment(path.join(e2e.scratch, 'workspace'), e2e.project.id, { slug: seeded.slug, commit: seeded.commit });
  const data = Buffer.from(JSON.stringify(att, null, 2), 'utf8').toString('base64');
  const res = await e2e.window.evaluate(async ({ projectId, cardTitle, score, name, data }) => {
    try {
      const card = await window.api.createDiscoveryCard(projectId, cardTitle, `Notes about ${cardTitle}`, 'idea');
      await window.api.updateDiscoveryCard(projectId, card.id, { clarity: { score, gaps: [], ts: new Date().toISOString(), by: 'Product Owner' } });
      await window.api.moveDiscoveryCard(projectId, card.id, 'ready');
      await window.api.addDiscoveryAttachment(projectId, card.id, undefined, name, data);
      return { id: card.id };
    } catch (e) {
      return { thrown: String(e?.message || e) };
    }
  }, { projectId: e2e.project.id, cardTitle, score, name: att.name, data });
  expect(res?.thrown, `the card "${cardTitle}" could not be recorded with the mockup attached`).toBeFalsy();
});

Then('the Mockups screen says the project has no mockups yet', async ({ e2e }) => {
  await expect(view(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(view(e2e.window).getByTestId('mockups-empty')).toBeVisible();
  await expect(view(e2e.window).getByTestId('mockups-card')).toHaveCount(0);
});

Then('the Mockups screen estimates building the visual kit at {string} to {string}', async ({ e2e }, min, max) => {
  const empty = view(e2e.window).getByTestId('mockups-empty');
  await expect(empty).toContainText(min);
  await expect(empty).toContainText(max);
});

When('I create the mockup {string} from the prompt {string}', async ({ e2e }, title, prompt) => {
  const page = e2e.window;
  await expect(view(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await view(page).getByTestId('mockups-new').click();
  const dialog = page.getByRole('dialog', { name: /new mockup/i });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: /title/i }).fill(title);
  await dialog.getByRole('textbox', { name: /prompt|describe/i }).fill(prompt);
  await dialog.getByRole('button', { name: /^(create|generate)\b/i }).click();
});

Then('the Mockups gallery shows the mockup {string}', async ({ e2e }, title) => {
  await expect(card(e2e.window, title)).toHaveCount(1, { timeout: DESIGNER_TIMEOUT });
  await expect(card(e2e.window, title)).toBeVisible();
});

When('I open the mockup {string} in its editor window', async ({ e2e }, title) => {
  const item = card(e2e.window, title);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await item.getByTestId('mockups-open').click();
  await expect.poll(async () => !!(await findMockupWindow(e2e)), { timeout: LOAD_TIMEOUT, message: 'the mockup editor window opened' }).toBe(true);
  e2e.mockupWindow = await findMockupWindow(e2e);
  await e2e.mockupWindow.waitForLoadState('domcontentloaded');
});

Then('the mockup editor window shows the canvas', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  await expect(win.getByTestId('mockup-editor')).toBeVisible();
  await expect(win.getByTestId('mockup-canvas')).toBeVisible();
  // #344 the designer chat is in a drawer, closed by default: the bottom bar's Ask the designer opens it
  await expect(win.getByTestId('mockups-bottom-bar')).toBeVisible();
});

When('I click {string} on the mockup\'s canvas', async ({ e2e }, text) => {
  const canvas = mockupWindow(e2e).frameLocator('[data-testid="mockup-canvas"]');
  const element = canvas.locator('[data-mid]').filter({ hasText: text }).last();
  await expect(element).toBeVisible({ timeout: LOAD_TIMEOUT });
  // #343 the screen is drawn scaled by a CSS transform: Playwright's hit-target check inside a scaled
  // iframe reports <body> as intercepting, so the click event is sent to the element itself
  await element.dispatchEvent('click');
});

Then('the designer chat shows a selection chip for {string}', async ({ e2e }, text) => {
  const chips = mockupWindow(e2e).getByTestId('mockup-chat').getByTestId('mockup-selection-chip');
  await expect(chips).toHaveCount(1);
  await expect(chips.first()).toContainText(text);
});

// ---- #835: the Kit tab, the editor's frames and variants, Compare -------------------------------
// The developer adds these data-testids (the frames reuse mockup-frames: one button per frame, named
// by its label, aria-pressed on the chosen one):
//   mockups-kit-tab              the Mockups screen's "Kit" tab (role=tab)
//   mockups-kit-panel            the Kit tab's panel
//   mockups-kit-token            in the panel, one per token (its text has the token's name)
//   mockups-kit-component        in the panel, one per component (its text has the component's name)
//   mockups-kit-preview          in a component, its live preview (an element or an iframe)
//   mockup-variant-new           in the editor, the "New variant" button; it opens a dialog
//                                (role=dialog, named "New variant") with a "Name" textbox and a
//                                "Create" button
//   mockup-variant-current       in the editor, the current variant's name
//   mockup-compare-open          in the editor, the "Compare" button (the two latest versions by default)
//   mockup-compare               the comparison view
//   mockup-compare-before        its older side, mockup-compare-after its newer side (elements or iframes)
//   mockup-changed               a highlighted changed node, in the comparison or inside either side's iframe
// A seeded kit is written through the mockups domain (writeKit); a newer version through saveTurn,
// the same function the designer's turn saves with.

const COMPARE_SIDES = ['mockup-compare-before', 'mockup-compare-after'];

const mockups = () => require('@craftorio/engine/fronts/plan/domains/mockups');
const kitPanel = (page) => view(page).getByTestId('mockups-kit-panel');

// a side of the comparison: its text, whether the side is an element or an iframe
async function sideText(win, testId) {
  const side = win.getByTestId('mockup-compare').getByTestId(testId);
  await expect(side).toBeVisible({ timeout: LOAD_TIMEOUT });
  const tag = await side.evaluate((el) => el.tagName.toLowerCase());
  if (tag !== 'iframe') return side.innerText();
  return win.frameLocator(`[data-testid="mockup-compare"] [data-testid="${testId}"]`).locator('body').innerText();
}

async function changedCount(win) {
  const compare = win.getByTestId('mockup-compare');
  let n = await compare.getByTestId('mockup-changed').count();
  for (const testId of COMPARE_SIDES) {
    const side = compare.getByTestId(testId);
    if ((await side.evaluate((el) => el.tagName.toLowerCase())) !== 'iframe') continue;
    n += await win.frameLocator(`[data-testid="mockup-compare"] [data-testid="${testId}"]`).getByTestId('mockup-changed').count();
  }
  return n;
}

Given('the project has a visual kit with the token {string} and the component {string}', async ({ e2e }, token, component) => {
  const tokens = [{ name: token, value: '#2563eb', file: 'src/styles.css', line: 1 }];
  const klass = component.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const { commit } = mockups().writeKit(path.join(e2e.scratch, 'workspace'), e2e.project.id, {
    tokensCss: `:root { ${token}: #2563eb; }\n`,
    componentsCss: `.${klass} { background: var(${token}); color: #fff; padding: 8px 16px; border-radius: 6px; }\n`,
    kit: { sources: ['src/styles.css'], tokens, fonts: [], components: [{ name: component, class: klass, source: 'src/Button.jsx' }], inferences: [] },
  });
  expect(commit).toBeTruthy();
});

When('I open the Kit tab of the Mockups screen', async ({ e2e }) => {
  const page = e2e.window;
  await expect(view(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const tab = view(page).getByTestId('mockups-kit-tab');
  await expect(tab).toHaveAccessibleName(/kit/i);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(kitPanel(page)).toBeVisible();
});

// #191 the tokens live under Foundations › Colours (the tree's first page of tokens); the components are on
// the Overview (one fitted sample each). Kit-tab ids of #191: mockups-kit-tree-item (a tree entry, its text
// the entry's name), mockups-kit-detail (a component open), mockups-kit-stage (its sample), mockups-kit-bg
// and mockups-kit-width (the stage's choices, a button per value, aria-pressed on the chosen one).
// an entry's text is its name followed at once by its count ("Colours1"): the name ends where no letter follows
const treeItem = (page, name) => kitPanel(page).getByTestId('mockups-kit-tree-item').filter({ hasText: new RegExp(`^\\s*${name}(?![a-z])`, 'i') }).first();

Then('the Kit tab lists the token {string}', async ({ e2e }, token) => {
  await treeItem(e2e.window, 'Colours').click();
  const item = kitPanel(e2e.window).getByTestId('mockups-kit-token').filter({ hasText: token });
  await expect(item).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(item).toBeVisible();
  await treeItem(e2e.window, 'Overview').click();
});

Then('the Kit tab lists the component {string} with a preview', async ({ e2e }, component) => {
  const item = kitPanel(e2e.window).getByTestId('mockups-kit-component').filter({ hasText: component });
  await expect(item).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(item.getByTestId('mockups-kit-preview')).toBeVisible();
});

When('I open the component {string} in the Kit tab', async ({ e2e }, component) => {
  await kitPanel(e2e.window).getByTestId('mockups-kit-component').filter({ hasText: component }).getByRole('button').click();
  await expect(kitPanel(e2e.window).getByTestId('mockups-kit-detail')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(kitPanel(e2e.window).getByTestId('mockups-kit-detail')).toContainText(component);
});

When('I show it on the {string} background at the {string} width', async ({ e2e }, background, width) => {
  for (const [testId, label] of [['mockups-kit-bg', background], ['mockups-kit-width', width]]) {
    await kitPanel(e2e.window).getByTestId(testId).getByRole('button', { name: new RegExp(label, 'i') }).click();
    await expect(kitPanel(e2e.window).getByTestId(testId).getByRole('button', { name: new RegExp(label, 'i') })).toHaveAttribute('aria-pressed', 'true');
  }
});

Then('the Kit tab\'s stage shows the component {string} wide on the {string} background', async ({ e2e }, px, bg) => {
  const frame = kitPanel(e2e.window).getByTestId('mockups-kit-stage').getByTestId('mockups-kit-preview');
  await expect(frame).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(frame).toHaveAttribute('data-rw', px);
  await expect(frame).toHaveAttribute('src', new RegExp(`[?&]bg=${bg}\\b`));
});

When('I switch the mockup editor\'s frame to {string}', async ({ e2e }, label) => {
  const frames = mockupWindow(e2e).getByTestId('mockup-frames');
  const button = frames.getByRole('button', { name: new RegExp(`^${label}\\b`, 'i') });
  await expect(button).toBeVisible({ timeout: LOAD_TIMEOUT });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
});

// #343 the screen keeps its real width (its layout width) however it is scaled on the canvas (a CSS transform)
Then('the mockup\'s canvas is {int} pixels wide', async ({ e2e }, width) => {
  const canvas = mockupWindow(e2e).getByTestId('mockup-canvas');
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate((el) => el.offsetWidth), { timeout: LOAD_TIMEOUT, message: `the canvas is ${width} px wide` }).toBe(width);
});

When('I create the variant {string} of the mockup', async ({ e2e }, name) => {
  const win = mockupWindow(e2e);
  // #343 the header's variant opens the variants (with New variant) when New variant is not shown at once
  if (!(await win.getByTestId('mockup-variant-new').isVisible())) await win.getByTestId('mockup-variant-current').click();
  await win.getByTestId('mockup-variant-new').click();
  const dialog = win.getByRole('dialog', { name: /new variant/i });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: /name/i }).fill(name);
  await dialog.getByRole('button', { name: /^create\b/i }).click();
  await expect(dialog).toBeHidden({ timeout: LOAD_TIMEOUT });
});

Then('the mockup editor shows {string} as the current variant', async ({ e2e }, name) => {
  await expect(mockupWindow(e2e).getByTestId('mockup-variant-current')).toContainText(name, { timeout: LOAD_TIMEOUT });
});

Given('the mockup {string} has a newer version where the button reads {string}', async ({ e2e }, title, label) => {
  const workspace = path.join(e2e.scratch, 'workspace');
  const screen = mockups().listScreens(workspace, e2e.project.id).find((s) => s.title === title);
  expect(screen, `the project has the mockup "${title}"`).toBeTruthy();
  const html = `<main class="page"><header class="page-head"><h1>${title}</h1><button class="export">${label}</button></header></main>`;
  const { commit } = mockups().saveTurn(workspace, e2e.project.id, { slug: screen.slug, html, message: `Rename the button to ${label}` });
  expect(commit).toBeTruthy();
  expect(mockups().listVersions(workspace, e2e.project.id, screen.slug).length).toBeGreaterThanOrEqual(2);
});

When('I compare the two latest versions of the mockup', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  // #343 Compare is reached from the bottom bar's Versions; #344 it is a mode of the versions strip (a toggle)
  const open = win.getByTestId('mockups-versions-strip').getByTestId('mockup-compare-open');
  await expect(win.getByTestId('mockups-bottom-bar')).toBeVisible({ timeout: LOAD_TIMEOUT });
  if (!(await open.isVisible())) await bottomBarButton(win, 'Versions').click();
  await expect(open).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(open).toBeEnabled();
  await open.click();
  await expect(win.getByTestId('mockup-compare')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(open).toHaveAttribute('aria-pressed', 'true');
});

Then('the comparison shows the version with {string} beside the version with {string}', async ({ e2e }, before, after) => {
  const win = mockupWindow(e2e);
  await expect.poll(() => sideText(win, 'mockup-compare-before'), { timeout: LOAD_TIMEOUT }).toContain(before);
  await expect.poll(() => sideText(win, 'mockup-compare-after'), { timeout: LOAD_TIMEOUT }).toContain(after);
  const compare = win.getByTestId('mockup-compare');
  const a = await compare.getByTestId('mockup-compare-before').boundingBox();
  const b = await compare.getByTestId('mockup-compare-after').boundingBox();
  expect(a && b, 'both sides are drawn').toBeTruthy();
  // side by side: the newer to the right of the older, overlapping vertically
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 1);
  expect(b.y).toBeLessThan(a.y + a.height);
});

Then('the comparison highlights the changed nodes', async ({ e2e }) => {
  await expect.poll(() => changedCount(mockupWindow(e2e)), { timeout: LOAD_TIMEOUT, message: 'a changed node is highlighted' }).toBeGreaterThan(0);
});

// ---- #836: Review this screen, Start a development run, Prepare issues ---------------------------
// The developer adds these data-testids (in the editor window unless said otherwise):
//   (#343) the bottom bar's next step (mockups-next-step, see the #343 section) is "Review this screen" (an
//                                on-demand review: kit conformance, axe, layout; never on every turn), then
//                                "Freeze", then "Prepare issues" or "Start a development run" (opens the main
//                                window's Start panel with the `mockup` input filled with the frozen version;
//                                never starts a run on its own)
//   mockup-recreate-from-app     the "Recreate from the running app" button (not exercised here)
//   mockup-cost-estimate         the cost estimate shown before a paid action (the review, the recreation),
//                                in a dialog (role=dialog) or a box holding its confirm button (named
//                                "Review", "Run the review", "Confirm", "Continue" or "Start")
//   (#343) "Prepare issues" (the next step, and in the More menu) opens the Discovery commit dialog (#258)
//   discovery-commit-crop        in discovery-commit-dialog: one cropped image per selected region
// The review's findings are written in the designer chat (mockup-chat). The Start panel is the existing
// one (start-workflow its Start button; an input's control carries data-wi-input="<key>", as in
// fronts/build/features/steps/run.steps.js). The commit dialog is the existing discovery-commit-dialog
// with its discovery-commit-issue rows, looked for in the editor window and in the main window. The
// simulated commit files into <workspace>/backlog/<projectId>.json (discovery-commit.js simulatedExec):
// "nothing filed" compares its issues with their count when the editor's last action was chosen.

// the editor's buttons by their visible label (literal getByTestId calls, so testid-check-588 sees them).
// #343: Review this screen, Freeze, Prepare issues and Start a development run are the bottom bar's one next
// step (mockups-next-step), shown one at a time in that order (the last: Prepare issues for a mockup attached
// to a Discovery card, else Start a development run)
const nextStep = (win) => win.getByTestId('mockups-bottom-bar').getByTestId('mockups-next-step');
const EDITOR_ACTIONS = {
  'Review this screen': nextStep,
  Freeze: nextStep,
  'Prepare issues': nextStep,
  // #346 after a freeze the issues drawer is offered, never forced
  'Freeze without creating issues now': (win) => win.getByTestId('mockups-freeze-skip'),
  'Start a development run': nextStep,
  // #344 after a failed designer turn the next step is Try again (the previous version kept)
  'Try again': nextStep,
  'Recreate from the running app': (win) => win.getByTestId('mockup-recreate-from-app'),
};
const CONFIRM = /^(review|run the review|confirm|continue|start)\b/i;
// the simulated review (kit conformance, axe, layout) answers in the chat
const REVIEW_TIMEOUT = 60000;

const costEstimate = (win) => win.getByTestId('mockup-cost-estimate').filter({ visible: true }).first();
// the dialog (or the nearest ARIA group around the estimate text) that holds the estimate and its confirm button:
// the testid sits on the estimate's own text line, a sibling of the confirm button, not on a wrapping box
const estimateBox = (win) => win.getByRole('dialog').filter({ has: win.getByTestId('mockup-cost-estimate') })
  .or(win.getByTestId('mockup-cost-estimate').locator('xpath=ancestor::*[@role="group"][1]'))
  .filter({ visible: true }).first();
const startInput = (page, key) => page.locator(`#inputs-form [data-wi-input="${key}"], #adv-form [data-wi-input="${key}"]`);

function backlogIssues(e2e) {
  const file = path.join(e2e.scratch, 'workspace', 'backlog', `${path.basename(String(e2e.project.id))}.json`);
  if (!fs.existsSync(file)) return 0;
  return (JSON.parse(fs.readFileSync(file, 'utf8')).issues || []).length;
}

// the window (the editor or the main one) whose commit dialog shows
async function commitDialogWindow(e2e) {
  for (const win of [mockupWindow(e2e), e2e.window]) {
    if (await win.getByTestId('discovery-commit-dialog').isVisible().catch(() => false)) return win;
  }
  return null;
}

When('I choose {string} in the mockup editor', async ({ e2e }, label) => {
  const locate = EDITOR_ACTIONS[label];
  expect(Boolean(locate), `the mockup editor has a button "${label}"`).toBe(true);
  const button = locate(mockupWindow(e2e));
  await expect(button).toBeVisible({ timeout: LOAD_TIMEOUT });
  // the next step changes once the step before it is done (the review answers in the chat)
  await expect(button).toHaveAccessibleName(new RegExp(`^${escapeRe(label)}\\b`, 'i'), { timeout: REVIEW_TIMEOUT });
  await expect(button).toBeEnabled();
  // Prepare issues files nothing before the owner confirms: count the backlog's issues before the click
  e2e.backlogIssuesBefore = backlogIssues(e2e);
  await button.click();
});

Then('the mockup editor shows a cost estimate to confirm before it runs', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  await expect(costEstimate(win)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(costEstimate(win)).toContainText(/\$\s?\d/);
  await expect(estimateBox(win).getByRole('button', { name: CONFIRM }).first()).toBeEnabled();
});

When('I confirm the mockup editor\'s cost estimate', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  await estimateBox(win).getByRole('button', { name: CONFIRM }).first().click();
  await expect(win.getByTestId('mockup-cost-estimate').filter({ visible: true })).toHaveCount(0, { timeout: LOAD_TIMEOUT });
});

Then('the designer chat shows the review\'s findings on kit conformance, accessibility and layout', async ({ e2e }) => {
  const chat = mockupWindow(e2e).getByTestId('mockup-chat');
  await expect(chat).toContainText(/\bkit\b/i, { timeout: REVIEW_TIMEOUT });
  await expect(chat).toContainText(/\baxe\b|accessib/i);
  await expect(chat).toContainText(/layout/i);
});

Then('the Start panel\'s input {string} holds the current version of the mockup {string}', async ({ e2e }, key, title) => {
  const page = e2e.window;
  const workspace = path.join(e2e.scratch, 'workspace');
  const screen = mockups().listScreens(workspace, e2e.project.id).find((s) => s.title === title);
  expect(screen, `the project has the mockup "${title}"`).toBeTruthy();
  const [current] = mockups().listVersions(workspace, e2e.project.id, screen.slug);
  expect(current, `the mockup "${title}" has a version`).toBeTruthy();
  await expect(page.getByTestId('start-workflow')).toBeVisible({ timeout: LOAD_TIMEOUT });
  const input = startInput(page, key);
  await expect(input).toHaveCount(1);
  // frozen: the screen and its version's commit, never a moving "latest"
  await expect(input).toHaveValue(new RegExp(screen.slug), { timeout: LOAD_TIMEOUT });
  await expect(input).toHaveValue(new RegExp(String(current.commit).slice(0, 7)));
});

Then('the commit dialog lists the proposed issues with {int} cropped region(s)', async ({ e2e }, count) => {
  await expect.poll(async () => !!(await commitDialogWindow(e2e)), { timeout: DESIGNER_TIMEOUT, message: 'the Discovery commit dialog opened' }).toBe(true);
  const dialog = (await commitDialogWindow(e2e)).getByTestId('discovery-commit-dialog');
  await expect(dialog).toHaveRole('dialog');
  await expect(dialog.getByTestId('discovery-commit-issue').first()).toBeVisible();
  const crops = dialog.getByTestId('discovery-commit-crop');
  await expect(crops).toHaveCount(count);
  for (let i = 0; i < count; i += 1) {
    await expect(crops.nth(i)).toBeVisible();
    // an image: an <img> (inside the crop or the crop itself) with a loaded picture, or role=img
    await expect.poll(() => crops.nth(i).evaluate((el) => {
      const img = el.tagName === 'IMG' ? el : el.querySelector('img');
      return img ? img.complete && img.naturalWidth > 0 : el.getAttribute('role') === 'img';
    }), { message: `the cropped region ${i + 1} is an image` }).toBe(true);
  }
});

Then('no issue has been filed to the project\'s backlog', async ({ e2e }) => {
  const win = await commitDialogWindow(e2e);
  expect(win, 'the commit dialog still waits for the owner\'s confirmation').toBeTruthy();
  await expect(win.getByTestId('discovery-commit-dialog').getByRole('button', { name: 'File the issues', exact: true })).toBeVisible();
  expect(backlogIssues(e2e)).toBe(e2e.backlogIssuesBefore ?? 0);
});

// ---- #837: export to the repository by PR, the live link, live components (Storybook) ------------
// The developer adds these data-testids:
//   mockups-export-repo          on the Mockups screen, the "Export to the repository" button (next to the
//                                existing mockups-export zip export); it opens a dialog (role=dialog, named
//                                "Export to the repository") with one checkbox per mockup (named by the
//                                mockup's title), a checkbox "Make the kit the official design system" and
//                                an "Export" / "Open the export" / "Continue" button. Confirming opens the
//                                main window's Start panel on workflows/mockups-export.yaml with the chosen
//                                screens in its `screens` input (data-wi-input="screens", the slugs) and
//                                never starts a run on its own (the PR is made by that run)
//   (#343) "Share" in the editor's More menu: disabled (or aria-disabled) until the security review
//                                #466-#470 is done, saying why (mentions the security review)
//   mockup-components-source     in the editor (#343: in the health pill's details), where the screen's
//                                components come from: the project's Storybook ("live components") or the
//                                static kit, saying why
// "No Storybook": the demo project's folder (when it has one) holds no .storybook/ folder and its
// package.json has no storybook dependency or script.

const EXPORT_CONFIRM = /^(export|open the export|continue)\b/i;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slugOf = (e2e, title) => {
  const seeded = e2e.seededMockups?.[title];
  expect(seeded, `the mockup "${title}" was seeded in this scenario`).toBeTruthy();
  return seeded.slug;
};

When('I export only the mockup {string} to the repository, making the kit the official design system', async ({ e2e }, title) => {
  const page = e2e.window;
  await expect(card(page, title)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const open = view(page).getByTestId('mockups-export-repo');
  await expect(open).toHaveAccessibleName(/export to the repository/i);
  await open.click();
  const dialog = page.getByRole('dialog', { name: /export to the repository/i });
  await expect(dialog).toBeVisible({ timeout: LOAD_TIMEOUT });
  // only the chosen mockup: every other mockup's checkbox is cleared
  for (const other of Object.keys(e2e.seededMockups || {})) {
    const box = dialog.getByRole('checkbox', { name: new RegExp(`^${escapeRe(other)}\\b`) });
    await expect(box).toHaveCount(1);
    await box.setChecked(other === title);
  }
  await dialog.getByRole('checkbox', { name: /official design system/i }).check();
  await dialog.getByRole('button', { name: EXPORT_CONFIRM }).first().click();
});

Then('the Start panel opens on the workflow {string} with the mockup {string} and without {string}', async ({ e2e }, file, chosen, left) => {
  const page = e2e.window;
  await expect(page.getByTestId('start-workflow')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(page.getByRole('combobox', { name: 'Workflow', exact: true })).toHaveValue(file);
  const input = startInput(page, 'screens');
  await expect(input).toHaveCount(1);
  await expect(input).toHaveValue(new RegExp(escapeRe(slugOf(e2e, chosen))), { timeout: LOAD_TIMEOUT });
  await expect(input).not.toHaveValue(new RegExp(escapeRe(slugOf(e2e, left))));
});

// #343 every disabled control says why: the reason is the control's tooltip (title), its aria-label, its accessible
// description (aria-describedby / aria-description) or a line of text in it or next to it. A control the
// editor does not show at once is looked for in the More menu (opened, then closed again).
Then('the mockup editor\'s {string} is unavailable and says {string}', async ({ e2e }, label, reason) => {
  const win = mockupWindow(e2e);
  await expect(win.getByTestId('mockup-editor')).toBeVisible({ timeout: LOAD_TIMEOUT });
  let control = editorControl(win.getByTestId('mockup-editor'), label);
  const opened = !(await control.count());
  if (opened) control = editorControl(await openMoreMenu(win), label);
  await expect(control).toBeVisible({ timeout: LOAD_TIMEOUT });
  // disabled, or aria-disabled: either way a click does nothing
  await expect.poll(() => control.evaluate((el) => el.disabled === true || el.getAttribute('aria-disabled') === 'true'), { message: `"${label}" is unavailable` }).toBe(true);
  await expect.poll(() => control.evaluate((el) => {
    const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent || '');
    const around = el.closest('li, [role="none"], [role="group"], .menu-item') || el.parentElement;
    return [el.title, el.getAttribute('aria-label') || '', el.getAttribute('aria-description') || '', ...described, el.textContent, around?.textContent || ''].join(' ');
  }), { message: `"${label}" says why it is unavailable: "${reason}"` }).toMatch(looseText(reason));
  if (opened) await closeMoreMenu(win);
});

Given('the project has no Storybook', async ({ e2e }) => {
  const folder = e2e.project?.folder;
  if (!folder || !fs.existsSync(folder)) return;
  expect(fs.existsSync(path.join(folder, '.storybook')), 'the project has no .storybook folder').toBe(false);
  const pkgFile = path.join(folder, 'package.json');
  if (fs.existsSync(pkgFile)) expect(fs.readFileSync(pkgFile, 'utf8'), 'the project\'s package.json names no Storybook').not.toMatch(/storybook/i);
});

Then('the mockup editor says the screen uses the static kit because the project has no Storybook', async ({ e2e }) => {
  const source = mockupWindow(e2e).getByTestId('mockup-components-source');
  await expect(source).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(source).toContainText(/static kit/i);
  await expect(source).toContainText(/storybook/i);
});

// ---- #189 the kit's components being mapped, #192 a screen being drawn ----------------------------
// The developer adds these data-testids:
//   mockups-kit-loader           on the Mockups screen, the large centred loader shown while the project's
//                                ui-kit-map run is live ("Loading the kit's components…"), with a link
//                                (or a button) "Open run" that opens that run
//   mockups-kit-badge            in the kit's line (mockups-kit), the badge: "Mapping components" while the
//                                ui-kit-map run is live, "Kit ready" once it ended with components
//   mockups-kit-warning          in the kit's line, a tokens-only kit whose ui-kit-map run failed: says the
//                                components could not be mapped, with a "Retry" button
//   mockup-card-drawing          in a gallery card (mockups-card), "Drawing…" while the designer draws it
//   mockup-designer-loader       in the editor window, the loader shown instead of the canvas while the
//                                designer draws the screen ("The designer is drawing <title>…")
// A failed drawing shows "Failed" in its card with a "Try again" button (by role).
// Simulated (CRAFTORIO_SIMULATION_ONLY) the app starts no ui-kit-map or mockup-generate run, so a live run
// is seeded as a run folder of another machine (events.jsonl, owner.json kept fresh, as
// fronts/build/features/steps/resumed-runs.steps.js keepAlive); a screen being drawn carries
// `designer: { runId, startedAt }` in its meta.json. Ending the mapping writes the run's answer as the app
// does (mockups domain applyKitMap), then the run's workflow.finished and summary.json, and stops its
// heartbeat: the screen must follow it without a reload.

// "…" or "...", "'" or "’" in the text the app shows
const looseText = (text) => new RegExp(escapeRe(text).replace(/…/g, '(?:…|\\.\\.\\.)').replace(/'/g, "['’]"), 'i');
const kitLine = (page) => view(page).getByTestId('mockups-kit');
const kitLoader = (page) => view(page).getByTestId('mockups-kit-loader');

let seededRunCount = 0;

// a run folder of the scenario's workspace for the project: live (heartbeat of another machine) or ended
function seedRun(e2e, workflow, inputs, { status = 'running', error = null } = {}) {
  const os = require('os');
  seededRunCount += 1;
  const now = Date.now();
  const iso = (minutesAgo) => new Date(now - minutesAgo * 60e3).toISOString();
  const stamp = iso(5).replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const runId = `${stamp}-0e2e19${String(seededRunCount).padStart(2, '0')}`;
  const dir = path.join(e2e.scratch, 'workspace', 'runs', runId);
  fs.mkdirSync(dir, { recursive: true });
  const allInputs = { project_path: e2e.project?.folder || '', project_id: e2e.project.id, ...inputs };
  const events = [
    { ts: iso(5), type: 'workflow.started', workflow, file: `${workflow}.yaml`, project_id: e2e.project.id, mock: false, inputs: allInputs },
    { ts: iso(5), type: 'step.started', step_id: workflow === 'ui-kit-map' ? 'components' : 'design', step_type: 'agent' },
  ];
  const writeEvents = () => fs.writeFileSync(path.join(dir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: runId, ...e })).join('\n')}\n`);
  const finish = (final, err = null) => {
    const end = new Date().toISOString();
    events.push(
      { ts: end, type: 'step.finished', step_id: events[1].step_id, ...(err ? { error: err } : {}) },
      { ts: end, type: 'workflow.finished', status: final, ...(err ? { error: err } : {}) },
    );
    writeEvents();
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
      run_id: runId, workflow, project_id: e2e.project.id, mock: false, sessions: [], inputs: allInputs,
      status: final, ...(err ? { error: err } : {}), started_at: iso(5), finished_at: end, duration_ms: Date.now() - (now - 5 * 60e3),
    }, null, 2));
  };
  writeEvents();
  if (status !== 'running') {
    finish(status, error);
    return { runId, end: () => {} };
  }
  const owner = { pid: 4242, host: `${os.hostname()}-studio-pc`, role: 'run', started_at: iso(5) };
  let timer = null;
  const beat = () => {
    try { fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ ...owner, heartbeat_at: new Date().toISOString() })); } catch (e) { if (!timer) throw e; clearInterval(timer); }
  };
  beat();
  timer = setInterval(beat, 5000);
  timer.unref?.();
  return {
    runId,
    // the run ends: no more heartbeat, its last events and its summary
    end(final = 'success', err = null) {
      clearInterval(timer);
      fs.rmSync(path.join(dir, 'owner.json'), { force: true });
      finish(final, err);
    },
  };
}

// the kit's machine step done: its tokens, no component yet
function seedTokensOnlyKit(e2e, token) {
  const { commit } = mockups().writeKit(path.join(e2e.scratch, 'workspace'), e2e.project.id, {
    tokensCss: `:root { ${token}: #2563eb; }\n`,
    componentsCss: '',
    kit: { sources: ['src/styles.css'], tokens: [{ name: token, value: '#2563eb', file: 'src/styles.css', line: 1 }], fonts: [], components: [], inferences: [] },
  });
  expect(commit).toBeTruthy();
  e2e.kitToken = token;
}

const kitRunInputs = (e2e) => ({ mockup_dir: mockups().projectDir(path.join(e2e.scratch, 'workspace'), e2e.project.id) });

Given('the project\'s visual kit has the token {string} and its components are being mapped', async ({ e2e }, token) => {
  seedTokensOnlyKit(e2e, token);
  e2e.kitRun = seedRun(e2e, 'ui-kit-map', kitRunInputs(e2e));
});

Given('the project\'s visual kit has the token {string} and the mapping of its components failed', async ({ e2e }, token) => {
  seedTokensOnlyKit(e2e, token);
  seedRun(e2e, 'ui-kit-map', kitRunInputs(e2e), { status: 'failed', error: 'The kit mapper timed out' });
});

Then('the Mockups screen shows the loader {string} with a link to open the run', async ({ e2e }, text) => {
  const page = e2e.window;
  await expect(view(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const loader = kitLoader(page);
  await expect(loader).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(loader).toContainText(looseText(text));
  await expect(loader.getByRole('link', { name: /open run/i }).or(loader.getByRole('button', { name: /open run/i })).first()).toBeVisible();
  // large and centred: it takes most of the screen's width and its centre is the screen's centre
  const box = await loader.boundingBox();
  const area = await view(page).boundingBox();
  expect(box && area, 'the loader and the screen are drawn').toBeTruthy();
  expect(box.width, 'the loader is large').toBeGreaterThanOrEqual(area.width * 0.4);
  expect(Math.abs((box.x + box.width / 2) - (area.x + area.width / 2)), 'the loader is centred').toBeLessThanOrEqual(area.width * 0.1);
});

Then('the kit\'s badge reads {string}', async ({ e2e }, text) => {
  const badge = kitLine(e2e.window).getByTestId('mockups-kit-badge');
  await expect(badge).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(badge).toHaveText(looseText(text), { timeout: LOAD_TIMEOUT });
});

When('the mapping of the kit\'s components ends with the component {string}', async ({ e2e }, component) => {
  expect(e2e.kitRun, 'the kit\'s components are being mapped in this scenario').toBeTruthy();
  const klass = component.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const { commit } = mockups().applyKitMap(path.join(e2e.scratch, 'workspace'), e2e.project.id, {
    components_css: `.${klass} { background: var(${e2e.kitToken}); color: #fff; padding: 8px 16px; border-radius: 6px; }\n`,
    components: [{ name: component, class: klass, source: 'src/Button.jsx:1' }],
    inferences: [],
  });
  expect(commit).toBeTruthy();
  e2e.kitRun.end('success');
});

Then('the Mockups screen no longer shows the kit\'s loader', async ({ e2e }) => {
  await expect(kitLoader(e2e.window)).toHaveCount(0, { timeout: DESIGNER_TIMEOUT });
});

Then('the Mockups screen does not show the kit\'s loader', async ({ e2e }) => {
  await expect(view(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(kitLine(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(kitLoader(e2e.window)).toHaveCount(0);
});

Then('the Mockups screen warns that the kit\'s components could not be mapped and offers {string}', async ({ e2e }, retry) => {
  const page = e2e.window;
  await expect(view(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const warning = kitLine(page).getByTestId('mockups-kit-warning');
  await expect(warning).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(warning).toContainText(/component/i);
  const button = warning.getByRole('button', { name: new RegExp(`^${escapeRe(retry)}\\b`, 'i') });
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(kitLine(page).getByTestId('mockups-kit-badge')).not.toHaveText(/kit ready/i);
});

// a screen with its first draft, marked as being drawn by a designer run (live or failed)
function seedDrawnScreen(e2e, title, status) {
  const workspace = path.join(e2e.scratch, 'workspace');
  // a screen being drawn for the first time has no version yet (the real flow writes only its meta, #192); a failed one keeps its draft
  const { slug } = mockups().createScreen(workspace, e2e.project.id, { title, html: status === 'failed' ? '' : null, source: { kind: 'prompt' } });
  expect(slug).toBeTruthy();
  const run = seedRun(e2e, 'mockup-generate', { mockup_dir: mockups().projectDir(workspace, e2e.project.id), mockup_slug: slug, title, mode: 'generate' },
    status === 'failed' ? { status: 'failed', error: 'The designer stopped: the model answered no html' } : {});
  const file = path.join(mockups().projectDir(workspace, e2e.project.id), 'screens', slug, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, `${JSON.stringify({ ...meta, designer: { runId: run.runId, startedAt: new Date(Date.now() - 5 * 60e3).toISOString() } }, null, 2)}\n`);
  e2e.seededMockups = { ...(e2e.seededMockups || {}), [title]: { slug } };
}

Given('the designer is drawing the mockup {string}', async ({ e2e }, title) => {
  seedDrawnScreen(e2e, title, 'running');
});

Given('the designer failed to draw the mockup {string}', async ({ e2e }, title) => {
  seedDrawnScreen(e2e, title, 'failed');
});

Then('the Mockups gallery card of {string} shows {string}', async ({ e2e }, title, text) => {
  const item = card(e2e.window, title);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  const drawing = item.getByTestId('mockup-card-drawing');
  await expect(drawing).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(drawing).toContainText(looseText(text));
});

Then('the Mockups gallery card of {string} shows {string} with {string}', async ({ e2e }, title, status, action) => {
  const item = card(e2e.window, title);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(item).toContainText(looseText(status), { timeout: LOAD_TIMEOUT });
  const button = item.getByRole('button', { name: new RegExp(`^${escapeRe(action)}\\b`, 'i') });
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
});

Then('the Mockups gallery card of {string} does not show {string}', async ({ e2e }, title, text) => {
  const item = card(e2e.window, title);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(item.getByTestId('mockup-card-drawing')).toHaveCount(0);
  await expect(item).not.toContainText(looseText(text));
});

Then('the mockup editor shows {string} instead of the canvas', async ({ e2e }, text) => {
  const win = mockupWindow(e2e);
  const loader = win.getByTestId('mockup-designer-loader');
  await expect(loader).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(loader).toContainText(looseText(text));
  await expect(win.getByTestId('mockup-canvas')).toBeHidden();
});

Then('the designer chat cannot be written in', async ({ e2e }) => {
  await openDesignerDrawer(mockupWindow(e2e));
  const chat = mockupWindow(e2e).getByTestId('mockup-chat');
  await expect(chat).toBeVisible({ timeout: LOAD_TIMEOUT });
  const fields = chat.getByRole('textbox');
  await expect.poll(() => fields.count(), { timeout: LOAD_TIMEOUT, message: 'the designer chat has its composer' }).toBeGreaterThan(0);
  for (let i = 0, n = await fields.count(); i < n; i += 1) await expect(fields.nth(i)).toBeDisabled();
});

// ---- #194 the designer's provider and model ---------------------------------------------------------
// The New mockup dialog has a provider select and a model select (from window.ChatModels, the provider
// registry); default Claude Code / Fable 5.2 (claude-fable-5-2), recommended for mockups; the estimate
// follows the chosen model; the choice is remembered per project; the editor's chat has the same select,
// on the model the screen was made with. The developer adds these data-testids:
//   mockups-new-provider     in the dialog, the provider <select> (options: the registry's CLIs, their
//                            label e.g. "Claude Code", "Codex CLI"); a CLI not installed is a disabled
//                            <option> whose text or title gives the reason ("not installed")
//   mockups-new-model        in the dialog, the model <select> (option value: the model id, e.g.
//                            claude-fable-5-2; text: its name, e.g. "Fable 5.2")
//   mockups-new-model-hint   in the dialog, the hint naming the recommended model ("Recommended for
//                            mockups: Fable 5.2"), shown whatever is selected
//   mockups-new-estimate     the dialog's estimate (#mockups-new-estimate), naming the chosen model
//   mockups-chat-model       in the editor's chat, the model <select> (same values)
// A machine with a CLI not installed: CRAFTORIO_E2E_CLI_MISSING (packages/engine/domains/machine/simulated-clis.js).

const CLI_IDS = { 'Claude Code': 'claude', 'Codex CLI': 'codex', 'Grok Build': 'grok' };
const cliId = (name) => {
  const id = CLI_IDS[name];
  if (!id) throw new Error(`unknown AI CLI "${name}" (one of ${Object.keys(CLI_IDS).join(', ')})`);
  return id;
};
const newDialog = (page) => page.getByRole('dialog', { name: /new mockup/i });
const providerSelect = (page) => newDialog(page).getByTestId('mockups-new-provider');
const modelSelect = (page) => newDialog(page).getByTestId('mockups-new-model');
// a select's options as { value, label, title, disabled, selected }
const optionsOf = (select) => select.locator('option').evaluateAll((els) => els.map((o) => ({
  value: o.value, label: (o.textContent || '').trim(), title: o.title || '', disabled: o.disabled, selected: o.selected,
})));
// an option is the named one when its value is the name, or its text contains it
const isOption = (o, name) => o.value === name || o.label.toLowerCase().includes(String(name).toLowerCase());
const selectedOf = async (select) => (await optionsOf(select)).find((o) => o.selected) || null;
async function chooseOption(select, name, what) {
  await expect.poll(async () => (await optionsOf(select)).some((o) => isOption(o, name) && !o.disabled),
    { timeout: LOAD_TIMEOUT, message: `the ${what} "${name}" can be chosen` }).toBe(true);
  const option = (await optionsOf(select)).find((o) => isOption(o, name) && !o.disabled);
  await select.selectOption(option.value);
}
async function expectSelected(select, name, what) {
  await expect.poll(async () => {
    const o = await selectedOf(select);
    return !!o && isOption(o, name);
  }, { timeout: LOAD_TIMEOUT, message: `the ${what} "${name}" is selected` }).toBe(true);
}

Given('the app is open on a machine where {string} and {string} are ready and {string} is not installed', async ({ e2e }, first, second, missing) => {
  await e2e.open({ env: { CRAFTORIO_E2E_CLI_READY: `${cliId(first)},${cliId(second)}`, CRAFTORIO_E2E_CLI_MISSING: cliId(missing) } });
});

When('I open the New mockup dialog', async ({ e2e }) => {
  const page = e2e.window;
  await expect(view(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await view(page).getByTestId('mockups-new').click();
  await expect(newDialog(page)).toBeVisible();
});

Then('the New mockup dialog has the provider {string} and the model {string} selected', async ({ e2e }, provider, model) => {
  await expect(newDialog(e2e.window)).toBeVisible();
  await expectSelected(providerSelect(e2e.window), provider, 'provider');
  await expectSelected(modelSelect(e2e.window), model, 'model');
});

Then('the New mockup dialog recommends {string} for mockups', async ({ e2e }, model) => {
  const hint = newDialog(e2e.window).getByTestId('mockups-new-model-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText(/recommended for mockups/i);
  await expect(hint).toContainText(model);
});

Then('the New mockup estimate names {string}', async ({ e2e }, model) => {
  const estimate = newDialog(e2e.window).getByTestId('mockups-new-estimate');
  await expect(estimate).toBeVisible();
  await expect(estimate).toContainText(new RegExp(escapeRe(model), 'i'));
});

Then('the New mockup estimate names {string} and not {string}', async ({ e2e }, model, other) => {
  const estimate = newDialog(e2e.window).getByTestId('mockups-new-estimate');
  await expect(estimate).toBeVisible();
  await expect(estimate).toContainText(new RegExp(escapeRe(model), 'i'));
  await expect(estimate).not.toContainText(new RegExp(escapeRe(other), 'i'));
});

When('I choose the provider {string} and the model {string} in the New mockup dialog', async ({ e2e }, provider, model) => {
  await chooseOption(providerSelect(e2e.window), provider, 'provider');
  await chooseOption(modelSelect(e2e.window), model, 'model');
});

When('I create the mockup {string} from the prompt {string} in the New mockup dialog', async ({ e2e }, title, prompt) => {
  const dialog = newDialog(e2e.window);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: /title/i }).fill(title);
  await dialog.getByRole('textbox', { name: /prompt|describe/i }).fill(prompt);
  await dialog.getByRole('button', { name: /^(create|generate)\b/i }).click();
  await expect(dialog).toBeHidden({ timeout: LOAD_TIMEOUT });
});

Then('the New mockup dialog offers {string} disabled because it is not installed', async ({ e2e }, provider) => {
  const select = providerSelect(e2e.window);
  await expect(select).toBeVisible();
  await expect.poll(async () => {
    const o = (await optionsOf(select)).find((x) => isOption(x, provider));
    return o ? { disabled: o.disabled, reason: /not installed/i.test(`${o.label} ${o.title}`) } : null;
  }, { timeout: LOAD_TIMEOUT, message: `the provider "${provider}" is listed, disabled, with the reason` }).toEqual({ disabled: true, reason: true });
});

Then('the designer chat\'s model is {string}', async ({ e2e }, model) => {
  await openDesignerDrawer(mockupWindow(e2e));
  const select = mockupWindow(e2e).getByTestId('mockup-chat').getByTestId('mockups-chat-model');
  await expect(select).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expectSelected(select, model, 'chat model');
});

// ---- #195 the editor in a browser on the engine server (web mode) -----------------------------------
// The served engine and its browser UI come from features/support/served.js ("the engine is served on
// this machine" / "I open the served UI in the browser", engine-version.steps.js). In a browser the
// editor opens inside the page (no second window, no "opens in the desktop app" toast): a full screen view
// over the shell holding the same editor (mockup-editor, mockup-canvas, mockup-chat), so the editor steps
// above run against it through e2e.mockupWindow = the page. The canvas and the Kit tab's samples are
// served by the engine over HTTP (the served origin), never on mockup://. The designer chat is AgentChat
// (packages/ui-kit/agent-chat.js: agent-chat-input, agent-chat-send, agent-chat-message[data-role]).
// The developer adds these data-testids:
//   mockup-editor-page     the full screen view inside the page that holds the editor (web mode)
//   mockup-editor-close    in it, the "Close" button that returns to the Mockups gallery

const { callEngine } = require('../../../../features/support/engine-api');

const editorPage = (page) => page.getByTestId('mockup-editor-page');
const servedOrigin = (e2e) => {
  expect(e2e.url, 'an engine server runs in this scenario').toBeTruthy();
  return new URL(e2e.url).origin;
};
// an iframe's resolved address (its src property: absolute)
const frameSrc = (frame) => frame.evaluate((el) => el.src || '');

// the project created on the served engine becomes the scenario's project: the seeding steps above
// (createScreen, writeKit) write into the served workspace (<scratch>/workspace) for its id
Given('the served engine\'s project is {string}', async ({ e2e }, name) => {
  const project = await callEngine(e2e, 'projects:create', { name });
  expect(project?.id, `the served engine created the project "${name}"`).toBeTruthy();
  e2e.project = project;
});

When('I open the mockup {string} in the page', async ({ e2e }, title) => {
  const page = e2e.window;
  const item = card(page, title);
  await expect(item).toBeVisible({ timeout: LOAD_TIMEOUT });
  await item.getByTestId('mockups-open').click();
  await expect(editorPage(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
  e2e.mockupWindow = page;
});

Then('the mockup editor fills the page instead of the gallery', async ({ e2e }) => {
  const page = e2e.window;
  const shown = editorPage(page);
  await expect(shown).toBeVisible();
  await expect(shown.getByTestId('mockup-editor')).toBeVisible();
  await expect(shown.getByTestId('mockup-canvas')).toBeVisible();
  // #344 the designer chat is in a drawer, closed by default: the bottom bar's Ask the designer opens it
  await expect(shown.getByTestId('mockups-bottom-bar')).toBeVisible();
  // inside the page: the browser has no other window
  expect(e2e.app.windows().filter((w) => !w.isClosed())).toHaveLength(1);
  // full screen: it covers (almost) the whole viewport, and the gallery is not shown beside it
  const box = await shown.boundingBox();
  const vp = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  expect(box, 'the editor view is drawn').toBeTruthy();
  expect(box.width, 'the editor view is as wide as the page').toBeGreaterThanOrEqual(vp.width * 0.95);
  expect(box.height, 'the editor view is as tall as the page').toBeGreaterThanOrEqual(vp.height * 0.9);
  await expect(view(page).getByTestId('mockups-gallery')).not.toBeInViewport();
});

Then('the mockup\'s canvas shows {string} served by the engine', async ({ e2e }, text) => {
  const canvas = mockupWindow(e2e).getByTestId('mockup-canvas');
  await expect(canvas).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.poll(() => frameSrc(canvas), { timeout: LOAD_TIMEOUT, message: 'the canvas is served by the engine over HTTP' })
    .toMatch(new RegExp(`^${escapeRe(servedOrigin(e2e))}/`));
  await expect(canvas.contentFrame().locator('body')).toContainText(text, { timeout: LOAD_TIMEOUT });
});

When('I send {string} in the designer chat', async ({ e2e }, message) => {
  await openDesignerDrawer(mockupWindow(e2e));
  const chat = mockupWindow(e2e).getByTestId('mockup-chat');
  const input = chat.getByTestId('agent-chat-input');
  await expect(input).toBeEditable({ timeout: LOAD_TIMEOUT });
  await input.fill(message);
  await chat.getByTestId('agent-chat-send').click();
});

Then('the designer chat shows my message {string} and the designer\'s reply to it', async ({ e2e }, message) => {
  const messages = mockupWindow(e2e).getByTestId('mockup-chat').getByTestId('agent-chat-message');
  await expect(messages.and(mockupWindow(e2e).locator('[data-role="user"]')).filter({ hasText: message })).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  // the simulated designer's turn quotes the message ("Simulated designer: noted "<message>"")
  await expect(messages.and(mockupWindow(e2e).locator('[data-role="agent"]')).filter({ hasText: message }).first()).toBeVisible({ timeout: DESIGNER_TIMEOUT });
  await expect(mockupWindow(e2e).getByTestId('mockup-chat').getByTestId('agent-chat-error')).toHaveCount(0);
});

When('I close the mockup editor in the page', async ({ e2e }) => {
  const close = editorPage(e2e.window).getByTestId('mockup-editor-close');
  await expect(close).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(close).toHaveAccessibleName(/close/i);
  await close.click();
});

Then('the page shows no mockup editor', async ({ e2e }) => {
  await expect(editorPage(e2e.window)).toHaveCount(0, { timeout: LOAD_TIMEOUT });
  await expect(view(e2e.window)).toBeVisible();
  await expect(e2e.window.getByTestId('mockup-editor').filter({ visible: true })).toHaveCount(0);
});

Then('the Kit tab\'s sample of {string} is served by the engine and shows the component', async ({ e2e }, component) => {
  const sample = kitPanel(e2e.window).getByTestId('mockups-kit-component').filter({ hasText: component }).getByTestId('mockups-kit-preview');
  await expect(sample).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.poll(() => frameSrc(sample), { timeout: LOAD_TIMEOUT, message: 'the sample is served by the engine over HTTP' })
    .toMatch(new RegExp(`^${escapeRe(servedOrigin(e2e))}/`));
  // not blank: the kit's component (its class from the kit) is drawn in the sample, with a size
  const klass = component.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const drawn = sample.contentFrame().locator(`.${klass}`).first();
  await expect(drawn).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect.poll(async () => ((await drawn.boundingBox())?.width || 0), { message: 'the component is drawn with a size' }).toBeGreaterThan(0);
});

// ---- #343 the editor: canvas first, floating toolbar, slim header, bottom bar, More menu, Focus -------------
// The developer adds these data-testids (in the editor, mockup-editor):
//   mockups-header        the slim header: only the mockup's name in full (a heading, never cut), its variant
//                         (mockup-variant-current, which opens the variants and New variant), its version
//                         ("v<n> · <commit>") and the health pill
//   mockups-health-pill   in the header, one button saying the problems in words ("1 problem", "No problems");
//                         it opens the lint / axe / Storybook details (mockup-components-source among them)
//   mockups-canvas        the canvas area (the stage, #mockup-stage) around the screen (mockup-canvas, the iframe at the device's real
//                         width: Desktop 1440, Tablet 768, Phone 390, scaled by a CSS transform); at 100% it
//                         scrolls / pans inside itself on a drag, the window never scrolls sideways
//   mockups-toolbar       floating over the canvas (#360 as the frozen frame Ca): the labelled segment Draw |
//                         Interact (aria-pressed), the labelled device sizes (mockup-frames), the zoom and
//                         Focus; buttons with an icon whose tooltip (title, aria-keyshortcuts or description)
//                         names their shortcut ("Focus (F)")
//   mockups-zoom-label    in the toolbar between Zoom out and Zoom in, the zoom: "Fit · <n>%" by default; a
//                         button opening mockups-zoom-menu (Fit, 100%, 50%; never loose on the toolbar)
//   mockups-bottom-bar    left: Ask the designer, Versions (Compare inside), Kit, More (icon buttons); right:
//                         the one filled next step
//   mockups-next-step     in the bottom bar, the next step (see EDITOR_ACTIONS), never repeated elsewhere
//   mockups-more-menu     the menu the bottom bar's More opens: Export .zip, Attach to a Discovery card, the
//                         linked document's line (when linked), Prepare issues (disabled: "Freeze a version
//                         first"), Share (disabled: waits for the security review), Delete this screen
//   mockups-focus-exit    in Focus mode (F; Esc leaves) the small "Leave focus" chip, the only thing shown
//                         besides the canvas

// a control by the start of its accessible name ("Fit" matches "Fit · 63%"), visible
const nameRe = (label) => new RegExp(`^\\s*${escapeRe(label)}(?!\\w)`, 'i');
function controlIn(scope, label, { except } = {}) {
  const name = nameRe(label);
  let found = scope.getByRole('button', { name })
    .or(scope.getByRole('menuitem', { name }))
    .or(scope.getByRole('menuitemradio', { name }))
    .or(scope.getByRole('option', { name }))
    .or(scope.getByRole('radio', { name }));
  if (except) found = found.and(scope.locator(`:not([data-testid="${except}"])`));
  return found.filter({ visible: true }).first();
}
const editorControl = controlIn;
function bottomBarButton(win, label) {
  return controlIn(win.getByTestId('mockups-bottom-bar'), label);
}
async function openMoreMenu(win) {
  const menu = win.getByTestId('mockups-more-menu');
  if (!(await menu.isVisible())) await bottomBarButton(win, 'More').click();
  await expect(menu).toBeVisible({ timeout: LOAD_TIMEOUT });
  return menu;
}
async function closeMoreMenu(win) {
  const menu = win.getByTestId('mockups-more-menu');
  if (await menu.isVisible()) await bottomBarButton(win, 'More').click();
  await expect(menu).toBeHidden();
}
// the window itself never scrolls sideways
const windowScrollsSideways = (win) => win.evaluate(() => {
  const root = document.scrollingElement || document.documentElement;
  return root.scrollWidth > window.innerWidth + 1 || window.scrollX !== 0;
});
// where the screen sits on the canvas: the canvas area's scroll and the screen's drawn box
async function canvasPosition(win) {
  const area = win.getByTestId('mockups-canvas');
  const scroll = await area.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
  const box = await area.getByTestId('mockup-canvas').boundingBox();
  return { ...scroll, x: Math.round(box?.x || 0), y: Math.round(box?.y || 0) };
}
const MOVED_CONTROLS = /^\s*(compare|new variant|review this screen|freeze|prepare issues|start a development run|share|interact|draw|focus|export)/i;

Then('the mockup editor shows the slim header with only {string}, its variant, its version and its health pill, the toolbar and the bottom bar', async ({ e2e }, title) => {
  const win = mockupWindow(e2e);
  const header = win.getByTestId('mockups-header');
  await expect(header).toBeVisible({ timeout: LOAD_TIMEOUT });
  // the name in full, never cut
  const name = header.getByRole('heading', { name: title });
  await expect(name).toBeVisible({ timeout: LOAD_TIMEOUT });
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `the name "${title}" is shown in full`).toBe(true);
  await expect(header.getByTestId('mockup-variant-current')).toBeVisible();
  await expect(header).toContainText(/\bv\d+\b/);
  const pill = header.getByTestId('mockups-health-pill');
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText(/\b(no|\d+)\s+problems?\b/i, { timeout: LOAD_TIMEOUT });
  // nothing else of the old two-row header up there
  for (const testId of ['mockups-toolbar', 'mockups-bottom-bar', 'mockups-next-step', 'mockup-frames', 'mockup-compare-open']) {
    await expect(header.getByTestId(testId), `the header holds no ${testId}`).toHaveCount(0);
  }
  await expect(header.getByRole('button', { name: MOVED_CONTROLS }).filter({ visible: true })).toHaveCount(0);
  // the toolbar floats over the canvas
  const toolbar = win.getByTestId('mockups-toolbar');
  await expect(toolbar).toBeVisible();
  const t = await toolbar.boundingBox();
  const c = await win.getByTestId('mockups-canvas').boundingBox();
  expect(t && c, 'the toolbar and the canvas are drawn').toBeTruthy();
  expect(t.x >= c.x - 1 && t.y >= c.y - 1 && t.x + t.width <= c.x + c.width + 1 && t.y + t.height <= c.y + c.height + 1, 'the toolbar floats over the canvas').toBe(true);
  await expect(win.getByTestId('mockups-bottom-bar')).toBeVisible();
  await expect(win.getByTestId('mockups-focus-exit').filter({ visible: true })).toHaveCount(0);
});

// a place of the editor holding controls (#344: the selection bar, the designer drawer, the versions strip)
const EDITOR_PLACES = {
  toolbar: async (win) => win.getByTestId('mockups-toolbar'),
  'bottom bar': async (win) => win.getByTestId('mockups-bottom-bar'),
  'More menu': (win) => openMoreMenu(win),
  'selection bar': async (win) => win.getByTestId('mockups-selection-bar'),
  'designer drawer': async (win) => win.getByTestId('mockups-designer-drawer'),
  'versions strip': async (win) => win.getByTestId('mockups-versions-strip'),
  // #345 the Kit drawer the bottom bar's Kit opens (design frame Cj)
  'Kit drawer': async (win) => win.getByTestId('mockups-kit-drawer'),
};
async function editorPlace(win, place) {
  expect(Boolean(EDITOR_PLACES[place]), `the mockup editor has a "${place}" (one of ${Object.keys(EDITOR_PLACES).join(', ')})`).toBe(true);
  await expect(win.getByTestId('mockup-editor')).toBeVisible({ timeout: LOAD_TIMEOUT });
  const scope = await EDITOR_PLACES[place](win);
  await expect(scope).toBeVisible({ timeout: LOAD_TIMEOUT });
  return scope;
}

Then('the mockup editor\'s {string} offers {string}', async ({ e2e }, place, list) => {
  const win = mockupWindow(e2e);
  const scope = await editorPlace(win, place);
  for (const label of list.split(',').map((s) => s.trim()).filter(Boolean)) {
    const control = controlIn(scope, label);
    await expect(control, `the ${place} offers "${label}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
    // an icon on every button
    expect(await control.evaluate((el) => !!el.querySelector('svg, img, [data-icon], .icon, [class*="icon"]')), `"${label}" has an icon`).toBe(true);
  }
  if (place === 'More menu') await closeMoreMenu(win);
});

Then('the mockup editor\'s tooltip of {string} names the shortcut {string}', async ({ e2e }, label, key) => {
  const control = controlIn(mockupWindow(e2e).getByTestId('mockups-toolbar'), label);
  await expect(control).toBeVisible({ timeout: LOAD_TIMEOUT });
  const tip = await control.evaluate((el) => {
    const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent || '');
    return [el.title, el.getAttribute('aria-keyshortcuts') || '', el.getAttribute('aria-description') || '', el.dataset.tooltip || '', ...described].join(' ');
  });
  expect(tip, `the tooltip of "${label}" names the shortcut "${key}"`).toMatch(new RegExp(`(^|[^\\w])${escapeRe(key)}([^\\w]|$)`));
});

Then('the mockup is shown whole inside the canvas, scaled to fit', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  const area = win.getByTestId('mockups-canvas');
  const screen = area.getByTestId('mockup-canvas');
  await expect(screen).toBeVisible({ timeout: LOAD_TIMEOUT });
  const label = win.getByTestId('mockups-zoom-label');
  await expect(label).toHaveText(/^\s*fit\b.*\d+\s*%/i, { timeout: LOAD_TIMEOUT });
  await expect.poll(async () => {
    const a = await area.boundingBox();
    const s = await screen.boundingBox();
    const real = await screen.evaluate((el) => el.offsetWidth);
    if (!a || !s || !real) return 'not drawn';
    if (s.x < a.x - 1 || s.y < a.y - 1 || s.x + s.width > a.x + a.width + 1 || s.y + s.height > a.y + a.height + 1) return 'cut by the canvas';
    if (await area.evaluate((el) => el.scrollWidth > el.clientWidth + 1)) return 'the canvas scrolls sideways';
    // the label's percentage is the scale the screen is drawn at
    const shown = Number(((await label.innerText()).match(/(\d+)\s*%/) || [])[1]);
    return Math.abs(shown - Math.round((s.width / real) * 100)) <= 1 ? 'whole' : `drawn at ${Math.round((s.width / real) * 100)}%, the label says ${shown}%`;
  }, { timeout: LOAD_TIMEOUT, message: 'the whole screen fits in the canvas at the zoom the label says' }).toBe('whole');
  expect(await windowScrollsSideways(win), 'the window does not scroll sideways').toBe(false);
});

When('I set the mockup\'s zoom to {string}', async ({ e2e }, level) => {
  const win = mockupWindow(e2e);
  const toolbar = win.getByTestId('mockups-toolbar');
  await expect(toolbar).toBeVisible({ timeout: LOAD_TIMEOUT });
  const label = win.getByTestId('mockups-zoom-label');
  const menu = win.getByTestId('mockups-zoom-menu');
  // #360 one zoom group "− Fit · N% +": the levels are never loose on the toolbar, they are in the menu the
  // zoom's value opens, which closes once one is chosen
  const except = 'mockups-zoom-label';
  await expect(controlIn(toolbar, level, { except }), `"${level}" is not loose on the toolbar`).toHaveCount(0);
  await label.click();
  await expect(label).toHaveAttribute('aria-expanded', 'true');
  const option = controlIn(menu, level);
  await expect(option, `the zoom menu offers "${level}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  await option.click();
  await expect(menu).toBeHidden();
  if (/^fit$/i.test(level)) await expect(label).toHaveText(/^\s*fit\b/i, { timeout: LOAD_TIMEOUT });
  else if (/^\d+%$/.test(level)) await expect(label).toHaveText(new RegExp(`^\\s*${level.replace('%', '\\s*%')}\\s*$`), { timeout: LOAD_TIMEOUT });
});

// #360 Draw | Interact is one segment: the chosen one pressed, the other not
Then('the mockup editor\'s toolbar shows {string} pressed and {string} not', async ({ e2e }, on, off) => {
  const toolbar = mockupWindow(e2e).getByTestId('mockups-toolbar');
  await expect(controlIn(toolbar, on)).toHaveAttribute('aria-pressed', 'true', { timeout: LOAD_TIMEOUT });
  await expect(controlIn(toolbar, off)).toHaveAttribute('aria-pressed', 'false');
});

// #360 the visual scenarios' opening at a window size of their own (the frozen frames are 1440x900)
Given('the app is open in the {word} theme in a {int}x{int} window', async ({ e2e }, theme, w, h) => {
  await e2e.open({ theme, size: `${w}x${h}`, now: VISUAL_NOW });
});

// modelled on "the board looks like the baseline" (backlog.steps.js): the config's toHaveScreenshot
Then('the mockup editor\'s {string} looks like the baseline {string}', async ({ e2e }, place, name) => {
  const scope = await editorPlace(mockupWindow(e2e), place);
  await expect(mockupWindow(e2e).getByTestId('mockups-zoom-label')).toHaveText(/\d+\s*%/, { timeout: LOAD_TIMEOUT });
  await fitToBaseline(scope, name);
  await expect(scope).toHaveScreenshot(name);
});

When('I drag the mockup\'s canvas sideways', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  const area = win.getByTestId('mockups-canvas');
  await expect(area).toBeVisible({ timeout: LOAD_TIMEOUT });
  const box = await area.boundingBox();
  expect(box, 'the canvas is drawn').toBeTruthy();
  e2e.canvasBefore = await canvasPosition(win);
  // #343 review: the drag starts over the screen itself (its iframe), where a person grabs it, inside the canvas
  const screen = await win.getByTestId('mockup-canvas').boundingBox();
  expect(screen, 'the screen is drawn').toBeTruthy();
  const left = Math.max(box.x, screen.x);
  const top = Math.max(box.y, screen.y);
  const right = Math.min(box.x + box.width, screen.x + screen.width);
  const bottom = Math.min(box.y + box.height, screen.y + screen.height);
  expect(right > left && bottom > top, 'part of the screen is visible in the canvas').toBe(true);
  const x = (left + right) / 2;
  const y = (top + bottom) / 2;
  await win.mouse.move(x, y);
  await win.mouse.down();
  await win.mouse.move(x - Math.min(300, box.width / 3), y - Math.min(100, box.height / 4), { steps: 10 });
  await win.mouse.up();
});

Then('the mockup\'s canvas has panned inside itself and the window does not scroll sideways', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  const before = e2e.canvasBefore;
  expect(before, 'the canvas was dragged in this scenario').toBeTruthy();
  await expect.poll(async () => {
    const now = await canvasPosition(win);
    return now.left !== before.left || now.top !== before.top || now.x !== before.x || now.y !== before.y;
  }, { timeout: LOAD_TIMEOUT, message: 'the screen moved inside the canvas' }).toBe(true);
  expect(await windowScrollsSideways(win), 'the window does not scroll sideways').toBe(false);
});

When('I press {string} in the mockup editor', async ({ e2e }, key) => {
  const win = mockupWindow(e2e);
  await expect(win.getByTestId('mockup-editor')).toBeVisible({ timeout: LOAD_TIMEOUT });
  // the key goes to the editor, not to the screen's iframe or a field that had the focus
  await win.evaluate(() => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  await win.keyboard.press(key);
});

Then('the mockup editor shows only the canvas and {string}', async ({ e2e }, label) => {
  const win = mockupWindow(e2e);
  const chip = win.getByTestId('mockups-focus-exit');
  await expect(chip).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(chip).toHaveAccessibleName(nameRe(label));
  await expect(win.getByTestId('mockup-canvas')).toBeVisible();
  for (const testId of ['mockups-header', 'mockups-toolbar', 'mockups-bottom-bar', 'mockup-chat']) {
    await expect(win.getByTestId(testId), `Focus hides ${testId}`).toBeHidden();
  }
  // a small chip
  const box = await chip.boundingBox();
  const vw = await win.evaluate(() => window.innerWidth);
  expect(box && box.width <= vw * 0.25, 'the chip is small').toBe(true);
});

When('I open the mockup editor\'s health pill', async ({ e2e }) => {
  const pill = mockupWindow(e2e).getByTestId('mockups-header').getByTestId('mockups-health-pill');
  await expect(pill).toBeVisible({ timeout: LOAD_TIMEOUT });
  await pill.click();
  await expect(pill).not.toHaveAttribute('aria-expanded', 'false');
});

Then('the mockup editor\'s next step is {string}', async ({ e2e }, label) => {
  const win = mockupWindow(e2e);
  const bar = win.getByTestId('mockups-bottom-bar');
  await expect(bar).toBeVisible({ timeout: LOAD_TIMEOUT });
  const step = bar.getByTestId('mockups-next-step');
  await expect(step).toHaveCount(1);
  // the step before it may still be running (the review answers in the chat)
  await expect(step).toHaveAccessibleName(nameRe(label), { timeout: REVIEW_TIMEOUT });
  await expect(step).toBeEnabled();
  // the one filled button of the bar, and never repeated elsewhere in the editor
  expect(await bar.evaluate((el) => [...el.querySelectorAll('button.primary, [role="button"].primary')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.testid)), 'the next step is the one filled button').toEqual(['mockups-next-step']);
  await expect(win.getByRole('button', { name: nameRe(label) }).filter({ visible: true })).toHaveCount(1);
});

// ---- #344 the designer as a drawer: its moments (drawing, failed), its queue, the versions strip ----------------
// The developer adds these data-testids (in the editor, mockup-editor):
//   mockups-designer-drawer   the designer's bottom drawer (right above the bottom bar, the editor's width), closed
//                             by default; opened by the bottom bar's "Ask the designer" (aria-expanded on it) or by
//                             the selection bar's; it holds the designer chat (mockup-chat) and a "Close" button
//   mockups-designer-cost     in the drawer, the discreet cost line: each turn's estimate and this mockup's total so
//                             far (mockups.chat_cost: "Each turn $0.05–$0.45 · this mockup so far $0.82"); no cost
//                             in the header any more
//   mockups-designer-moment   in the drawer, the moment line (role=status; role=alert when failed): "Drawing v<n> ·
//                             <elapsed> · usually takes ~<usual>" while a turn draws; after a failed turn what failed
//                             in words ("The designer could not draw v<n>: <the error>. v<n-1> stays on the canvas.")
//   mockups-designer-queue    in the drawer, the requests sent while the designer draws ("In the queue · 2 requests",
//                             one row each with a remove button); they go to the designer together, in one turn, once
//                             the version on its way is drawn: on their own, or by the bottom bar's next step "Send 2
//                             requests…" (design frame Cd). The chat (agent-chat-input / agent-chat-send) stays
//                             writable while the designer draws: sending then queues
//   mockups-version-chip      on the canvas (inside mockups-canvas), the version chip: "v<n> on its way · you are
//                             seeing v<n-1>" while the designer draws (the canvas keeps the previous version, no
//                             loader), "v<n> failed · v<n-1> kept" after a failed turn
//   mockups-selection-bar     the floating bar a clicked element shows: Ask the designer, Link to a screen, Promote to
//                             the kit (icon buttons); clicking an element no longer opens the drawer on its own
//   mockups-versions-strip    the bottom drawer the bottom bar's Versions opens (right above the bottom bar, the
//                             editor's width; the side panel's mockups-versions-panel is gone): the versions (and
//                             variants) as a row of cards, mockups-version each ("v2 current", "v1" with Restore),
//                             and Compare (mockup-compare-open, a toggle: aria-pressed, "Close compare" while on)
// After a failed turn the bottom bar's next step is "Try again" (mockups-next-step), never a second button.
// E2E HOOKS THE DEVELOPER MUST ADD, read only when CRAFTORIO_SIMULATION_ONLY=1, in the simulated designer turn
// (packages/engine/fronts/plan/domains/mockup-designer.js simulatedTurn / designerTurn):
//   CRAFTORIO_E2E_DESIGNER_DELAY_MS=<ms>  each simulated designer turn waits that long before it answers
//   CRAFTORIO_E2E_DESIGNER_FAIL=<n>       the first <n> simulated designer turns of the app's life throw "The
//                                         simulated designer failed (e2e): the model answered no html"; the turns
//                                         after them answer as usual (so Try again draws the version)

const drawer = (win) => win.getByTestId('mockups-designer-drawer');
const moment = (win) => drawer(win).getByTestId('mockups-designer-moment');
const versionChip = (win) => win.getByTestId('mockups-canvas').getByTestId('mockups-version-chip');

// the drawer open, through the bottom bar's Ask the designer when it is closed (the chat lives in it)
async function openDesignerDrawer(win) {
  await expect(win.getByTestId('mockup-editor')).toBeVisible({ timeout: LOAD_TIMEOUT });
  if (await win.getByTestId('mockup-chat').isVisible()) return;
  await bottomBarButton(win, 'Ask the designer').click();
  await expect(drawer(win)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(drawer(win).getByTestId('mockup-chat')).toBeVisible();
}

// the version the header shows ("v2 · 9dd465c")
const headerVersion = (win, n) => expect(win.getByTestId('mockups-header')).toContainText(new RegExp(`\\bv${n}\\b`), { timeout: DESIGNER_TIMEOUT });

// a bottom drawer: right above the bottom bar, as wide as most of the editor
async function expectBottomDrawer(win, box, what) {
  const d = await box.boundingBox();
  const bar = await win.getByTestId('mockups-bottom-bar').boundingBox();
  const vw = await win.evaluate(() => window.innerWidth);
  expect(d && bar, `the ${what} and the bottom bar are drawn`).toBeTruthy();
  expect(d.y + d.height, `the ${what} sits right above the bottom bar`).toBeLessThanOrEqual(bar.y + 2);
  expect(d.width, `the ${what} spans the editor`).toBeGreaterThanOrEqual(vw * 0.6);
}

Given('the app is open with a designer that takes {int} seconds per turn', async ({ e2e }, seconds) => {
  await e2e.open({ env: { CRAFTORIO_E2E_DESIGNER_DELAY_MS: String(seconds * 1000) } });
});

Given('the app is open with a designer whose first turn fails', async ({ e2e }) => {
  await e2e.open({ env: { CRAFTORIO_E2E_DESIGNER_FAIL: '1' } });
});

When('I choose {string} in the mockup editor\'s {string}', async ({ e2e }, label, place) => {
  const scope = await editorPlace(mockupWindow(e2e), place);
  const control = controlIn(scope, label);
  await expect(control, `the ${place} offers "${label}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(control).toBeEnabled();
  await control.click();
});

Then('the designer drawer is closed', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  await expect(win.getByTestId('mockup-editor')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(drawer(win)).toBeHidden({ timeout: LOAD_TIMEOUT });
  await expect(win.getByTestId('mockup-chat')).toBeHidden();
  await expect(bottomBarButton(win, 'Ask the designer')).toHaveAttribute('aria-expanded', 'false');
});

Then('the designer drawer is open and shows the cost of each turn and of this mockup so far', async ({ e2e }) => {
  const win = mockupWindow(e2e);
  const box = drawer(win);
  await expect(box).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(box.getByTestId('mockup-chat')).toBeVisible();
  await expect(bottomBarButton(win, 'Ask the designer')).toHaveAttribute('aria-expanded', 'true');
  await expectBottomDrawer(win, box, 'designer drawer');
  // the cost, discreetly in the drawer: a turn's estimate and the mockup's total so far, not in the header
  const cost = box.getByTestId('mockups-designer-cost');
  await expect(cost).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(cost).toContainText(/each turn/i);
  await expect(cost).toContainText(/so far/i);
  await expect(cost).toContainText(/\$\s?\d/);
  await expect(win.getByTestId('mockups-header')).not.toContainText(/so far|\$\s?\d/i);
});

// review of #344: the mockup's chat has no measured turn yet, so the usual time is unknown and left out (the task:
// "usual left out when unknown"); never an assumed time
Then('the designer drawer says {string} and how long it has taken, with no usual time before a turn is measured', async ({ e2e }, text) => {
  const line = moment(mockupWindow(e2e));
  await expect(line).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(line).toContainText(looseText(text), { timeout: LOAD_TIMEOUT });
  await expect(line).toContainText(/\b\d+:\d{2}\b/);
  await expect(line).not.toContainText(/usually takes/i);
});

Then('the mockup\'s canvas still shows v{int} with the chip {string}', async ({ e2e }, n, text) => {
  const win = mockupWindow(e2e);
  // the previous version stays on the canvas: no loader in its place
  await expect(win.getByTestId('mockup-canvas')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(win.getByTestId('mockup-designer-loader')).toBeHidden();
  // #345 nothing covers the canvas and its chip (toBeVisible does not see an occluding card): no kit empty state
  await expect(win.getByTestId('mockups-kit-empty')).toBeHidden({ timeout: LOAD_TIMEOUT });
  const chip = versionChip(win);
  await expect(chip).toBeVisible({ timeout: DESIGNER_TIMEOUT });
  await expect(chip).toContainText(looseText(text));
  // the chip is the element on top at its own centre
  expect(await chip.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  }), 'the chip is not covered').toBe(true);
  await headerVersion(win, n);
});

Then('the designer drawer\'s queue holds {string} and {string}', async ({ e2e }, first, second) => {
  const queue = drawer(mockupWindow(e2e)).getByTestId('mockups-designer-queue');
  await expect(queue).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(queue).toContainText(/queue/i);
  await expect(queue).toContainText(first);
  await expect(queue).toContainText(second);
});

Then('the mockup editor shows v{int} on the canvas', async ({ e2e }, n) => {
  const win = mockupWindow(e2e);
  await headerVersion(win, n);
  await expect(win.getByTestId('mockup-canvas')).toBeVisible();
  await expect(win.getByTestId('mockup-designer-loader')).toBeHidden();
  // no chip saying this version is still on its way or failed (the next one may already be on its way)
  const chips = versionChip(win).filter({ hasText: new RegExp(`\\bv${n}\\s+(on its way|failed)`, 'i') });
  await expect(chips).toHaveCount(0, { timeout: LOAD_TIMEOUT });
});

Then('the designer gets {string} and {string} together in one request', async ({ e2e }, first, second) => {
  const win = mockupWindow(e2e);
  // the queue goes on its own, or by the next step that sends it (design frame Cd: "Send 2 requests…")
  const send = win.getByTestId('mockups-bottom-bar').getByTestId('mockups-next-step').filter({ hasText: /^\s*send\b.*\b(queue|requests?)\b/i });
  await expect.poll(async () => (await send.isVisible()) || (await drawer(win).getByTestId('mockups-designer-queue').isHidden()),
    { timeout: DESIGNER_TIMEOUT, message: 'the queue is sent, or offered to send' }).toBe(true);
  if (await send.isVisible()) await send.click();
  // one turn: the simulated designer's one reply quotes both requests ("Simulated designer: noted "…"")
  const replies = win.getByTestId('mockup-chat').getByTestId('agent-chat-message').and(win.locator('[data-role="agent"]'));
  await expect(replies.filter({ hasText: first }).filter({ hasText: second })).toHaveCount(1, { timeout: DESIGNER_TIMEOUT });
  await expect(drawer(win).getByTestId('mockups-designer-queue')).toBeHidden({ timeout: DESIGNER_TIMEOUT });
});

Then('the designer drawer says the designer could not draw v{int} and why', async ({ e2e }, n) => {
  const line = moment(mockupWindow(e2e));
  await expect(line).toBeVisible({ timeout: DESIGNER_TIMEOUT });
  await expect(line).toContainText(new RegExp(`could not draw v${n}\\b`, 'i'), { timeout: DESIGNER_TIMEOUT });
  // in words: the error of the simulated turn (CRAFTORIO_E2E_DESIGNER_FAIL), and the version kept
  await expect(line).toContainText(/simulated designer failed/i);
  await expect(line).toContainText(new RegExp(`\\bv${n - 1}\\b`));
});

Then('the mockup editor shows the versions strip at the bottom with {string} and {string}', async ({ e2e }, newer, older) => {
  const win = mockupWindow(e2e);
  const strip = win.getByTestId('mockups-versions-strip');
  await expect(strip).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expectBottomDrawer(win, strip, 'versions strip');
  // its versions side by side, in a row
  const versionCard = (label) => strip.getByTestId('mockups-version').filter({ has: win.locator('strong').filter({ hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*$`) }) }).first();
  await expect(versionCard(newer)).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(versionCard(older)).toBeVisible();
  const a = await versionCard(newer).boundingBox();
  const b = await versionCard(older).boundingBox();
  expect(a && b, 'both versions are drawn').toBeTruthy();
  expect(Math.abs(a.y - b.y), 'the versions are side by side in a row').toBeLessThan(Math.max(a.height, b.height) / 2);
});

// ---- #345 the UI kit inside the screen: required to freeze, not to draw --------------------------------------
// Design frames Ci (a project without a kit) and Cj (the Kit drawer), craftorio-docs
// assets/issues/mockups-redesign/. The developer adds these data-testids:
//   (Mockups screen) mockups-empty keeps the project without a kit: its one filled button (class primary) is the
//                         next step "Build the project's UI kit" (mockups-build-kit, with an icon) after the kit's
//                         estimate; a secondary button "Draw a draft without a kit" (with an icon, not filled; it
//                         opens the New mockup dialog) with, next to it (its parent's text, title or
//                         aria-describedby), "The draft cannot be frozen until the kit exists."
//   mockups-kit-moments   on the Mockups screen while the kit builds: the building card, its title with the elapsed
//                         time ("Building the project's UI kit · 0:05", ticking), the usual duration ("Usually takes
//                         ~3 min") and the moments in order: Reading the code · Building the components · Checking
//                         lint and axe
//   (editor) a mockup of a project without a kit is a draft: the canvas' chip (mockups-version-chip) reads "Draft · no
//                         kit"; the bottom bar's next step (mockups-next-step) is "Build the project's UI kit" with the
//                         hint "Draft without a kit · build the UI kit before freezing"; Freeze is never offered
//   mockups-kit-drawer    the bottom drawer the bottom bar's Kit opens (right above the bottom bar, the editor's
//                         width): "UI kit in this mockup", "Click a component to see where it shows on the canvas"
//   mockups-kit-used      in the drawer, one per kit component this mockup uses: a button (aria-pressed) with the
//                         component's name and its count of uses in this mockup; choosing it outlines its uses on the
//                         canvas (an outline or a box-shadow on each element, inside the canvas' iframe)
//   mockups-kit-new       in the drawer, one row per component new in this mockup (an element whose data-kit the kit
//                         does not hold): its name, its count and a "Promote to the kit" button with an icon
//   mockups-health-details the health pill's details (opened by mockups-health-pill): the kit's lint, axe and
//                         Storybook (mockup-components-source among them)
// E2E HOOK THE DEVELOPER MUST ADD, read only when CRAFTORIO_SIMULATION_ONLY=1, in the simulated kit build (the
// mockups:build-kit channel, packages/engine/fronts/plan/channels/mockups.js / domains/mockups.js):
//   CRAFTORIO_E2E_KIT_DELAY_MS=<ms>  the simulated kit build walks its moments over that long before it writes the kit

const kitDrawer = (win) => win.getByTestId('mockups-kit-drawer');
const FILLED = 'button.primary, [role="button"].primary';
const hasIcon = (control) => control.evaluate((el) => !!el.querySelector('svg, img, [data-icon], .icon, [class*="icon"]'));
// an element's own words and the words next to it: its title, its accessible description, its parent's text
const textAround = (control) => control.evaluate((el) => {
  const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent || '');
  return [el.title, el.getAttribute('aria-description') || '', ...described, el.parentElement?.textContent || ''].join(' ');
});
// an element drawn with an outline (or a ring as a box-shadow) inside the canvas' iframe
const outlined = (el) => el.evaluate((node) => {
  const s = getComputedStyle(node);
  return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (!!s.boxShadow && s.boxShadow !== 'none');
});
const kitAttr = (name) => `[data-kit="${String(name).replace(/["\\]/g, '\\$&')}"]`;

Given('the app is open with a UI kit that takes {int} seconds to build', async ({ e2e }, seconds) => {
  await e2e.open({ env: { CRAFTORIO_E2E_KIT_DELAY_MS: String(seconds * 1000) } });
});

Then('the Mockups screen\'s next step is {string}, and {string} says the draft cannot be frozen until the kit exists', async ({ e2e }, label, draft) => {
  const empty = view(e2e.window).getByTestId('mockups-empty');
  await expect(empty).toBeVisible({ timeout: LOAD_TIMEOUT });
  const next = empty.getByTestId('mockups-build-kit');
  await expect(next).toBeVisible();
  await expect(next).toHaveAccessibleName(nameRe(label));
  await expect(next).toBeEnabled();
  expect(await hasIcon(next), `"${label}" has an icon`).toBe(true);
  // the one filled button of the empty state
  expect(await empty.evaluate((el, sel) => [...el.querySelectorAll(sel)].filter((b) => b.offsetParent !== null).map((b) => b.dataset.testid), FILLED), 'the next step is the one filled button').toEqual(['mockups-build-kit']);
  const other = controlIn(empty, draft);
  await expect(other, `the empty state offers "${draft}"`).toBeVisible();
  await expect(other).toBeEnabled();
  expect(await hasIcon(other), `"${draft}" has an icon`).toBe(true);
  expect(await textAround(other), `"${draft}" says the draft cannot be frozen until the kit exists`).toMatch(/can(?:not|['’]t) be frozen until the (?:UI )?kit exists/i);
});

When('I choose {string} on the Mockups screen', async ({ e2e }, label) => {
  await expect(view(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
  const control = controlIn(view(e2e.window), label);
  await expect(control, `the Mockups screen offers "${label}"`).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(control).toBeEnabled();
  await control.click();
});

Then('the Mockups screen shows the kit\'s moments {string} with the elapsed time and the usual duration', async ({ e2e }, list) => {
  const card = view(e2e.window).getByTestId('mockups-kit-moments');
  await expect(card).toBeVisible({ timeout: LOAD_TIMEOUT });
  const names = list.split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of names) await expect(card).toContainText(looseText(name));
  // in their order
  const text = await card.innerText();
  const at = names.map((name) => text.search(looseText(name)));
  expect(at, `the moments read in the order ${names.join(' · ')}`).toEqual([...at].sort((a, b) => a - b));
  // the usual duration, then the elapsed time apart from it, ticking
  expect(text).toMatch(/usually takes\s*~?\s*\d+\s*(?:min|s)\b/i);
  const elapsed = (t) => (t.replace(/usually takes[^.·\n]*/gi, '').match(/\b\d+:\d{2}\b|\b\d+\s*min(?:\s*\d+\s*s)?\b|\b\d+\s*s\b/i) || [null])[0]; // the heading is upper-cased by the CSS: innerText reads "0S"
  const first = elapsed(text);
  expect(first, 'the building card shows how long the kit has been building').toBeTruthy();
  await expect.poll(async () => elapsed(await card.innerText()), { timeout: 10000, message: 'the elapsed time ticks' }).not.toBe(first);
});

Then('the mockup editor\'s bottom bar says {string} and offers no {string}', async ({ e2e }, text, label) => {
  const win = mockupWindow(e2e);
  const bar = win.getByTestId('mockups-bottom-bar');
  await expect(bar).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(bar).toContainText(looseText(text), { timeout: LOAD_TIMEOUT });
  await expect(nextStep(win)).not.toHaveAccessibleName(nameRe(label));
  await expect(win.getByRole('button', { name: nameRe(label) }).filter({ visible: true }), `the editor offers no "${label}"`).toHaveCount(0);
});

Given('the project has the mockup {string} with {int} {string} of the kit and a {string} not in the kit', async ({ e2e }, title, count, component, fresh) => {
  const klass = component.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const buttons = Array.from({ length: count }, (_, i) => `<button class="${klass}" data-kit="${component}">Action ${i + 1}</button>`).join('');
  const html = `<main class="page"><header class="page-head"><h1>${title}</h1>${buttons}</header><section class="promo-banner" data-kit="${fresh}"><p>${fresh}</p></section></main>`;
  const { slug, commit } = mockups().createScreen(path.join(e2e.scratch, 'workspace'), e2e.project.id, { title, html, source: { kind: 'prompt' } });
  expect(slug).toBeTruthy();
  e2e.seededMockups = { ...(e2e.seededMockups || {}), [title]: { slug, commit } };
});

Then('the Kit drawer lists {string} used {int} times and {string} new in this mockup with {string}', async ({ e2e }, component, count, fresh, promote) => {
  const win = mockupWindow(e2e);
  const box = kitDrawer(win);
  await expect(box).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expectBottomDrawer(win, box, 'Kit drawer');
  const used = box.getByTestId('mockups-kit-used').filter({ hasText: component });
  await expect(used).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(used).toContainText(new RegExp(`(^|\\D)${count}(\\D|$)`));
  const added = box.getByTestId('mockups-kit-new').filter({ hasText: fresh });
  await expect(added).toHaveCount(1);
  const button = controlIn(added, promote);
  await expect(button, `"${fresh}" offers "${promote}"`).toBeVisible();
  await expect(button).toBeEnabled();
  expect(await hasIcon(button), `"${promote}" has an icon`).toBe(true);
  // the kit's component is not new, the new one is not counted among the kit's
  await expect(box.getByTestId('mockups-kit-new').filter({ hasText: component })).toHaveCount(0);
  await expect(box.getByTestId('mockups-kit-used').filter({ hasText: fresh })).toHaveCount(0);
});

// a drawer row of the kit's components or of the new ones (its component button carries aria-pressed)
const kitRow = (win, component) => kitDrawer(win).locator('[data-testid="mockups-kit-used"], [data-testid="mockups-kit-new"]').filter({ hasText: component });

Then('the mockup\'s canvas outlines neither {string} nor {string}', async ({ e2e }, first, second) => {
  const win = mockupWindow(e2e);
  const canvas = win.frameLocator('[data-testid="mockup-canvas"]');
  for (const component of [first, second]) {
    await expect(kitRow(win, component).locator('xpath=self::*[@aria-pressed] | .//*[@aria-pressed]').first()).toHaveAttribute('aria-pressed', 'false', { timeout: LOAD_TIMEOUT });
    const uses = canvas.locator(kitAttr(component));
    await expect(uses.first()).toBeAttached({ timeout: LOAD_TIMEOUT });
    const count = await uses.count();
    for (let i = 0; i < count; i += 1) {
      await expect.poll(() => outlined(uses.nth(i)), { timeout: LOAD_TIMEOUT, message: `use ${i + 1} of "${component}" is no longer outlined` }).toBe(false);
    }
  }
});

Then('the mockup\'s canvas outlines the {int} uses of {string} and not {string}', async ({ e2e }, count, component, other) => {
  const win = mockupWindow(e2e);
  const chosen = kitRow(win, component);
  await expect(chosen.locator('xpath=self::*[@aria-pressed] | .//*[@aria-pressed]').first()).toHaveAttribute('aria-pressed', 'true', { timeout: LOAD_TIMEOUT });
  const canvas = win.frameLocator('[data-testid="mockup-canvas"]');
  const uses = canvas.locator(kitAttr(component));
  await expect(uses).toHaveCount(count, { timeout: LOAD_TIMEOUT });
  for (let i = 0; i < count; i += 1) {
    await expect.poll(() => outlined(uses.nth(i)), { timeout: LOAD_TIMEOUT, message: `use ${i + 1} of "${component}" is outlined on the canvas` }).toBe(true);
  }
  // the other component's uses are not outlined (after choosing another, the previous outlines are gone)
  const rest = canvas.locator(kitAttr(other));
  await expect(rest.first()).toBeAttached();
  const others = await rest.count();
  for (let i = 0; i < others; i += 1) {
    await expect.poll(() => outlined(rest.nth(i)), { timeout: LOAD_TIMEOUT, message: `use ${i + 1} of "${other}" is not outlined` }).toBe(false);
  }
});

Then('the mockup editor\'s health pill details {string}', async ({ e2e }, list) => {
  const details = mockupWindow(e2e).getByTestId('mockups-health-details');
  await expect(details).toBeVisible({ timeout: LOAD_TIMEOUT });
  for (const word of list.split(',').map((s) => s.trim()).filter(Boolean)) {
    await expect(details, `the health pill's details name "${word}"`).toContainText(new RegExp(`\\b${escapeRe(word)}\\b`, 'i'));
  }
});
