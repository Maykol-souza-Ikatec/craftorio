// #392 (#412, #413): the developer's own tests of Settings, on the whole page (agent-chat-page-harness.js:
// index.html in the mini DOM, every script, a fake window.api).
// - #412: "Search settings" opens the section of the first row whose name holds the words and marks it;
//   no match says so; each section's header says changes save by themselves; settings.css keeps the
//   menu's items on one line (the summary hidden there, still in the markup).
// - #413: the saved orchestrator signed out (or not installed) shows a role="alert" warning on its row with
//   ▶ Sign in, which starts the login job; another CLI not ready writes why its radio is off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { textOf } = require('./mini-dom');
const { loadPage, settle } = require('./agent-chat-page-harness');

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const READY = (id, name) => ({ id, name, path: `C:/bin/${id}.exe`, version: '1.0.0', connected: true, auth: true });
const SIGNED_OUT = (id, name) => ({ ...READY(id, name), connected: false, signInCommand: `${id} login` });
const MISSING = (id, name) => ({ id, name, path: null, version: null, connected: false, auth: true });

async function openSettings(api = {}) {
  const page = await loadPage({ api: { getSettings: async () => ({ setupDone: true }), ...api } });
  page.run("showView('settings')");
  await settle(20);
  return page;
}
function search(page, value) {
  const input = page.$('[data-testid="settings-search"]');
  assert.ok(input, 'the Search settings field is drawn');
  input.value = value;
  input.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
}
const openPage = (page) => page.$('.settings-tab[aria-current="page"]')?.getAttribute('data-stab');

test('#412 Settings: the search opens the section of a setting found by its name and marks the row', async () => {
  const page = await openSettings();
  assert.equal(openPage(page), 'general');
  const row = [...page.document.querySelectorAll('.settings-page[data-spage="advanced"] .s-row .s-label b')][0];
  assert.ok(row, 'Advanced has a named row');
  search(page, clean(textOf(row)).toUpperCase());
  assert.equal(openPage(page), 'advanced', 'the search is case-insensitive and opens Advanced');
  const marked = page.document.querySelectorAll('.s-row.s-row-match');
  assert.equal(marked.length, 1, 'one row is marked');
  assert.equal(clean(textOf(marked[0].querySelector('.s-label b'))), clean(textOf(row)));
  search(page, '');
  assert.equal(page.document.querySelectorAll('.s-row.s-row-match').length, 0, 'an empty search clears the mark');
});

test('#412 Settings: a search with no match says so', async () => {
  const page = await openSettings();
  search(page, 'zzzz no such setting');
  assert.match(clean(textOf(page.$('[data-testid="settings-search-msg"]'))), /zzzz no such setting/);
});

test('#412 Settings: every section header says changes save by themselves; the menu items are one line', async () => {
  const page = await openSettings();
  const pages = page.document.querySelectorAll('.settings-page');
  assert.ok(pages.length >= 11, 'the 11 sections');
  for (const p of pages) assert.ok(p.querySelector('[data-testid="settings-saved-note"]'), `${p.getAttribute('data-spage')} has the Saved automatically note`);
  assert.ok(page.$('[data-testid="settings-summary-general"]'), 'the summary stays in the markup');
  const css = fs.readFileSync(path.join(__dirname, '..', 'views', 'settings', 'settings.css'), 'utf8');
  assert.match(css, /\.settings-nav \.sec-nav-summary\s*\{\s*display:\s*none/, 'settings.css hides the summary in its menu only');
});

// acceptance (test writer): the menu offers the 11 sections, and the search finds a setting by a word of its name
test('#412 acceptance: the menu has the 11 sections; a word from the middle of a setting\'s name opens its section', async () => {
  const page = await openSettings();
  const tabs = [...page.document.querySelectorAll('.settings-tab')].map((tab) => tab.getAttribute('data-stab'));
  assert.equal(new Set(tabs).size, 11, `the 11 sections (${tabs.join(', ')})`);
  // a multi-word setting name outside General, searched by its last word only, a word no other
  // setting name (nor any section's whole label) holds, so the expected row is unambiguous
  const rows = [...page.document.querySelectorAll('.settings-page .s-row .s-label')]
    .map((l) => ({ name: clean(textOf(l.querySelector('b'))), label: clean(textOf(l)).toLowerCase(), section: l.closest('.settings-page').getAttribute('data-spage') }));
  const pick = rows.find((x) => {
    const words = x.name.split(' ');
    const word = words[words.length - 1].toLowerCase();
    return x.section !== 'general' && words.length > 1 && word.length > 3 && rows.filter((r) => r.label.includes(word)).length === 1;
  });
  assert.ok(pick, 'a multi-word setting name outside General with a word of its own');
  const word = pick.name.split(' ').pop();
  search(page, word);
  const marked = page.document.querySelectorAll('.s-row.s-row-match');
  assert.equal(marked.length, 1, `"${word}" marks one row`);
  assert.equal(clean(textOf(marked[0].querySelector('.s-label b'))), pick.name, 'the row of that setting');
  assert.equal(openPage(page), pick.section, `the search opens its section (${pick.section})`);
});

async function openClis(tools, settings = {}) {
  const page = await loadPage({
    api: {
      getSettings: async () => ({ setupDone: true, ...settings }),
      envDetails: async () => JSON.parse(JSON.stringify(tools)),
      cliSetupStart: async (data) => ({ jobId: 'job-1', id: data?.id, action: data?.action, status: 'running', output: '' }),
    },
  });
  // the engine's job, not the desktop's terminal dock (as a browser page runs it), confirmed
  page.sandbox.Terminal = undefined;
  page.run('confirmDialog = async () => true;');
  await page.sandbox.Settings.open('agents');
  await settle(20);
  return page;
}

test('#413 Agents & CLIs: the saved orchestrator signed out shows a warning with Sign in, which starts the login', async () => {
  const page = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), READY('git', 'Git')]);
  const warning = page.$('#set-orchestrator [data-testid="settings-orchestrator-warning"]');
  assert.ok(warning, 'the warning is drawn');
  assert.equal(warning.getAttribute('role'), 'alert');
  assert.match(clean(textOf(warning)), /Claude Code/);
  const fix = warning.querySelector('[data-testid="settings-orchestrator-fix"]');
  assert.equal(fix.getAttribute('type'), 'button', 'a plain button inside the form');
  assert.equal(fix.getAttribute('data-cli-action'), 'login');
  fix.click();
  await settle(10);
  assert.deepEqual(page.callsTo('cliSetupStart').map(([d]) => [d.id, d.action]), [['claude', 'login']]);
});

test('#413 Agents & CLIs: a ready orchestrator has no warning; a missing CLI writes why its radio is off', async () => {
  const page = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), READY('git', 'Git')]);
  assert.equal(page.$('[data-testid="settings-orchestrator-warning"]'), null);
  assert.ok(clean(textOf(page.$('[data-testid="settings-orchestrator-reason-codex"]'))), 'the reason is written');
});

// acceptance (test writer): the issue's wording for #413
test('#413 acceptance: signed out, the saved orchestrator\'s warning offers "Sign in to Claude Code" and says real runs will not start', async () => {
  const page = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), READY('git', 'Git')]);
  const warning = page.$('[data-testid="settings-orchestrator-warning"]');
  assert.ok(warning, 'the warning is drawn');
  assert.match(clean(textOf(warning)), /not signed in/i);
  assert.match(clean(textOf(warning)), /real runs/i);
  assert.equal(clean(textOf(warning.querySelector('[data-testid="settings-orchestrator-fix"]'))), 'Sign in to Claude Code');
  assert.equal(page.$('[data-testid="settings-orchestrator-reason-codex"]'), null, 'a ready CLI writes no reason');
});

test('#413 acceptance: a not-installed CLI\'s radio is disabled, the reason written next to it', async () => {
  const page = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), READY('git', 'Git')]);
  const radio = page.$('#set-orchestrator [data-testid="setup-orchestrator-codex"]');
  assert.ok(radio, 'Codex has its orchestrator radio');
  assert.equal(radio.disabled, true);
  const reason = page.$('#set-orchestrator [data-testid="settings-orchestrator-reason-codex"]');
  assert.ok(reason && clean(textOf(reason)), 'the reason is visible text');
  assert.equal(page.$('#set-orchestrator [data-testid="setup-orchestrator-claude"]').disabled, false, 'a ready CLI stays selectable');
});

test('#413 Agents & CLIs: the saved orchestrator not installed shows the warning with Install', async () => {
  const page = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), READY('git', 'Git')], { orchestratorProvider: 'codex' });
  const fix = page.$('[data-testid="settings-orchestrator-warning"] [data-testid="settings-orchestrator-fix"]');
  assert.ok(fix, 'the warning is drawn');
  assert.equal(fix.getAttribute('data-cli-action'), 'install');
});
