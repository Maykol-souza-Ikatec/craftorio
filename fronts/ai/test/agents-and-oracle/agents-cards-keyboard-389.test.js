// #389 acceptance (written after the code): the Agents cards work from the keyboard.
// Seam: the whole page (agent-chat-page-harness) with listAgents faked. Each card is reached by Tab through one
// real button named after the agent, in the list's order (no role-less tabindex="0" div); pressing it opens the
// agent's editor as a dialog holding the focus, and Esc gives the focus back to that button. Strings only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const agent = (id, name) => ({
  id, name, description: `${name} does things`, prompt: 'Do it.', skills: [], model: 'claude-sonnet-5-5', effort: 'medium',
  appearance: { body: '#7C5CFF', shell: '#F4F4F6', visor: '#15161A', glow: '#C9B8FF', eyes: 'dots', emblem: 'none' },
});
const AGENTS = [agent('alpha', 'Alpha'), agent('bravo', 'Bravo'), agent('charlie', 'Charlie')];

async function agentsPage() {
  const page = await loadPage({ api: { listAgents: async () => JSON.parse(JSON.stringify(AGENTS)), listSkills: async () => [] } });
  page.sandbox.showView('agents');
  await settle(20);
  return page;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]';
const cards = (page) => Array.from(page.document.querySelectorAll('#agents-list .agent-card'));

test('#389 no agent card is a role-less tabindex="0" element', async () => {
  const page = await agentsPage();
  assert.equal(cards(page).length, 3);
  const bad = cards(page).filter((c) => c.getAttribute('tabindex') === '0' && !c.getAttribute('role')).map((c) => String(c.dataset.id));
  assert.deepEqual(bad, []);
});

test('#389 Tab reaches each card through a button named after the agent, in the list order', async () => {
  const page = await agentsPage();
  const stops = Array.from(page.document.querySelectorAll(`#agents-list ${FOCUSABLE}`))
    .filter((el) => el.getAttribute('tabindex') !== '-1' && !el.closest('.hidden, [hidden]'));
  const named = stops.filter((el) => String(el.tagName) === 'BUTTON' && ['Alpha', 'Bravo', 'Charlie'].includes(String(el.textContent).trim()));
  assert.deepEqual(named.map((b) => String(b.textContent).trim()), ['Alpha', 'Bravo', 'Charlie']);
  // each card's first Tab stop is its name button
  const firstStop = cards(page).map((c) => {
    const el = Array.from(c.querySelectorAll(FOCUSABLE)).find((x) => x.getAttribute('tabindex') !== '-1' && !x.closest('.hidden, [hidden]'));
    return el ? `${el.tagName}:${String(el.textContent).trim()}` : 'none';
  });
  assert.deepEqual(firstStop, ['BUTTON:Alpha', 'BUTTON:Bravo', 'BUTTON:Charlie']);
});

test("#389 pressing a card's button opens its editor as a dialog holding the focus; Esc returns the focus to the button", async () => {
  const page = await agentsPage();
  const button = cards(page)[1].querySelectorAll('button').find((b) => String(b.textContent).trim() === 'Bravo');
  button.focus();
  button.click();
  await settle(10);
  const modal = page.$('#agent-modal');
  assert.equal(modal.classList.contains('hidden'), false, 'the editor opened');
  assert.equal(modal.getAttribute('role'), 'dialog');
  assert.equal(modal.contains(page.document.activeElement), true, 'the focus moved into the editor');
  page.dom.document.activeElement.dispatchEvent(new page.dom.classes.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle(10);
  assert.equal(modal.classList.contains('hidden'), true, 'Esc closed the editor');
  const back = page.document.activeElement;
  assert.equal(String(back?.textContent || '').trim(), 'Bravo', 'the focus is back on the card that opened it');
});
