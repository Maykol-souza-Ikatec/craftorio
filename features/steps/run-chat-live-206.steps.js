// Steps of features/206-run-chat-no-flicker.feature (#206): while a run is live, the run chat leaves the
// messages already on the screen alone (a message that changes is updated in place, its avatar and frame
// kept; the orchestrator's events message gets new rows), so nothing blinks, an expanded section stays
// open, and the chat still follows the latest message ("Jump to latest" as before).
//
// The run is a simulated feature run (features/support/workflows.js) with Validation "Validated": it goes
// through several agents' turns and orchestrator lines, then waits at a gate card. Its Start, its Chat tab
// and its gate card are the existing steps (fronts/build/features/steps/run.steps.js,
// features/steps/display-names.steps.js "I switch the run to its chat").
//
// What the screen exposes (existing, as run-chat-uniform.steps.js reads it):
// - the messages: the top-level children of #rc-messages (class rc-m), each with its avatar (.rc-av, an
//   agent's .rc-who) as its first part; the agents' turns data-testid="run-chat-turn", the gate's bubble
//   data-testid="run-chat-gate";
// - the orchestrator's folded lines: a <details data-testid="run-chat-events"> in the orchestrator's message;
// - the scroller #rc-scroll and its button "Jump to latest" (#rc-jump).
// "The same one on the screen" is a black-box check from the page: the step writes a data-e2e-* attribute
// on the element and later looks for it; an element drawn again (outerHTML) loses it.

const { expect } = require('@playwright/test');
const { When, Then } = require('./fixtures');

const LOAD_TIMEOUT = 30000;
// a simulated feature run (Validated) reaches its first gate in well under two minutes
const GATE_TIMEOUT = 120000;

const chat = (page) => page.locator('#view-runchat:not(.hidden) #rc-messages');
const scroller = (page) => page.locator('#view-runchat:not(.hidden) #rc-scroll');
const jumpButton = (page) => page.locator('#view-runchat:not(.hidden)').getByRole('button', { name: 'Jump to latest', exact: true });
// the agents' turns and the gate: their number grows as the run goes on
const progress = (page) => chat(page).locator('[data-testid="run-chat-turn"], [data-testid="run-chat-gate"]');

When('I expand the first list of the orchestrator\'s events in the run chat', async ({ e2e }) => {
  const events = chat(e2e.window).getByTestId('run-chat-events').filter({ visible: true }).first();
  await expect(events).toBeVisible({ timeout: GATE_TIMEOUT });
  await events.locator('summary').click();
  await expect(events).toHaveJSProperty('open', true);
  await events.evaluate((el) => el.setAttribute('data-e2e-expanded', '1'));
  e2e.progressAtMark = await progress(e2e.window).count();
});

When('I note the messages in the run chat and their avatars', async ({ e2e }) => {
  const box = chat(e2e.window);
  await expect(box.locator(':scope > .rc-m').first()).toBeVisible({ timeout: GATE_TIMEOUT });
  e2e.notedMessages = await box.evaluate((root) => {
    let n = 0;
    for (const msg of root.querySelectorAll(':scope > .rc-m')) {
      const avatar = msg.querySelector(':scope > .rc-av, :scope > .rc-who');
      if (!avatar) continue;
      msg.setAttribute('data-e2e-message', String(n));
      avatar.setAttribute('data-e2e-avatar', String(n));
      n += 1;
    }
    return n;
  });
  expect(e2e.notedMessages, 'the run chat shows messages with an avatar').toBeGreaterThan(0);
  e2e.progressAtMark = await progress(e2e.window).count();
});

// at least one more agent's turn or the gate after the mark, then the run waits at its gate card
When('more of the run\'s messages arrive, up to its gate card', async ({ e2e }) => {
  const page = e2e.window;
  expect(e2e.progressAtMark, 'a step noted the run chat before').not.toBeUndefined();
  await expect.poll(() => progress(page).count(), { message: 'more messages arrive in the run chat', timeout: GATE_TIMEOUT })
    .toBeGreaterThan(e2e.progressAtMark);
  await expect(chat(page).getByTestId('run-chat-gate').first()).toBeVisible({ timeout: GATE_TIMEOUT });
});

Then('the list of the orchestrator\'s events I expanded is still open, the same one on the screen', async ({ e2e }) => {
  const expanded = chat(e2e.window).locator('[data-testid="run-chat-events"][data-e2e-expanded]');
  await expect(expanded, 'the expanded list was not drawn again').toHaveCount(1);
  await expect(expanded).toHaveJSProperty('open', true);
  await expect(expanded).toBeVisible();
});

Then('every message I noted is still the same one on the screen, with the same avatar', async ({ e2e }) => {
  const kept = await chat(e2e.window).evaluate((root, n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const msg = root.querySelector(`[data-e2e-message="${i}"]`);
      const avatar = msg?.querySelector(`[data-e2e-avatar="${i}"]`);
      out.push({ i, message: Boolean(msg), avatar: Boolean(avatar), text: (msg?.innerText || '').slice(0, 60) });
    }
    return out;
  }, e2e.notedMessages);
  const redrawn = kept.filter((k) => !k.message || !k.avatar);
  expect(redrawn, `messages or avatars drawn again: ${JSON.stringify(redrawn)}`).toEqual([]);
});

Then('the run chat shows its latest message, the gate card, without a "Jump to latest" button', async ({ e2e }) => {
  const page = e2e.window;
  await expect(chat(page).getByTestId('run-chat-gate').last()).toBeInViewport({ timeout: LOAD_TIMEOUT });
  await expect(jumpButton(page)).toBeHidden();
});

When('I scroll the run chat up to its first message', async ({ e2e }) => {
  const s = scroller(e2e.window);
  await expect(s).toBeVisible({ timeout: LOAD_TIMEOUT });
  await s.evaluate((el) => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')); });
});

Then('the run chat offers a "Jump to latest" button', async ({ e2e }) => {
  await expect(jumpButton(e2e.window)).toBeVisible({ timeout: LOAD_TIMEOUT });
});

When('I click "Jump to latest" in the run chat', async ({ e2e }) => {
  await jumpButton(e2e.window).click();
});
