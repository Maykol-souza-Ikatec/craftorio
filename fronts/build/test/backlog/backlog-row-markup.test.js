// #404 acceptance, written before the code: the Backlog screen (fronts/build/views/backlog/) reads once.
// A list row shows the issue's full title once (the run chip has the run's state and step, not the title
// again), its state as a word ("Open", "Closed", "Archived", translated in pt-BR) and its date under one
// "Updated" column header, not a label on every row; pt-BR never shows the English "the platform" (rows,
// board, nor the Restore dialog of an archived local issue). The Epics tab of a project with no repository
// speaks of the local backlog and names no git platform (no GitHub help); its empty
// state has a single "Organize into epics…" and no "Auto-place new issues" until an epic exists; the page
// tabs carry their counts ("Issues · 4", "Epics · 0").
// Seams: the whole page (agent-chat-page-harness, as backlog-local-view-39-73.test.js) with the engine's
// answers faked; what the person sees (visible text of the list, a row, the tabs). Strings and counts only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const catalogs = Object.fromEntries(['en', 'pt-BR'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'packages', 'shared', 'i18n', `${l}.json`), 'utf8'))]));
const REPO = 'https://github.com/o/lista';
const LONG_TITLE = 'Export the shopping list as a PDF with the categories, the quantities and the notes of every item, ready to print';
const issue = (number, extra = {}) => ({
  number, title: `Issue ${number}`, state: 'open', column: 'todo', labels: [], assignees: [], author: 'eduardo', body: '',
  url: `${REPO}/issues/${number}`, createdAt: '2026-11-01T10:00:00Z', updatedAt: `2026-11-${10 + number}T10:00:00Z`,
  tasks: { done: 0, total: 0 }, runs: [], pullRequests: [], ...extra,
});
const localIssue = (number, extra = {}) => issue(number, { local: true, url: null, ...extra });
const syncedData = (issues, extra = {}) => ({ projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', issues, epics: [], ...extra });
const localData = (issues, extra = {}) => ({ projectId: 'p1', platform: null, repo: null, local: true, syncedAt: null, issues, epics: [], ...extra });

async function screen(lang, { repo = REPO, data }) {
  const copy = async () => JSON.parse(JSON.stringify(data));
  const page = await loadPage({
    api: {
      listProjects: async () => [{ id: 'p1', name: 'lista de compras', folder: 'C:/ws/projects/lista', exists: true, repo }],
      listPipelines: async () => [], listWorkflows: async () => [],
      getBacklog: copy, syncBacklog: copy,
      getSettings: async () => ({ language: { interface: lang } }),
    },
  });
  page.run("showView('backlog')");
  await settle(30);
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''} ${e.message}`).join('; '));
  return page;
}
const click = async (page, sel) => {
  const el = page.$(sel);
  assert.ok(el, `${sel} is on the page`);
  el.click();
  await settle(10);
};
const listMode = (page) => click(page, '#bl-mode [data-mode="list"]');
const epicsTab = (page) => click(page, '#bl-tabs [data-bl-tab="epics"]');

// the text a person sees: what is hidden (the attribute or the class) is left out; spaces collapsed
const isHidden = (el) => el.hidden || el.classList.contains('hidden');
function visibleText(node) {
  if (!node || (node.nodeType === 1 && isHidden(node))) return '';
  if (node.nodeType === 3) return node.data;
  return Array.from(node.childNodes || []).map(visibleText).join(' ');
}
const said = (page, sel) => visibleText(page.$(sel)).replace(/\s+/g, ' ').trim();
const rowText = (page, n) => said(page, `#bl-list [data-testid="backlog-issue"][data-n="${n}"]`);
const count = (hay, needle) => hay.split(needle).length - 1;

test('#404 a row shows the full title once: the run chip has the run\'s state, not the title again', async () => {
  const run = { runId: 'run-404', workflow: 'software-development.yaml', status: 'running', title: LONG_TITLE, issues: [{ number: 1, title: LONG_TITLE }] };
  const page = await screen('en', { data: syncedData([issue(1, { title: LONG_TITLE, column: 'doing', runs: [run] })]) });
  await listMode(page);
  const row = rowText(page, 1);
  assert.deepEqual([row.includes(LONG_TITLE), count(row, LONG_TITLE.slice(0, 30))], [true, 1], row);
});

test('#404 en: a row says its state in words: Open, Closed, Archived', async () => {
  const page = await screen('en', { data: syncedData([
    issue(1), issue(2, { state: 'closed', column: 'done' }), issue(3, { state: 'closed', column: 'done', labels: [{ name: 'archived' }] }),
  ]) });
  await listMode(page);
  await click(page, '#bl-filters [data-f="all"]');
  assert.deepEqual([1, 2, 3].map((n) => /\b(Open|Closed|Archived)\b/.exec(rowText(page, n))?.[1] || rowText(page, n)), ['Open', 'Closed', 'Archived']);
});

test('#404 pt-BR: a row says its state in Portuguese (Aberta / Fechada / Arquivada), not in English', async () => {
  const page = await screen('pt-BR', { data: syncedData([
    issue(1), issue(2, { state: 'closed', column: 'done' }), issue(3, { state: 'closed', column: 'done', labels: [{ name: 'archived' }] }),
  ]) });
  await listMode(page);
  await click(page, '#bl-filters [data-f="all"]');
  const rows = [1, 2, 3].map((n) => rowText(page, n));
  assert.deepEqual(
    [/Abert[ao]/.test(rows[0]), /Fechad[ao]/.test(rows[1]), /Arquivad[ao]/.test(rows[2]), rows.some((r) => /\b(Open|Closed|Archived)\b/.test(r))],
    [true, true, true, false], rows.join(' | '));
});

test('#404 "Updated" is one column header over the list, not a label repeated on each row', async () => {
  const page = await screen('en', { data: syncedData([issue(1), issue(2), issue(3)]) });
  await listMode(page);
  const view = said(page, '#view-backlog');
  const rows = [1, 2, 3].map((n) => rowText(page, n));
  assert.deepEqual([count(view, 'Updated'), rows.filter((r) => r.includes('Updated')).length], [1, 0], view);
});

test('#404 pt-BR: a local project\'s list and board never show the English "the platform"', async () => {
  const page = await screen('pt-BR', { repo: null, data: localData([localIssue(1), localIssue(2, { state: 'closed', column: 'done' })]) });
  await listMode(page);
  await click(page, '#bl-filters [data-f="all"]');
  await click(page, '#bl-list [data-n="1"] [data-act="toggle"]');
  const list = page.$('#bl-list').innerHTML;
  await click(page, '#bl-mode [data-mode="kanban"]');
  const board = page.$('#bl-list').innerHTML;
  assert.deepEqual([list.includes('the platform'), board.includes('the platform')], [false, false]);
});

test('#404 pt-BR: restoring an archived issue of a local project asks without the English "the platform"', async () => {
  const page = await screen('pt-BR', { repo: null, data: localData([
    localIssue(1), localIssue(2, { state: 'closed', column: 'done', labels: [{ name: 'archived' }] }),
  ]) });
  await listMode(page);
  await click(page, '#bl-filters [data-f="all"]');
  await click(page, '#bl-list [data-n="2"] [data-restore]');
  const message = said(page, '#confirm-message');
  assert.deepEqual([message.includes('#L-2'), message.includes('the platform')], [true, false], message);
});

for (const lang of ['en', 'pt-BR']) {
  test(`#404 ${lang}: the Epics tab of a project with no repository speaks of the local backlog and names no GitHub`, async () => {
    const page = await screen(lang, { repo: null, data: localData([localIssue(1)]) });
    await epicsTab(page);
    const text = said(page, '#bl-list');
    assert.deepEqual([/GitHub|GitLab/.test(text), text.includes(catalogs[lang]['platform.github.epic_help']), /local/i.test(text)], [false, false, true], text);
  });
}

test('#404 the Epics tab of a GitHub project keeps GitHub\'s epic help (guard)', async () => {
  const page = await screen('en', { data: syncedData([issue(1)]) });
  await epicsTab(page);
  assert.equal(said(page, '#bl-list').includes(catalogs.en['platform.github.epic_help']), true);
});

test('#404 the Epics tab of a GitLab project keeps GitLab\'s epic help (guard)', async () => {
  const GL = 'https://gitlab.com/o/lista';
  const page = await screen('en', { repo: GL, data: syncedData([issue(1)], { platform: 'gitlab', repo: GL }) });
  await epicsTab(page);
  const text = said(page, '#bl-list');
  assert.deepEqual([text.includes(catalogs.en['platform.gitlab.epic_help']), /local/i.test(text)], [true, false], text);
});

test('#404 the run column says the run\'s state, and the row still shows the title once', async () => {
  const run = { runId: 'run-405', workflow: 'software-development.yaml', status: 'running', title: 'Issue 1', issues: [{ number: 1, title: 'Issue 1' }] };
  const page = await screen('en', { data: syncedData([issue(1, { column: 'doing', runs: [run] })]) });
  await listMode(page);
  const row = rowText(page, 1);
  assert.deepEqual([row.includes('Running'), count(row, 'Issue 1')], [true, 1], row);
});

test('#404 with epics: still a single "Organize into epics…" on the Epics tab', async () => {
  const epics = [{ id: '#10', title: 'Epic Alpha', kind: 'issue', state: 'open', url: `${REPO}/issues/10`, members: [1] }];
  const page = await screen('en', { data: syncedData([issue(1, { epic: '#10' }), issue(2), issue(10, { title: 'Epic Alpha', labels: [{ name: 'epic' }], isEpic: true })], { epics }) });
  await epicsTab(page);
  const text = said(page, '#bl-list');
  assert.equal(count(text, 'Organize into epics…'), 1, text);
});

test('#404 no epics yet: one "Organize into epics…" and no "Auto-place new issues"', async () => {
  const page = await screen('en', { data: syncedData([issue(1), issue(2)]) });
  await epicsTab(page);
  const text = said(page, '#bl-list');
  assert.deepEqual([count(text, 'Organize into epics…'), text.includes('Auto-place new issues')], [1, false], text);
});

test('#404 once an epic exists, "Auto-place new issues" is offered (guard)', async () => {
  const epics = [{ id: '#10', title: 'Epic Alpha', kind: 'issue', state: 'open', url: `${REPO}/issues/10`, members: [1] }];
  const page = await screen('en', { data: syncedData([issue(1, { epic: '#10' }), issue(10, { title: 'Epic Alpha', labels: [{ name: 'epic' }], isEpic: true })], { epics }) });
  await epicsTab(page);
  assert.equal(said(page, '#bl-list').includes('Auto-place new issues'), true);
});

test('#404 the page tabs carry their counts after a middle dot: "Issues · 4" and "Epics · 0"', async () => {
  const page = await screen('en', { data: syncedData([issue(1), issue(2), issue(3), issue(4)]) });
  const tabs = said(page, '#bl-tabs');
  assert.deepEqual([/Issues\s*·\s*4\b/.test(tabs), /Epics\s*·\s*0\b/.test(tabs)], [true, true], tabs);
});
