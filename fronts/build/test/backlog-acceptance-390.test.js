// #390 acceptance (#403 #404 #405), written after the code from the issue's criteria: the whole Backlog / Roadmap page
// (agent-chat-page-harness, as backlog-local-view-39-73.test.js) with the engine's answers faked, in English and
// Português (Brasil). Seams: what the page shows and what it sends to api.startRun.
// - #403: New issue opens a dialog titled "New issue" with a labelled description field and one primary button
//   ("Create issue"), and Create issue starts the issue workflow (issue.yaml) with the text as its request;
// - #404: a row shows the issue's title once (the run chip next to it does not repeat it) and its state as text; the
//   Epics tab of a local project names no GitHub, a GitHub project keeps the GitHub help;
// - #405: the Roadmap's counters never show a bare stage total next to "0 stages"; its header action is not New issue;
//   the Product Owner proposal field has a visible label.
// Expected texts come from the catalogs. Strings only (no DOM node handed to an assertion).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const LANGS = ['en', 'pt-BR'];
const catalogs = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'packages', 'shared', 'i18n', `${l}.json`), 'utf8'))]));
const text = (lang, key) => {
  assert.equal(typeof catalogs[lang][key], 'string', `${lang} has ${key}`);
  return catalogs[lang][key];
};
const REPO = 'https://github.com/o/lista';
const TITLE = 'Exportar a lista de compras em CSV com as quantidades';
const issue = (extra = {}) => ({ number: 1, title: TITLE, state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', ...extra });
const localData = (extra = {}) => ({ projectId: 'p1', platform: null, repo: null, local: true, syncedAt: null, issues: [issue({ local: true, url: null, column: 'todo' })], epics: [], ...extra });
const syncedData = (extra = {}) => ({ projectId: 'p1', platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', issues: [issue({ url: `${REPO}/issues/1`, column: 'todo' })], epics: [], ...extra });
const ISSUE = {
  file: 'issue.yaml', name: 'issue', category: 'plan', steps: [], agents: {},
  inputs: {
    request: { label: 'Request', type: 'string', default: '' },
    project_path: { label: 'Project folder', type: 'string', required: true },
    git_platform: { type: 'string', enum: ['gh', 'gl'], default: 'gh', label: 'Platform', options: { gh: 'GitHub', gl: 'GitLab' } },
  },
};

async function screen(view, lang, { repo = null, data = repo ? syncedData() : localData() } = {}) {
  const started = [];
  const copy = async () => JSON.parse(JSON.stringify(data));
  const page = await loadPage({
    api: {
      listProjects: async () => [{ id: 'p1', name: 'lista de compras', folder: 'C:/ws/projects/lista', exists: true, repo }],
      listPipelines: async () => [], listWorkflows: async () => JSON.parse(JSON.stringify([ISSUE])),
      getBacklog: copy, syncBacklog: copy,
      getSettings: async () => ({ language: { interface: lang } }),
      setSettings: async (s) => ({ language: { interface: lang }, ...s }),
      startRun: async (spec) => { started.push(JSON.parse(JSON.stringify(spec))); return { runId: `run-${started.length}` }; },
    },
  });
  page.run(`showView('${view}')`);
  await settle(30);
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''} ${e.message}`).join('; '));
  return { page, started };
}

const isHidden = (el) => el.hidden || el.classList.contains('hidden');
function visibleText(node) {
  if (!node || (node.nodeType === 1 && isHidden(node))) return '';
  if (node.nodeType === 3) return node.data;
  return Array.from(node.childNodes || []).map(visibleText).join(' ');
}
const shownText = (page, sel) => visibleText(page.$(sel)).replace(/\s+/g, ' ').trim();
const count = (haystack, needle) => haystack.split(needle).length - 1;
const texts = (page, sel) => Array.from(page.document.querySelectorAll(sel)).map((el) => el.textContent.trim());
// Create issue is a submit button tied to the form by its form="" attribute (it sits in the drawer's footer): a browser
// submits that form on its click; the test DOM only submits an enclosing form, so the form is submitted as the click would
function createIssue(page) {
  const btn = page.$('[data-testid="new-issue-create"]');
  const form = btn.closest('form') || page.$(`#${btn.getAttribute('form')}`);
  assert.equal(form === null, false, 'Create issue submits a form');
  form.requestSubmit();
}

for (const lang of LANGS) {
  // ---- #403 New issue ------------------------------------------------------------------------
  test(`#403 ${lang}: New issue opens a dialog titled "New issue" (not the Start drawer) with a labelled field and one primary button`, async () => {
    const { page } = await screen('backlog', lang);
    page.$('#btn-bl-new-issue').click();
    await settle(30);
    const dialog = page.$('[role="dialog"][data-testid="new-issue-drawer"]');
    assert.equal(dialog === null, false, 'a dialog');
    assert.equal(dialog.getAttribute('aria-hidden'), 'false', 'shown');
    assert.equal(page.$('#drawer')?.classList.contains('open') ?? false, false, 'not the Start drawer');
    const titleId = dialog.getAttribute('aria-labelledby');
    assert.equal(page.$(`#${titleId}`).textContent.trim(), text(lang, 'backlog_new_issue.title'));
    // the description field has a label that names it
    const field = page.$('[data-testid="new-issue-text"]');
    const label = page.$(`label[for="${field.id}"]`);
    assert.equal(label === null, false, 'the field has a <label for>');
    assert.equal(label.textContent.trim(), text(lang, 'backlog_new_issue.what'));
    // one primary button in the dialog, Create issue
    const primaries = Array.from(dialog.querySelectorAll('.btn.primary')).map((b) => b.textContent.trim());
    assert.deepEqual(primaries, [text(lang, 'backlog_new_issue.create')]);
  });

  test(`#403 ${lang}: Create issue files the issue through the issue workflow with the text written`, async () => {
    const { page, started } = await screen('backlog', lang);
    page.$('#btn-bl-new-issue').click();
    await settle(30);
    page.$('[data-testid="new-issue-text"]').value = 'Ordenar a lista por corredor';
    createIssue(page);
    await settle(60);
    assert.equal(started.length, 1, 'one run started');
    assert.equal(started[0].file, 'issue.yaml');
    assert.equal(started[0].inputs.request, 'Ordenar a lista por corredor');
    assert.equal(page.$('#ni-drawer').getAttribute('aria-hidden'), 'true', 'the New issue drawer closes');
  });

  test(`#403 ${lang}: Create issue with an empty description starts nothing and says why`, async () => {
    const { page, started } = await screen('backlog', lang);
    page.$('#btn-bl-new-issue').click();
    await settle(30);
    createIssue(page);
    await settle(30);
    assert.equal(started.length, 0);
    assert.equal(shownText(page, '[data-testid="new-issue-error"]').length > 0, true, 'an error is shown');
  });

  // ---- #404 rows and Epics ------------------------------------------------------------------
  test(`#404 ${lang}: a row with a run shows the issue's title once and its state as text`, async () => {
    const run = { runId: 'r1', workflow: 'feature.yaml', status: 'running', title: TITLE, task: TITLE, request: TITLE };
    const { page } = await screen('backlog', lang, { data: localData({ issues: [issue({ local: true, url: null, column: 'todo', runs: [run] })] }) });
    const row = shownText(page, '#bl-list [data-testid="backlog-issue"]');
    assert.equal(count(row, TITLE), 1, row);
    assert.equal(shownText(page, '#bl-list [data-testid="backlog-issue-state"]'), text(lang, 'backlog.state_open'));
  });

  test(`#404 ${lang}: the Epics tab of a local project mentions no GitHub`, async () => {
    const { page } = await screen('backlog', lang);
    page.$('#bl-tabs [data-bl-tab="epics"]').click();
    await settle(30);
    const said = shownText(page, '#bl-list');
    assert.equal(said.length > 0, true, 'the Epics view is drawn');
    assert.doesNotMatch(said, /GitHub|GitLab/);
  });

  test(`#404 ${lang}: the Epics tab of a GitHub project still shows the GitHub help (guard)`, async () => {
    const { page } = await screen('backlog', lang, { repo: REPO });
    page.$('#bl-tabs [data-bl-tab="epics"]').click();
    await settle(30);
    assert.match(shownText(page, '#bl-list'), /GitHub/);
  });

  test(`#404 ${lang}: the Epics tab with no epic has one "Organize into epics" button and no auto-place option`, async () => {
    const { page } = await screen('backlog', lang);
    page.$('#bl-tabs [data-bl-tab="epics"]').click();
    await settle(30);
    const organize = text(lang, 'backlog.organize_into_epics');
    assert.deepEqual(texts(page, '#bl-list button').filter((s) => s === organize), [organize]);
    assert.equal(shownText(page, '#bl-list').includes(text(lang, 'backlog.auto_place_new_issues')), false);
  });

  // ---- #405 Roadmap header -------------------------------------------------------------------
  const roadmap = { state: 'planned', stages: [{ id: 's1', title: 'Etapa 1', items: [
    { id: 'i1', workflow: 'issue.yaml', number: 1, status: 'done' },
    { id: 'i2', workflow: 'issue.yaml', number: 2, status: 'done' },
  ] }] };

  test(`#405 ${lang}: a roadmap whose only stage is done shows no "0 stages" next to a stage total`, async () => {
    const { page } = await screen('roadmap', lang, { data: localData({ roadmap }) });
    const stats = shownText(page, '[data-testid="roadmap-stats"]');
    assert.equal(stats.length > 0, true, 'the counters are drawn');
    const labels = texts(page, '[data-testid="roadmap-stat-label"]');
    // no bare stage total ("Stages 1", the report's label) next to "… in 0 stages" (a literal: the key may be gone)
    assert.equal(labels.includes(lang === 'en' ? 'Stages' : 'Etapas'), false, labels.join(', '));
    // Done says the 2 items it counts
    const values = texts(page, '[data-testid="roadmap-stat-value"]');
    assert.equal(values.some((v) => /\b2\b/.test(v)), true, values.join(' | '));
    // Spent carries a unit, not a bare dash
    const spentAt = labels.indexOf(text(lang, 'backlog_roadmap.stat_spent'));
    assert.notEqual(spentAt, -1, labels.join(', '));
    assert.notEqual(values[spentAt], '—');
  });

  test(`#405 ${lang}: the Roadmap's header action is not "New issue"`, async () => {
    const { page } = await screen('roadmap', lang, { data: localData({ roadmap }) });
    assert.notEqual(page.$('#btn-bl-new-issue').textContent.trim(), text(lang, 'backlog.new_issue'));
  });

  test(`#405 ${lang}: the Product Owner proposal field has a visible label`, async () => {
    const { page } = await screen('roadmap', lang, { data: localData({ roadmap }) });
    page.$('[data-testid="roadmap-ask-po"]').click();
    await settle(30);
    const field = page.$('#rm-proposal');
    assert.equal(field === null, false, 'the proposal field is shown');
    const label = page.$('label[for="rm-proposal"]');
    assert.equal(label === null, false, 'a <label for="rm-proposal">');
    assert.equal(visibleText(label).trim().length > 0, true, 'the label has visible text');
  });
}
