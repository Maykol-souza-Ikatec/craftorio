// #389 acceptance (written after the code): a Backlog row opens and closes from the keyboard.
// Seam: the whole page (agent-chat-page-harness) with the engine's backlog faked; what the list shows.
// The row's toggle must be a real <button> (Enter and Space press it natively) carrying aria-expanded, and the
// focus stays on it after the list redraws. Strings and booleans only in assertions.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const issue = (n, title) => ({ number: n, title, state: 'open', labels: [], assignees: [], body: `Body of ${n}`, tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', local: true, url: null, column: 'todo' });
const DATA = { projectId: 'p1', platform: null, repo: null, local: true, syncedAt: null, issues: [issue(1, 'Exportar a lista'), issue(2, 'Importar a lista')], epics: [] };

async function backlog() {
  const copy = async () => JSON.parse(JSON.stringify(DATA));
  const page = await loadPage({
    api: {
      listProjects: async () => [{ id: 'p1', name: 'lista', folder: 'C:/ws/projects/lista', exists: true, repo: null }],
      getBacklog: copy, syncBacklog: copy, getSettings: async () => ({ language: { interface: 'en' } }),
    },
  });
  page.run("showView('backlog')");
  await settle(30);
  return page;
}

const rowOf = (page, title) => Array.from(page.document.querySelectorAll('#bl-list .bl-issue'))
  .find((r) => String(r.querySelector('.bl-title')?.textContent || '').trim() === title);
const toggleOf = (page, title) => rowOf(page, title)?.querySelector('.bl-title');

test('#389 each Backlog row has a title button with aria-expanded="false" while closed', async () => {
  const page = await backlog();
  const rows = Array.from(page.document.querySelectorAll('#bl-list .bl-issue'));
  assert.equal(rows.length, 2);
  const titles = rows.map((r) => r.querySelector('.bl-title'));
  assert.deepEqual(titles.map((b) => String(b?.tagName)), ['BUTTON', 'BUTTON'], 'a native button: Enter and Space press it');
  assert.deepEqual(titles.map((b) => b?.getAttribute('aria-expanded')), ['false', 'false']);
  assert.deepEqual(titles.map((b) => String(b?.getAttribute('type'))), ['button', 'button']);
});

test('#389 pressing the title opens the row, says so with aria-expanded and keeps the focus on it', async () => {
  const page = await backlog();
  const button = toggleOf(page, 'Exportar a lista');
  button.focus();
  button.click();
  await settle(10);
  const opened = toggleOf(page, 'Exportar a lista');
  assert.equal(opened.getAttribute('aria-expanded'), 'true');
  assert.match(String(rowOf(page, 'Exportar a lista').textContent), /Body of 1/, 'the details are shown');
  assert.equal(toggleOf(page, 'Importar a lista').getAttribute('aria-expanded'), 'false', 'the other row stays closed');
  assert.equal(page.document.activeElement === opened, true, 'the keyboard is still on the title after the redraw');
});

test('#389 pressing the title again closes the row', async () => {
  const page = await backlog();
  toggleOf(page, 'Exportar a lista').click();
  await settle(10);
  toggleOf(page, 'Exportar a lista').click();
  await settle(10);
  assert.equal(toggleOf(page, 'Exportar a lista').getAttribute('aria-expanded'), 'false');
  assert.doesNotMatch(String(rowOf(page, 'Exportar a lista').textContent), /Body of 1/);
});
