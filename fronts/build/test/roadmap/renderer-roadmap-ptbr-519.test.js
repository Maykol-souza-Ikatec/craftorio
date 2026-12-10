// #519: in pt-BR the Roadmap showed the engine's English lines: the paused banner ("Stage 1: #9 failed. Resume its
// run…") and an item's line ("Skipped by the owner.", "Every issue is closed."). The engine names each line's
// catalog key (errorKey, errorParams: packages/engine/domains/roadmap/roadmap.js); the screen
// (fronts/build/views/backlog/backlog-roadmap.js) shows the key's text while the stored line is still its English,
// and a line written otherwise as it came. Loaded in a vm sandbox as renderer-backlog-roadmap.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHOW_ALL = { showAll: true, since: 'total' };

function loadRoadmap() {
  const sandbox = {
    esc, state: {}, errMsg: (e) => String(e?.message || e), simulationMode: () => false,
    confirmDialog: async () => true, keptWorkDialog: async () => null, choiceDialog: async () => null,
    fmtDur: (ms) => (ms == null ? 'unknown' : `${Math.round(ms / 1000)}s`), robotAvatar: () => '', agentLabel: (a) => a,
    PERSON_SVG: '', ENGINE_SVG: '', progressChip: (c) => esc(c.name), ChainModel: { chainBadgesHtml: () => '' }, scheduleRender: () => {},
    document: { querySelector: () => null, querySelectorAll: () => [] },
    api: { listWorkflows: async () => [] },
    setTimeout, clearTimeout,
  };
  sandbox.window = sandbox;
  vm.createContext(withI18n(sandbox));
  for (const src of [
    read('packages', 'ui-kit', 'status-pill.js'), read('packages', 'ui-kit', 'estimates.js'), read('packages', 'shared', 'run-progress-model.js'),
    read('packages', 'shared', 'default-workflow.js'), read('packages', 'shared', 'run-inputs.js'), read('packages', 'shared', 'roadmap-model.js'),
    read('packages', 'ui-kit', 'workflow-inputs.js'), read('packages', 'ui-kit', 'menu.js'),
    fs.readFileSync(pageFileOf('views/backlog/backlog-roadmap-base.js'), 'utf8'),
    ['views/backlog/backlog-roadmap-meters.js', 'views/backlog/backlog-roadmap.js'].map((f) => fs.readFileSync(pageFileOf(f), 'utf8')).join('\n'),
  ]) vm.runInContext(src, sandbox);
  return sandbox.window.BacklogRoadmap;
}

const item = (over) => ({ id: 'it1', status: 'skipped', workflow: 'w.yaml', runId: null, issues: [{ number: 1, title: 'A', url: 'u' }], ...over });
const itemHtml = (x) => loadRoadmap().html({ roadmap: { state: 'planned', pausedBy: null, stages: [{ id: 'st1', name: '', note: '', items: [x] }] }, issues: [] }, () => {}, SHOW_ALL);

test.afterEach(() => I18n.setLanguage('en'));

test('#519 pt-BR: an item skipped by the owner reads in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const html = itemHtml(item({ error: 'Skipped by the owner.', errorKey: 'roadmap_text.skipped_by_the_owner' }));
  assert.match(html, />Pulado por você\.</);
  assert.doesNotMatch(html, /Skipped by the owner/);
});

test('#519 pt-BR: an item whose line changed after the key was written shows the line as it is', () => {
  I18n.setLanguage('pt-BR');
  const html = itemHtml(item({ error: 'A live run has the issue.', errorKey: 'roadmap_text.every_issue_is_closed' }));
  assert.match(html, />A live run has the issue\.</);
});

test('#519 English: the item keeps the engine\'s line', () => {
  const html = itemHtml(item({ error: 'Every issue is closed.', errorKey: 'roadmap_text.every_issue_is_closed' }));
  assert.match(html, />Every issue is closed\.</);
});

test('#519 pt-BR: the paused banner reads in Portuguese, the failed item\'s own line too', () => {
  I18n.setLanguage('pt-BR');
  const failed = { id: 'it1', status: 'failed', workflow: 'w.yaml', runId: 'r1', issues: [{ number: 9, title: 'A', url: 'u' }], error: 'Every issue is closed.', errorKey: 'roadmap_text.every_issue_is_closed' };
  const error = 'Stage 1: #9 failed. Resume its run, retry or skip the item, or stop the roadmap. Every issue is closed.';
  const data = {
    roadmap: { state: 'paused', pausedBy: 'it1', error, errorKey: 'roadmap_text.paused_failed_error', errorParams: { stage: 'Stage 1', items: '#9', error: 'Every issue is closed.' }, stages: [{ id: 'st1', name: '', note: '', items: [failed] }] },
    issues: [],
  };
  const [alert] = loadRoadmap().alerts(data, { projectId: 'p1', render: () => {} });
  assert.equal(alert.text, 'Stage 1: #9 falhou. Retome a execução, tente de novo ou pule o item, ou pare o roadmap. Todas as issues estão fechadas.');
});
