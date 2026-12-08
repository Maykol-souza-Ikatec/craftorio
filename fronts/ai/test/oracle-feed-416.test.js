// #416 acceptance (written after the code): the Oracle's drawer as the owner sees it.
// - the question field has a visible label ("Your question") tied to the text box, and the keyboard hint shows
//   below the field, not in the placeholder;
// - finished runs read as sentences whose link is the issue's key and title (L-n for a local issue), not the run
//   id; runs finishing together group ("2 runs finished"); money in the interface language (I18n.formatCost);
// - the suggested questions show at the start of a conversation (run notices alone do not hide them).
// Seam: the Oracle's own history (createOracle's wake, packages/engine/domains/oracle/oracle.js, simulated, with
// notices from oracle-wake.js routineNotice) drawn by the whole page (agent-chat-page-harness.js), as
// oracle-feed-ptbr-121.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const RUN_A = '20261208-110000-0a1b2c3d';
const RUN_B = '20261208-110500-4e5f6a7b';
const textOf = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
// the app's money format, with its spaces normalised as textOf does (pt-BR "US$ 1,25" has a no-break space)
const money = (n, lang) => I18n.formatCost(n, lang).replace(/\s+/g, ' ');

test.afterEach(() => I18n.setLanguage('en'));

function makeOracle(t, lang) {
  const oracle = require('@craftorio/engine/domains/oracle/oracle');
  I18n.setLanguage(lang);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-feed-416-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const o = oracle.createOracle({
    dir: () => dir,
    tools: () => [],
    bridge: { start: async () => { throw new Error('not needed'); } },
    mcpCommand: () => { throw new Error('not needed'); },
    skillsDirs: () => [],
    resolveCommand: () => { throw new Error('not needed'); },
    refuseReal: () => { throw new Error('Simulation only: no real model in tests.'); },
    agent: () => ({ model: 'claude-opus-5-5', effort: 'high' }),
    settings: () => ({ oracle: { dailyBudgetUsd: 1 }, language: { interface: lang } }),
  });
  t.after(() => o.release());
  return o;
}

const finished = (runId, cost, issues, { status = 'success', error } = {}) => {
  const { routineNotice } = require('@craftorio/engine/domains/oracle/oracle-wake');
  return routineNotice({ type: 'workflow.finished', run_id: runId, status, ...(error ? { error } : {}), summary: { cost_usd: cost, ...(issues ? { issues } : {}) } }, 'finished');
};

// the history after one wake-up that posts `notices` only (no model turn)
async function noticesHistory(t, lang, notices) {
  const o = makeOracle(t, lang);
  await o.wake({ lines: [], runIds: notices.map((n) => n.runId), notices, mock: true });
  return JSON.parse(JSON.stringify(o.history()));
}

async function drawer(lang, messages) {
  const api = { oracleHistory: async () => [] };
  const page = await loadPage({ api });
  page.sandbox.NodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  page.document.createTreeWalker = () => ({ nextNode: () => false, currentNode: null });
  api.oracleHistory = async () => messages;
  page.sandbox.__lang = lang;
  page.run('I18n.setLanguage(__lang)');
  page.run("state.view = 'workflows'");
  page.sandbox.OracleChat.open();
  await settle(20);
  const el = page.$('#oracle-drawer');
  assert.equal(el === null, false, 'the Oracle\'s drawer is on the page');
  return { page, el };
}

test('#416: the question field has a visible "Your question" label tied to it, and the keyboard hint below it, not in the placeholder', { timeout: 60000 }, async () => {
  const { el } = await drawer('en', []);
  const input = el.querySelector('#oracle-q-drawer');
  assert.equal(input === null, false, 'the question field is in the drawer');
  const label = el.querySelector('label[for="oracle-q-drawer"]');
  assert.equal(label === null, false, 'a <label> names the field');
  assert.equal(textOf(label), 'Your question');
  const placeholder = String(input.getAttribute('placeholder') ?? input.placeholder ?? '');
  assert.equal(/Enter|Shift|screenshot/i.test(placeholder), false, `the placeholder holds no keyboard hint: ${placeholder}`);
  const hintId = String(input.getAttribute('aria-describedby') || '');
  assert.notEqual(hintId, '', 'the field points to its hint');
  const hint = el.querySelector(`#${hintId}`);
  assert.equal(hint === null, false, 'the hint is on the page');
  assert.match(textOf(hint), /Shift\+Enter/);
});

test('#416 pt-BR: the label and the hint are in Portuguese', { timeout: 60000 }, async () => {
  const { el } = await drawer('pt-BR', []);
  const label = textOf(el.querySelector('label[for="oracle-q-drawer"]'));
  assert.notEqual(label, '');
  assert.notEqual(label, 'Your question', 'the label is translated');
  const hint = textOf(el.querySelector('[data-testid="oracle-question-hint"]'));
  assert.notEqual(hint, '');
  assert.equal(/\bto send\b|\bnew line\b/.test(hint), false, hint);
});

test('#416: a finished run reads as one sentence whose link is the issue\'s key and title, not the run id', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'en', [finished(RUN_A, 1.5, [{ number: 12, title: 'Report export', url: 'https://github.com/o/n/issues/12' }])]);
  const { el } = await drawer('en', messages);
  const notice = el.querySelector('[data-testid="oracle-run-notice"]');
  assert.equal(notice === null, false, 'the drawer shows the run notice');
  const links = Array.from(notice.querySelectorAll('a')).map(textOf);
  assert.equal(links.includes('#12 Report export'), true, `the issue's key and title are a link: ${links.join(' | ')}`);
  assert.equal(textOf(notice).includes(RUN_A), false, `the run id is not in the visible sentence: ${textOf(notice)}`);
  assert.equal(textOf(notice).includes(money(1.5, 'en')), true, textOf(notice));
});

test('#416: a local issue\'s link reads L-<n>', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'en', [finished(RUN_A, 0, [{ number: 3, title: 'Settings search', local: true }])]);
  const { el } = await drawer('en', messages);
  const links = Array.from(el.querySelectorAll('[data-testid="oracle-run-notice"] a')).map(textOf);
  assert.equal(links.includes('L-3 Settings search'), true, links.join(' | '));
});

test('#416: two runs finishing together group as "2 runs finished", one sentence per run', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'en', [
    finished(RUN_A, 1, [{ number: 12, title: 'Report export' }]),
    finished(RUN_B, 2, [{ number: 3, title: 'Settings search', local: true }]),
  ]);
  const { el } = await drawer('en', messages);
  const group = el.querySelector('[data-testid="oracle-run-notice-group"]');
  assert.equal(group === null, false, 'the notices show as one group');
  assert.match(textOf(group), /2 runs finished/);
  assert.equal(group.querySelectorAll('[data-testid="oracle-run-notice"]').length, 2);
  const links = Array.from(group.querySelectorAll('a')).map(textOf);
  assert.equal(links.includes('#12 Report export'), true, links.join(' | '));
  assert.equal(links.includes('L-3 Settings search'), true, links.join(' | '));
});

test('#416 pt-BR: the grouped sentences and their money are in Portuguese', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'pt-BR', [
    finished(RUN_A, 1.25, [{ number: 12, title: 'Report export' }]),
    finished(RUN_B, 2, [{ number: 13, title: 'Other' }]),
  ]);
  const { el } = await drawer('pt-BR', messages);
  const group = textOf(el.querySelector('[data-testid="oracle-run-notice-group"]'));
  assert.notEqual(group, '', 'the notices show as one group');
  assert.equal(/\bruns finished\b|\bfinished\b/.test(group), false, group);
  assert.equal(group.includes(money(1.25, 'pt-BR')), true, group);
});

test('#416: the suggested questions show at the start of a conversation, even with run notices, and go after the first question', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'en', [finished(RUN_A, 1, [{ number: 12, title: 'Report export' }])]);
  const before = await drawer('en', messages);
  const chips = before.el.querySelectorAll('[data-testid="oracle-suggestion"]');
  assert.equal(chips.length > 0, true, 'the suggestions show with only run notices');
  assert.equal(String(chips[0].tagName).toLowerCase(), 'button');
  const asked = [...messages, { id: 'u1', ts: '2026-12-08T11:10:00.000Z', role: 'user', text: 'How much did today cost?' }, { id: 'o1', ts: '2026-12-08T11:10:05.000Z', role: 'oracle', text: 'Little.' }];
  const after = await drawer('en', asked);
  assert.equal(after.el.querySelectorAll('[data-testid="oracle-suggestion"]').length, 0, 'no suggestions after the owner asked');
});

// review of #416: a run's error is the run's, not a failed answer of the Oracle
test('#416: a failed run\'s notice shows its error, and as the last message it does not put the owner\'s question back in the box', { timeout: 60000 }, async (t) => {
  const notices = await noticesHistory(t, 'en', [finished(RUN_A, 0.5, [{ number: 12, title: 'Report export' }], { status: 'failed', error: 'boom-416' })]);
  const QUESTION = 'Which runs failed today?';
  const asked = [
    { id: 'u1', ts: '2026-12-08T10:00:00.000Z', role: 'user', text: QUESTION },
    { id: 'o1', ts: '2026-12-08T10:00:05.000Z', role: 'oracle', text: 'None yet.' },
    ...notices,
  ];
  const { el } = await drawer('en', asked);
  const notice = textOf(el.querySelector('[data-testid="oracle-run-notice"]'));
  assert.equal(notice.includes('boom-416'), true, `the notice shows the run's error: ${notice}`);
  const input = el.querySelector('#oracle-q-drawer');
  assert.equal(String(input.value ?? ''), '', 'the last question is not put back in the box');
});

test('#416: a failed run\'s notice alone does not hide the suggested questions', { timeout: 60000 }, async (t) => {
  const notices = await noticesHistory(t, 'en', [finished(RUN_A, 0.5, [{ number: 12, title: 'Report export' }], { status: 'failed', error: 'boom-416' })]);
  const { el } = await drawer('en', notices);
  assert.equal(el.querySelectorAll('[data-testid="oracle-suggestion"]').length > 0, true, 'the suggestions still show');
});

test('#416: clicking a local issue\'s link searches the Backlog for "L-3 ", not the platform\'s #3', { timeout: 60000 }, async (t) => {
  const messages = await noticesHistory(t, 'en', [finished(RUN_A, 0, [{ number: 3, title: 'Settings search', local: true }])]);
  const { page, el } = await drawer('en', messages);
  const link = Array.from(el.querySelectorAll('[data-testid="oracle-run-notice"] a')).find((a) => textOf(a) === 'L-3 Settings search');
  assert.equal(link === undefined, false, 'the notice links the local issue');
  link.click();
  await settle(20);
  const search = page.$('#bl-search');
  assert.equal(search === null, false, 'the Backlog\'s search is on the page');
  assert.equal(String(search.value), 'L-3 ');
});
