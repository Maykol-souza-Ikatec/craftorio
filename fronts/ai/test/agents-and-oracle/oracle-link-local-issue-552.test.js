// #552 (#453): an Oracle link to a local issue opens that one issue. The Oracle's answers link a local
// issue's key ("L-3", RoadmapModel.issueLabel) as they link "#<n>": OracleChatModel.linkPieces finds it in
// plain text and linkTarget gives { kind: 'issue', number: 'L-3' }; following it (oracle.js follow) calls
// BacklogActions.focusIssue('L-3'), and the Backlog shows the local issue L-3 alone (not #3, not L-30).
// Seams: the model on plain strings; then the whole page (agent-chat-page-harness, as oracle-messages.test.js)
// with an Oracle answer naming L-3 (decorate() links it), the link clicked, and the Backlog's list read.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const M = require('../../views/oracle/oracle-chat-model.js');

test.afterEach(() => I18n.setLanguage('en'));

test('#552 linkTarget: "L-<n>" is a local issue, its key as its number; "#<n>" stays a platform number', () => {
  assert.deepEqual(M.linkTarget('L-3'), { kind: 'issue', number: 'L-3' });
  assert.deepEqual(M.linkTarget('#3'), { kind: 'issue', number: 3 });
});

test('#552 linkPieces: an "L-<n>" in an answer becomes a link, not one inside a longer word', () => {
  assert.deepEqual(M.linkPieces('Done: L-3 and #12.'), [{ text: 'Done: ' }, { text: 'L-3', href: 'L-3' }, { text: ' and ' }, { text: '#12', href: '#12' }, { text: '.' }]);
  assert.deepEqual(M.linkPieces('URL-3, HTML-5 and L-3x'), [{ text: 'URL-3, HTML-5 and L-3x' }]);
});

const REPO = 'https://github.com/o/lista';
const issue = (number, title, extra = {}) => ({ number, title, state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', column: 'todo', url: `${REPO}/issues/${number}`, ...extra });
const local = (number, title) => issue(number, title, { local: true, url: null });
const BACKLOG = {
  projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', epics: [],
  issues: [issue(3, 'Exportar a lista'), local(3, 'Importar uma planilha'), local(30, 'Ordenar por preço')],
};
const ANSWER = { id: 'a1', ts: '2026-12-08T10:05:00.000Z', role: 'oracle', text: 'The next one to plan is L-3, then #12.' };

test('#552 clicking an Oracle link to L-3 opens the Backlog on the local issue L-3 alone', { timeout: 60000 }, async () => {
  const copy = async () => JSON.parse(JSON.stringify(BACKLOG));
  const api = {
    listProjects: async () => [{ id: 'p1', name: 'lista de compras', folder: 'C:/ws/projects/lista', exists: true, repo: REPO }],
    listPipelines: async () => [], listWorkflows: async () => [],
    getBacklog: copy, syncBacklog: copy,
    getSettings: async () => ({ language: { interface: 'en' } }),
    oracleHistory: async () => [],
  };
  const page = await loadPage({ api });
  page.sandbox.NodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  // mini-dom has no TreeWalker: a small one over its nodes, so decorate() turns the answer's text into links
  page.document.createTreeWalker = (root, _show, filter) => {
    const texts = [];
    (function walk(n) { for (const c of Array.from(n.childNodes || [])) { if (c.nodeType === 3) { if (filter.acceptNode(c) === 1) texts.push(c); } else walk(c); } })(root);
    const w = { currentNode: null, nextNode: () => { w.currentNode = texts.shift() || null; return !!w.currentNode; } };
    return w;
  };
  api.oracleHistory = async () => [ANSWER]; // after the page's own stubs are in (oracle-messages.test.js's order)
  page.run("state.view = 'workflows'");
  page.sandbox.OracleChat.open();
  await settle(20);
  const link = page.$('#oracle-drawer .oracle-md a[href="L-3"]');
  assert.equal(link === null, false, 'the answer\'s L-3 is an Oracle link');
  assert.deepEqual(JSON.parse(link.getAttribute('data-oracle-link')), { kind: 'issue', number: 'L-3' });
  assert.equal(link.getAttribute('title'), 'Open L-3 in the Backlog');
  link.click();
  await settle(30);
  assert.equal(page.run('state.view'), 'backlog');
  assert.equal(page.$('#bl-search').value, 'L-3 ');
  const keys = Array.from(page.document.querySelectorAll('#bl-list [data-testid="backlog-issue"]')).map((el) => el.getAttribute('data-key'));
  assert.deepEqual(keys, ['L-3']);
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''} ${e.message}`).join('; '));
});
