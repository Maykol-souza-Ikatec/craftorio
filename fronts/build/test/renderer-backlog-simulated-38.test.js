// #38 acceptance, written before the code: a simulated local issue (`simulated: true`, filed in simulation on a project
// with no remote) is labelled as such in the Backlog (fronts/build/views/backlog/backlog.js) and on its roadmap card
// (backlog-roadmap.js); a regular issue has no such label. The Backlog offers one action that removes the simulated
// issues, and once a repository is added a simulated issue alone is not offered for filing on the platform.
// Through the whole page (agent-chat-page-harness, as renderer-backlog-file-local-35.test.js) with the engine's answers
// faked. Strings, counts and call lists only.
// Names the developer provides (the only new ones here):
// - data-testid="backlog-simulated-badge": the label on a simulated issue's Backlog row (text says simulated / simulada);
// - data-testid="roadmap-card-simulated": the label on a roadmap card holding a simulated issue;
// - data-testid="backlog-clear-simulated": the "remove the simulated issues" action, shown only when there are some;
//   its click (after the confirm modal's Yes, if it asks) calls api.clearSimulatedIssues(projectId)
//   (service channel 'backlog:clear-simulated').
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');

const REPO = 'https://github.com/o/receitas';
const issue = (number, title, extra = {}) => ({ number, title, state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', column: 'todo', url: null, local: true, ...extra });
const REGULAR = issue(1, 'Bolo de fubá');
const SIMULATED = issue(2, 'Pão de queijo', { simulated: true });
const localData = (issues, extra = {}) => ({ projectId: 'p1', platform: null, repo: null, local: true, syncedAt: null, issues, epics: [], ...extra });
const roadmapOf = (...numbers) => ({
  state: 'planned',
  stages: [{ id: 's1', title: 'Etapa 1', items: numbers.map((n) => ({ id: `i${n}`, workflow: 'issue.yaml', issues: [{ number: n, local: true }], status: 'planned' })) }],
});

async function screen(view, data, { repo = null, lang = 'en' } = {}) {
  const page = await loadPage({
    api: {
      listProjects: async () => [{ id: 'p1', name: 'receitas', folder: 'C:/ws/projects/receitas', exists: true, repo }],
      listPipelines: async () => [], listWorkflows: async () => [],
      getBacklog: async () => JSON.parse(JSON.stringify(data)), syncBacklog: async () => JSON.parse(JSON.stringify(data)),
      getSettings: async () => ({ language: { interface: lang } }),
      clearSimulatedIssues: async () => localData([REGULAR]),
    },
  });
  page.run(`showView('${view}')`);
  await settle(30);
  return page;
}
const all = (page, testid) => Array.from(page.document.querySelectorAll(`[data-testid="${testid}"]`));
const textsOf = (els) => els.map((el) => String(textOf(el) || '').trim());
// the Backlog row (data-testid backlog-issue) / roadmap card (roadmap-item) each label sits in, by its title
const holders = (els, testid) => els.map((el) => {
  let up = el;
  while (up && up.getAttribute?.('data-testid') !== testid) up = up.parentElement;
  return up ? String(textOf(up) || '') : '';
});

test('#38 the Backlog labels a simulated local issue as simulated, and only that row', async () => {
  const page = await screen('backlog', localData([REGULAR, SIMULATED]));
  const badges = all(page, 'backlog-simulated-badge');
  assert.equal(badges.length, 1, 'one simulated label');
  assert.match(textsOf(badges)[0], /simulat/i);
  assert.deepEqual(holders(badges, 'backlog-issue').map((t) => t.includes('Pão de queijo')), [true]);
});

test('#38 pt-BR: the simulated label on the Backlog row reads in Portuguese', async () => {
  const page = await screen('backlog', localData([REGULAR, SIMULATED]), { lang: 'pt-BR' });
  const badges = all(page, 'backlog-simulated-badge');
  assert.equal(badges.length, 1, 'one simulated label');
  assert.match(textsOf(badges)[0], /simulad/i);
});

test('#38 a Backlog with no simulated issue shows no simulated label and no remove-simulated action (guard)', async () => {
  const page = await screen('backlog', localData([REGULAR]));
  assert.deepEqual([all(page, 'backlog-simulated-badge').length, all(page, 'backlog-clear-simulated').length], [0, 0]);
});

test('#38 the roadmap card of a simulated issue is labelled simulated; the regular issue\'s card is not', async () => {
  const page = await screen('roadmap', localData([REGULAR, SIMULATED], { roadmap: roadmapOf(1, 2) }));
  assert.equal(all(page, 'roadmap-item').length, 2, 'both cards are drawn');
  const labels = all(page, 'roadmap-card-simulated');
  assert.deepEqual(holders(labels, 'roadmap-item').map((t) => [t.includes('Pão de queijo'), t.includes('Bolo de fubá')]), [[true, false]]);
});

test('#38 the Backlog with simulated issues offers one action that removes them (api.clearSimulatedIssues)', async () => {
  const page = await screen('backlog', localData([REGULAR, SIMULATED]));
  const button = page.$('[data-testid="backlog-clear-simulated"]');
  assert.equal(button === null, false, 'the remove-simulated action');
  button.click();
  await settle(20);
  page.$('#btn-confirm-yes').click(); // the confirm modal's Yes, if it asked (no effect otherwise)
  await settle(20);
  assert.deepEqual(page.callsTo('clearSimulatedIssues').map((a) => String(a[0])), ['p1']);
  assert.equal(page.errors.length, 0);
});

test('#38 with a repository, a simulated local issue alone is not offered for filing on the platform', async () => {
  const data = { projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-23T10:00:00Z', issues: [SIMULATED, issue(5, 'Platform issue', { url: `${REPO}/issues/5`, local: undefined })], epics: [] };
  const page = await screen('backlog', data, { repo: REPO });
  assert.equal(page.$('[data-testid="backlog-file-local"]') === null, true, 'no File on GitHub… alert');
});
