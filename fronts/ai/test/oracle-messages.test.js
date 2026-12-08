// #416 acceptance tests (written before the code): the Oracle's screen.
// - The question box has a visible "Your question" label tied to its text box, and the keyboard hint (Enter
//   sends, Shift+Enter a new line, paste a screenshot) is text below the box, not its placeholder.
// - A finished run reads as one sentence naming its issue (key and title, a link), not its run id; runs that
//   finish together are grouped ("2 runs finished"); money goes through I18n.formatCost.
// - The suggested questions are buttons at the start of a conversation, even with run notices in it.
// Seam: the whole page (agent-chat-page-harness.js) with the Oracle's drawer open, fed a history through
// api.oracleHistory, as oracle-feed-ptbr-121.test.js does.
// Assumed data shape: a run notice in the history is { role: 'system', kind: 'notice', runId, status,
// runCostUsd, text, issueKey, issueTitle } (packages/engine/domains/oracle/oracle.js posts it; issueKey and
// issueTitle are new, see packages/engine/test/oracle/oracle-wake-issue-416.test.js). `text` keeps today's
// engine wording with the run id, so the drawer composes the sentence from the fields.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const RUN_A = '20261208-100000-0a1b2c3d';
const RUN_B = '20261208-100100-4e5f6a7b';
const TS = '2026-12-08T10:05:00.000Z';
const textOf = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const notice = (id, runId, issueKey, issueTitle, cost) => ({
  id, ts: TS, role: 'system', kind: 'notice', runId, status: 'success', runCostUsd: cost, issueKey, issueTitle,
  text: `Run ${runId} finished Success, cost $${cost.toFixed(2)}.`,
});
const ONE = [notice('n1', RUN_A, 'L-1', 'Fix the login button', 1234.5)];
const TWO = [notice('n1', RUN_A, 'L-1', 'Fix the login button', 0.4), notice('n2', RUN_B, '#12', 'Show the price table', 0.6)];

test.afterEach(() => I18n.setLanguage('en'));

// the Oracle's drawer in English with `messages` as its history
async function drawer(messages) {
  const api = { oracleHistory: async () => [] };
  const page = await loadPage({ api });
  page.sandbox.NodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  page.document.createTreeWalker = () => ({ nextNode: () => false, currentNode: null });
  api.oracleHistory = async () => messages;
  page.run("I18n.setLanguage('en')");
  page.run("state.view = 'workflows'");
  page.sandbox.OracleChat.open();
  await settle(20);
  const el = page.$('#oracle-drawer');
  assert.equal(el === null, false, 'the Oracle\'s drawer is on the page');
  return { page, el };
}

// ---- the question box: its label and the keyboard hint ----------------------------------------------

test('#416 the question box has a visible <label> "Your question" bound to its text box', { timeout: 60000 }, async () => {
  const { page } = await drawer([]);
  const label = page.$('#oracle-drawer label[for="oracle-q-drawer"]');
  assert.equal(label === null, false, 'a <label for="oracle-q-drawer"> is in the drawer');
  assert.equal(textOf(label), 'Your question');
});

test('#416 the question box\'s placeholder no longer carries the keyboard hint', { timeout: 60000 }, async () => {
  const { page } = await drawer([]);
  const box = page.$('#oracle-q-drawer');
  assert.equal(box === null, false, 'the question box is in the drawer');
  const placeholder = String(box.getAttribute('placeholder') || '');
  assert.equal(placeholder.includes('Enter'), false, placeholder);
});

test('#416 the keyboard hint (Shift+Enter, paste a screenshot) is text below the question box', { timeout: 60000 }, async () => {
  const { el } = await drawer([]);
  const html = String(el.innerHTML);
  const at = html.indexOf('id="oracle-q-drawer"');
  assert.notEqual(at, -1, 'the question box is in the drawer');
  const after = html.slice(html.indexOf('</textarea>', at)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.equal(/Shift\s*\+\s*Enter/.test(after), true, 'the hint names Shift+Enter after the box');
  assert.equal(/screenshot/i.test(after), true, 'the hint names pasting a screenshot after the box');
});

// ---- run events as sentences --------------------------------------------------------------------------

test('#416 a finished run names its issue key and title as a link', { timeout: 60000 }, async () => {
  const { el } = await drawer(ONE);
  const links = Array.from(el.querySelectorAll('.oracle-log a')).map(textOf);
  assert.equal(links.some((s) => s.includes('L-1') && s.includes('Fix the login button')), true, links.join(' | '));
});

test('#416 a finished run\'s sentence does not show the raw run id', { timeout: 60000 }, async () => {
  const { el } = await drawer(ONE);
  const log = textOf(el.querySelector('.oracle-log'));
  assert.equal(log.includes('L-1'), true, log);
  assert.equal(log.includes(RUN_A), false, log);
});

test('#416 a finished run\'s cost is formatted by I18n.formatCost ("$1,234.50" in English)', { timeout: 60000 }, async () => {
  const { el } = await drawer(ONE);
  const log = textOf(el.querySelector('.oracle-log'));
  assert.equal(log.includes('$1,234.50'), true, log);
});

test('#416 two runs that finish together read as one group, "2 runs finished"', { timeout: 60000 }, async () => {
  const { el } = await drawer(TWO);
  const log = textOf(el.querySelector('.oracle-log'));
  assert.equal(/\b2 runs finished\b/.test(log), true, log);
  assert.equal(log.includes('L-1'), true, `the group names the first issue: ${log}`);
  assert.equal(log.includes('#12'), true, `the group names the second issue: ${log}`);
});

// ---- the suggested questions at the start of a conversation ------------------------------------------

test('#416 the suggested questions are buttons at the start of a conversation that only has run notices', { timeout: 60000 }, async () => {
  const { el } = await drawer(ONE);
  const buttons = Array.from(el.querySelectorAll('button[data-testid="oracle-suggestion"]')).map(textOf);
  assert.equal(buttons.length, 4, buttons.join(' | '));
  assert.equal(buttons.includes('What happened overnight?'), true, buttons.join(' | '));
});

test('#416 guard: an empty conversation shows the four suggested questions as buttons', { timeout: 60000 }, async () => {
  const { el } = await drawer([]);
  assert.equal(el.querySelectorAll('button[data-testid="oracle-suggestion"]').length, 4);
});
