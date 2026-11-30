// Steps of fronts/build/features/run-chat-uniform-201.feature (#201): every message of the run chat in one mould
// (fronts/build/views/runchat/runchat.js mould(), runchat.css .rc-m), each with its author.
//
// What the screen exposes:
// - every message: a top-level child of #rc-messages with class rc-m and data-speaker = its author
//   (agent | orchestrator | ask | you | supervisor), its avatar (.rc-av, the agents' .rc-who) and its bubble (.rc-b);
// - the gate: data-testid="run-chat-gate" (the bubble) inside the .rc-gate message, its state pill
//   data-testid="run-chat-gate-state" (data-state waiting | answered), its choices data-testid="run-gate-choice"
//   (data-choice = the choice's id);
// - the answer: data-testid="run-chat-reply", data-speaker="you".
// The run is the Security run of security-i18n-165.steps.js ("a simulated Security run … is open", shown on the
// Run screen); "I open the run's chat" clicks the Run screen's Chat tab (#run-mode-chat, the tab row's "Chat").

const { expect } = require('@playwright/test');
const { When, Then } = require('../../../../features/steps/fixtures');
const { LOAD_TIMEOUT } = require('../../../../features/support/run-screen');

// a simulated Security run reaches major_gate in well under a minute
const GATE_TIMEOUT = 120000;
const chat = (page) => page.locator('#view-runchat:not(.hidden) #rc-messages');
const question = (page) => chat(page).locator('.rc-gate').last();

When("I open the run's chat", async ({ e2e }) => {
  const page = e2e.window;
  await page.locator('#run-mode-chat').filter({ visible: true }).first().click({ timeout: LOAD_TIMEOUT });
  await expect(chat(page)).toBeVisible({ timeout: LOAD_TIMEOUT });
});

Then('the run chat asks me a question at the major upgrade gate, waiting for my answer', async ({ e2e }) => {
  const q = question(e2e.window);
  await expect(q).toBeVisible({ timeout: GATE_TIMEOUT });
  await expect(q).toHaveAttribute('data-speaker', 'ask');
  await expect(q).toHaveClass(/\bwaiting\b/);
  await expect(q.getByTestId('run-chat-gate-state')).toHaveAttribute('data-state', 'waiting');
  await expect(q.getByTestId('run-gate-choice')).toHaveCount(2);
});

// the same mould for all: an author, an avatar of 48px, and the same width (within a pixel) for every message
Then('every message of the run chat has its author, its avatar and the same width', async ({ e2e }) => {
  const shapes = await chat(e2e.window).evaluate((box) => [...box.children].filter((el) => el.offsetParent !== null).map((el) => {
    const av = el.querySelector(':scope > .rc-av, :scope > .rc-who');
    return { cls: el.className, speaker: el.dataset.speaker || null, width: Math.round(el.getBoundingClientRect().width), avatar: av ? Math.round(av.getBoundingClientRect().width) : 0 };
  }));
  expect(shapes.length, 'messages in the run chat').toBeGreaterThan(3);
  for (const s of shapes) {
    expect(s.cls, 'every message is the mould').toMatch(/\brc-m\b/);
    expect(['agent', 'orchestrator', 'ask', 'you', 'supervisor'], `the author of ${s.cls}`).toContain(s.speaker);
    expect(s.avatar, `the avatar of ${s.cls}`).toBe(48);
  }
  // a gate whose Artifacts panel is open (#108, class "wide") takes the room the panel needs, until it is answered
  const widths = [...new Set(shapes.filter((s) => !/\bwide\b/.test(s.cls)).map((s) => s.width))];
  expect(Math.max(...widths) - Math.min(...widths), `one width for all (${widths.join(', ')})`).toBeLessThanOrEqual(1);
});

Then("the orchestrator's messages in the run chat show the orchestrator's console", async ({ e2e }) => {
  const orch = chat(e2e.window).locator(':scope > .rc-m[data-speaker="orchestrator"]');
  expect(await orch.count(), "the orchestrator's messages").toBeGreaterThan(0);
  for (const m of await orch.all()) {
    await expect(m.locator(':scope > .rc-av svg')).toHaveCount(1);
    // the console's screen and its three status lights (Robots.speaker('orchestrator'))
    await expect(m.locator(':scope > .rc-av svg rect[fill="#090c14"]')).toHaveCount(1);
  }
});

When("I answer the run chat's question with {string}", async ({ e2e }, choice) => {
  await question(e2e.window).locator(`[data-testid="run-gate-choice"][data-choice="${choice}"]`).click({ timeout: LOAD_TIMEOUT });
});

Then("the run chat's question says it was answered", async ({ e2e }) => {
  await expect(question(e2e.window).getByTestId('run-chat-gate-state')).toHaveAttribute('data-state', 'answered', { timeout: LOAD_TIMEOUT });
});

Then('my answer follows in the run chat as mine, on the left, as wide as the question', async ({ e2e }) => {
  const page = e2e.window;
  const reply = chat(page).getByTestId('run-chat-reply').last();
  await expect(reply).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(reply).toHaveAttribute('data-speaker', 'you');
  const [r, q] = await Promise.all([reply.boundingBox(), question(page).boundingBox()]);
  expect(Math.abs(r.x - q.x), 'on the left, where the question starts').toBeLessThanOrEqual(1);
  expect(Math.abs(r.width - q.width), 'as wide as the question').toBeLessThanOrEqual(1);
});
