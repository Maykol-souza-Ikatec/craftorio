// #552 (#453): the Backlog's search finds a local issue by its key. A local issue reads "L-<n>"
// (RoadmapModel.issueLabel); typing that key in the search shows that local issue, not the platform issue
// with the same number ("#3"), and BacklogActions.focusIssue("L-3") (what an Oracle link to L-3 calls)
// narrows the list to that one issue, not to L-30.
// Seam: the whole page (agent-chat-page-harness) with the engine's backlog answer faked: a project with a
// repository whose backlog holds platform issues and local ones; what the list shows after the search.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const REPO = 'https://github.com/o/lista';
const issue = (number, title, extra = {}) => ({ number, title, state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', column: 'todo', url: `${REPO}/issues/${number}`, ...extra });
const local = (number, title) => issue(number, title, { local: true, url: null });
const DATA = {
  projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', epics: [],
  issues: [issue(3, 'Exportar a lista'), local(3, 'Importar uma planilha'), local(30, 'Ordenar por preço'), issue(12, 'Compartilhar a lista')],
};

async function backlog() {
  const copy = async () => JSON.parse(JSON.stringify(DATA));
  const page = await loadPage({
    api: {
      listProjects: async () => [{ id: 'p1', name: 'lista de compras', folder: 'C:/ws/projects/lista', exists: true, repo: REPO }],
      listPipelines: async () => [], listWorkflows: async () => [],
      getBacklog: copy, syncBacklog: copy,
      getSettings: async () => ({ language: { interface: 'en' } }),
    },
  });
  page.run("showView('backlog')");
  await settle(30);
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''} ${e.message}`).join('; '));
  return page;
}
// the issues the list shows, by their key (RoadmapModel.issueKey: 3 for "#3", "L-3" for a local one)
const shownKeys = (page) => Array.from(page.document.querySelectorAll('#bl-list [data-testid="backlog-issue"]')).map((el) => el.getAttribute('data-key'));

test('#552 the Backlog lists the platform and the local issues before a search (the guard)', { timeout: 60000 }, async () => {
  const page = await backlog();
  assert.deepEqual(shownKeys(page).sort(), ['12', '3', 'L-3', 'L-30']);
});

test('#552 searching the Backlog for "L-3" finds the local issue L-3, not the platform issue #3', { timeout: 60000 }, async () => {
  const page = await backlog();
  const input = page.$('#bl-search');
  input.value = 'L-3';
  input.oninput({ target: input });
  await settle(10);
  const keys = shownKeys(page);
  assert.ok(keys.includes('L-3'), `the local issue L-3 is listed: ${keys.join(', ')}`);
  assert.ok(!keys.includes('3'), `the platform issue #3 is not: ${keys.join(', ')}`);
  assert.ok(!keys.includes('12'), `nor an issue with no "L-3" in it: ${keys.join(', ')}`);
});

test('#552 BacklogActions.focusIssue("L-3") (an Oracle link to L-3) shows that one local issue', { timeout: 60000 }, async () => {
  const page = await backlog();
  page.run("window.BacklogActions.focusIssue('L-3'); showView('backlog')");
  await settle(20);
  assert.equal(page.$('#bl-search').value, 'L-3 ');
  assert.deepEqual(shownKeys(page), ['L-3']);
});

test('#552 BacklogActions.focusIssue(3) (an Oracle link to #3) still shows the platform issue #3 alone', { timeout: 60000 }, async () => {
  const page = await backlog();
  page.run("window.BacklogActions.focusIssue(3); showView('backlog')");
  await settle(20);
  assert.equal(page.$('#bl-search').value, '#3 ');
  assert.deepEqual(shownKeys(page), ['3']);
});
