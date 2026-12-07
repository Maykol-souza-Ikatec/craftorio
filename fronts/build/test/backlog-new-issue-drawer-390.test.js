// #403 #405 (#390), the review round's behaviours on the whole page (agent-chat-page-harness, as
// backlog-acceptance-390.test.js), the engine's answers faked:
// - the New issue drawer: an accepted start empties the form (text, type, breaking); a refused start leaves the
//   Start drawer open with the text and keeps the text in New issue; with no issue workflow in the workspace it starts
//   nothing and the Start drawer stays on what it fell back to; the run note says real or simulated;
// - the Roadmap's Product Owner proposal panel (BacklogRoadmapProposal): it keeps its text across redraws of the same
//   project and closes and forgets it for another project.
// Seams: what the page shows, what it sends to api.startRun, and BacklogRoadmapProposal's public functions.
// Expected texts come from the catalogs. Strings only (no DOM node handed to an assertion).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const catalogs = Object.fromEntries(['en', 'pt-BR'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'packages', 'shared', 'i18n', `${l}.json`), 'utf8'))]));
const text = (lang, key) => {
  assert.equal(typeof catalogs[lang][key], 'string', `${lang} has ${key}`);
  return catalogs[lang][key];
};
const issue = { number: 1, title: 'Exportar a lista', state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', local: true, url: null, column: 'todo' };
const localData = (extra = {}) => ({ projectId: 'p1', platform: null, repo: null, local: true, syncedAt: null, issues: [issue], epics: [], ...extra });
const ISSUE = {
  file: 'issue.yaml', name: 'issue', category: 'plan', steps: [], agents: {},
  inputs: {
    request: { label: 'Request', type: 'string', default: '' },
    project_path: { label: 'Project folder', type: 'string', required: true },
    issue_type: { label: 'Type', type: 'string', default: '' },
    breaking: { label: 'Breaking', type: 'boolean', default: false },
  },
};
const OTHER = { file: 'write-doc.yaml', name: 'write-doc', category: 'plan', steps: [], agents: {}, inputs: { request: { label: 'Request', type: 'string', default: '' }, project_path: { label: 'Project folder', type: 'string', required: true } } };

async function screen({ view = 'backlog', lang = 'en', workflows = [ISSUE], settings = {}, simulationOnly = true, startRun = null, data = localData() } = {}) {
  const started = [];
  const page = await loadPage({
    api: {
      appInfo: () => ({ simulationOnly }),
      listProjects: async () => [{ id: 'p1', name: 'lista de compras', folder: 'C:/ws/projects/lista', exists: true, repo: null }],
      listPipelines: async () => [], listWorkflows: async () => JSON.parse(JSON.stringify(workflows)),
      getBacklog: async () => JSON.parse(JSON.stringify(data)), syncBacklog: async () => JSON.parse(JSON.stringify(data)),
      getSettings: async () => ({ language: { interface: lang }, ...settings }),
      setSettings: async (s) => ({ language: { interface: lang }, ...settings, ...s }),
      startRun: async (spec) => { started.push(JSON.parse(JSON.stringify(spec))); if (startRun) return startRun(spec); return { runId: `run-${started.length}` }; },
    },
  });
  page.run(`showView('${view}')`);
  await settle(30);
  assert.equal(page.errors.length, 0, page.errors.map((e) => `${e.script || ''} ${e.message}`).join('; '));
  return { page, started };
}

async function openNewIssue(page) {
  page.$('#btn-bl-new-issue').click();
  await settle(30);
  assert.equal(page.$('#ni-drawer').getAttribute('aria-hidden'), 'false', 'the New issue drawer is open');
}
// Create issue: a submit button tied to the form by form="" (the test DOM only submits an enclosing form)
async function createIssue(page) {
  page.$('#ni-form').requestSubmit();
  await settle(60);
}
const checkedType = (page) => page.$('#ni-drawer input[name="new-issue-type"]:checked')?.value ?? null;
const startDrawerOpen = (page) => !!page.$('#drawer')?.classList.contains('open');

test('#403 an accepted start empties the form: the next New issue opens with no text, Other and not breaking', async () => {
  const { page, started } = await screen();
  await openNewIssue(page);
  page.$('#ni-text').value = 'Ordenar a lista por corredor';
  page.$('#ni-drawer input[name="new-issue-type"][value="fix"]').click();
  page.$('#ni-breaking').click();
  await createIssue(page);
  assert.equal(started.length, 1);
  assert.equal(started[0].inputs.issue_type, 'fix');
  assert.equal(page.$('#ni-drawer').getAttribute('aria-hidden'), 'true', 'closed after the start');
  await openNewIssue(page);
  assert.equal(page.$('#ni-text').value, '');
  assert.equal(checkedType(page), '');
  assert.equal(page.$('#ni-breaking').checked, false);
});

test('#403 a refused start leaves the Start drawer open with the text, and New issue keeps the text', async () => {
  const { page, started } = await screen({ startRun: () => { throw new Error('the engine refused the run'); } });
  await openNewIssue(page);
  page.$('#ni-text').value = 'Ordenar a lista por corredor';
  await createIssue(page);
  assert.equal(started.length, 1, 'the start was tried');
  assert.equal(page.$('#ni-drawer').getAttribute('aria-hidden'), 'true', 'New issue hands over to the Start drawer');
  assert.equal(startDrawerOpen(page), true, 'the Start drawer shows the refusal');
  assert.match(page.$('#start-error').textContent, /the engine refused the run/);
  assert.equal(page.$('#in-request').value, 'Ordenar a lista por corredor');
  await openNewIssue(page);
  assert.equal(page.$('#ni-text').value, 'Ordenar a lista por corredor', 'the text is not lost');
});

test('#403 with no issue workflow in the workspace, Create issue starts nothing and the Start drawer stays open', async () => {
  const { page, started } = await screen({ workflows: [OTHER] });
  await openNewIssue(page);
  page.$('#ni-text').value = 'Ordenar a lista por corredor';
  await createIssue(page);
  assert.equal(started.length, 0, 'no run started on another workflow');
  assert.equal(page.$('#ni-drawer').getAttribute('aria-hidden'), 'true');
  assert.equal(startDrawerOpen(page), true);
  assert.notEqual(page.$('#wf-select').value, 'issue.yaml');
});

// (the language repaint of the drawer, ViewRegistry.redrawMarkup, needs a DOM walker the test DOM lacks: not tested here)
test('#403 the run note says a real run, or a simulated one in Simulation mode', async () => {
  const real = await screen({ simulationOnly: false });
  await openNewIssue(real.page);
  assert.equal(real.page.$('[data-testid="new-issue-run-note"]').textContent.trim(), text('en', 'start_drawer.real_run_note'));
  const sim = await screen({ simulationOnly: false, settings: { simulationMode: true } });
  await openNewIssue(sim.page);
  assert.equal(sim.page.$('[data-testid="new-issue-run-note"]').textContent.trim(), text('en', 'backlog_po.note_simulated'));
});

// ---- #405 the Product Owner proposal panel ---------------------------------------------------
const roadmap = { state: 'planned', stages: [{ id: 's1', title: 'Etapa 1', items: [{ id: 'i1', workflow: 'issue.yaml', number: 1, status: 'planned' }] }] };

test('#405 the proposal panel keeps its text for the same project and forgets it for another project', async () => {
  const { page } = await screen({ view: 'roadmap', data: localData({ roadmap }) });
  page.$('[data-testid="roadmap-ask-po"]').click();
  await settle(30);
  const field = page.$('#rm-proposal');
  assert.equal(field === null, false, 'the panel is open');
  field.value = '{"stages":[]}';
  field.dispatchEvent(new page.dom.classes.Event('input', { bubbles: true }));
  const P = page.sandbox.BacklogRoadmapProposal;
  // a redraw of the same project: still open, the text drawn back
  P.buttonHtml('p1');
  assert.equal(P.isOpen(), true);
  const fieldText = (html) => /<textarea id="rm-proposal"[^>]*>([^<]*)<\/textarea>/.exec(html)?.[1] ?? null;
  assert.equal(fieldText(P.panelHtml()), '{&quot;stages&quot;:[]}');
  // another project: closed, and reopened it is empty
  assert.match(P.buttonHtml('p2'), /aria-expanded="false"/);
  assert.equal(P.isOpen(), false);
  assert.equal(P.panelHtml(), '');
  P.toggle();
  assert.equal(fieldText(P.panelHtml()), '');
  P.close();
});
