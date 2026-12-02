// #215 the Backlog issue menu's "Enrich in Documents" (data-testid="backlog-enrich") leads to Documents, a lab
// screen: with Developer mode off (the default) the entry is shown disabled (aria-disabled) with a reason that names
// the Developer mode switch, and pressing it starts no run; with Developer mode on it is enabled. Through the real
// Backlog screen (renderer-app-harness.js), the menu opened by its ⋯ button (data-menu).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ISSUE = {
  number: 7, title: 'Spec the export', state: 'open', column: 'todo', labels: [], assignees: [], author: 'eduardo', body: '',
  url: 'https://github.com/o/r/issues/7', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-10T00:00:00Z',
  tasks: { total: 0, done: 0 }, runs: [], pullRequests: [],
};
const DATA = { platform: 'github', syncedAt: '2026-10-01T00:00:00Z', issues: [ISSUE], epics: [] };

async function backlog(developerMode, calls) {
  const app = loadApp({
    storage: { 'craftorio.backlogProject': 'p1', 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode }),
      getBacklog: async () => DATA,
      syncBacklog: async () => DATA,
      startRun: async () => { calls.push('startRun'); return { runId: 'r1' }; },
    },
  });
  await app.boot();
  app.run("showView('backlog')");
  await app.settle(10);
  await app.click('#bl-mode', { dataset: { mode: 'list' } });
  const key = (String(app.el('#bl-list').innerHTML).match(/data-menu="([^"]+)"/) || [])[1];
  assert.equal(typeof key, 'string', 'the issue row has its ⋯ menu button (data-menu)');
  await clickList(app, { menu: key });
  return { app, key };
}

// a click on the list's ⋯ button / menu entry, handled by the list's own click handler only: the harness's target is
// #bl-list itself, so the document's "a click outside closes the menu" listeners (backlog.js, Menu.bindMenu) would
// take it for a click outside the menu and close it at once, which a real click inside the menu never does
async function clickList(app, dataset, attrs = {}) {
  const target = app.el('#bl-list');
  Object.assign(target.dataset, dataset);
  Object.assign(target.attrs, attrs);
  await target.onclick({ type: 'click', target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
  await app.settle(10);
}

// the rendered "Enrich in Documents" entry's opening tag, or ''
const enrichTag = (app) => (String(app.el('#bl-list').innerHTML).match(/<[a-z]+\b[^>]*data-testid="backlog-enrich"[^>]*>/) || [''])[0];

test('#215 Developer mode off: the menu shows Enrich in Documents disabled, with a reason naming Developer mode', async () => {
  const { app } = await backlog(false, []);
  const tag = enrichTag(app);
  assert.notEqual(tag, '', 'the menu shows data-testid="backlog-enrich"');
  assert.match(tag, /aria-disabled="true"/);
  assert.match(text(tag.match(/title="([^"]*)"/)?.[1] || ''), /Developer mode/);
});

test('#215 Developer mode off: pressing the disabled Enrich in Documents starts no run and opens no lab screen', async () => {
  const calls = [];
  const { app, key } = await backlog(false, calls);
  await clickList(app, { enrich: key }, { 'aria-disabled': 'true' });
  assert.deepEqual(calls, []);
  assert.notEqual(app.run('state.view'), 'docs');
});

test('#215 Developer mode on: Enrich in Documents is enabled', async () => {
  const { app } = await backlog(true, []);
  const tag = enrichTag(app);
  assert.notEqual(tag, '', 'the menu shows data-testid="backlog-enrich"');
  assert.doesNotMatch(tag, /aria-disabled="true"/);
});
