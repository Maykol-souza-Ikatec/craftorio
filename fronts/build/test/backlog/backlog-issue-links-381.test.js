// #381 the Backlog card shows an issue's dependency links: "depends on #328 · blocks #364". Acceptance test,
// written before the code.
// Seam: the whole page (agent-chat-page-harness, as backlog-row-markup.test.js) with the engine's answers faked;
// what the person sees: the text of [data-testid="backlog-issue-links"] in a list row and a kanban card.
// The interface this test assumes: an issue with `links: { dependsOn, blocks }` (or the `## Depends on` /
// `## Blocks` sections in its body) shows [data-testid="backlog-issue-links"]; without links there is none.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const REPO = 'https://github.com/o/lista';
const issue = (number, extra = {}) => ({
  number, title: `Issue ${number}`, state: 'open', column: 'todo', labels: [], assignees: [], author: 'eduardo', body: '',
  url: `${REPO}/issues/${number}`, createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-10T10:00:00Z',
  tasks: { done: 0, total: 0 }, runs: [], pullRequests: [], ...extra,
});
const syncedData = (issues) => ({ projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', issues, epics: [] });

async function screen(data) {
  const copy = async () => JSON.parse(JSON.stringify(data));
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
const mode = async (page, m) => {
  const el = page.$(`#bl-mode [data-mode="${m}"]`);
  assert.ok(el, `${m} mode button is on the page`);
  el.click();
  await settle(10);
};
const linksText = (page, sel) => {
  const el = page.$(sel);
  return el === null ? null : el.textContent.replace(/\s+/g, ' ').trim();
};
const LINKED = issue(362, { links: { dependsOn: [328], blocks: [364] } });

test('#381 a list row of an issue with links says "depends on #328 · blocks #364"', async () => {
  const page = await screen(syncedData([LINKED, issue(363)]));
  await mode(page, 'list');
  assert.equal(linksText(page, '#bl-list [data-testid="backlog-issue"][data-n="362"] [data-testid="backlog-issue-links"]'), 'depends on #328 \u00b7 blocks #364');
});

test('#381 a kanban card of an issue with links says "depends on #328 · blocks #364"', async () => {
  const page = await screen(syncedData([LINKED, issue(363)]));
  await mode(page, 'kanban');
  assert.equal(linksText(page, '#bl-list .bl-card[data-n="362"] [data-testid="backlog-issue-links"]'), 'depends on #328 \u00b7 blocks #364');
});

test('#381 links written only as body sections show on the row too', async () => {
  const page = await screen(syncedData([issue(362, { body: 'Intro.\n\n## Depends on\n- #328\n' })]));
  await mode(page, 'list');
  assert.equal(linksText(page, '#bl-list [data-n="362"] [data-testid="backlog-issue-links"]'), 'depends on #328');
});

test('#381 an issue without links has no links element, in the list or the board', async () => {
  const page = await screen(syncedData([issue(363, { body: 'Related: #379' })]));
  await mode(page, 'list');
  const inList = page.$('#bl-list [data-n="363"] [data-testid="backlog-issue-links"]') === null;
  await mode(page, 'kanban');
  const inBoard = page.$('#bl-list [data-n="363"] [data-testid="backlog-issue-links"]') === null;
  assert.deepEqual([inList, inBoard], [true, true]);
});
