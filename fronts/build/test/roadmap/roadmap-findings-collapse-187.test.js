// #187 a Security run's findings on its Roadmap row (views/backlog/backlog-roadmap.js, findingsHtml), drawn on
// the whole page (packages/ui-kit/test/agent-chat-page-harness.js, as #807's tests). Acceptance tests,
// written before the code.
//
// The contract (shared with the E2E writer):
// - the list stays `roadmap-item-findings`, one `roadmap-item-finding` per shown line;
// - the same label (package and version) is one line, with "×<count>" when it repeats
//   ("brace-expansion 1.1.11 ×8"), in the order of its first finding;
// - more than 3 lines: the first 3 are shown (the others are not drawn, or drawn hidden) and a button
//   `roadmap-item-findings-toggle` reads "Show more (+n)" (pt-BR "Ver mais (+n)"), n = the merged lines
//   not shown; clicking it shows every line and it reads "Show less"; 3 lines or fewer: no toggle;
// - the choice is kept per row across redraws (live updates, polling), like the open rows; the toggle does
//   not open the row's panel and is not draggable (draggable="false", like the titles' links).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const H = require('../roadmap-status-helpers');

const finding = (label, i) => ({ id: `GHSA-${label.replace(/\W/g, '')}-${i}`, label });
const findings = (labels) => labels.map(finding);
const item = (id, number, title, over = {}) => ({ id, status: 'running', workflow: 'w.yaml', workflowName: 'w', inputs: {}, mock: true, issues: [H.ref(number, title)], runId: `r-${id}`, runs: [`r-${id}`], error: null, ...over });
const data = (items) => ({ roadmap: { state: 'running', pausedBy: null, error: null, stages: [{ id: 's1', name: '', note: '', items }] }, issues: [] });

// run #85's package: 21 findings, 10 distinct labels (brace-expansion ×8, nanoid ×4, picomatch ×2, 7 once)
const RUN_85 = findings([
  'postcss 8.4.31', 'brace-expansion 1.1.11', 'picomatch 2.3.1', 'nanoid 3.3.6', 'brace-expansion 1.1.11',
  'minimatch 3.0.4', 'brace-expansion 1.1.11', 'cross-spawn 7.0.3', 'nanoid 3.3.6', 'brace-expansion 1.1.11',
  'semver 5.7.1', 'brace-expansion 1.1.11', 'picomatch 2.3.1', 'ws 8.13.0', 'nanoid 3.3.6',
  'brace-expansion 1.1.11', 'braces 3.0.2', 'brace-expansion 1.1.11', 'nanoid 3.3.6', 'micromatch 4.0.5',
  'brace-expansion 1.1.11',
]);

// the Roadmap drawn in the page, redrawn by ctx.render() (as a poll would)
async function open(d, { language } = {}) {
  const page = await loadPage({ api: { roadmapItem: async () => d } });
  if (language) page.sandbox.I18n.setLanguage(language);
  const R = page.sandbox.BacklogRoadmap;
  const host = page.$('#bl-list');
  const ctx = { projectId: 'p1', setData() {}, setError() {}, render: () => { host.innerHTML = R.html(d, () => {}, { showAll: true, since: 'total' }); } };
  ctx.render();
  host.addEventListener('click', (e) => { R.onClick(e, ctx, d); });
  return { page, ctx };
}
const row = (s, id) => s.page.$(`#bl-list [data-testid="roadmap-item"][data-item="${id}"]`);
const inRow = (s, id, testid) => s.page.$(`#bl-list [data-testid="roadmap-item"][data-item="${id}"] [data-testid="${testid}"]`);
// the finding lines a person sees: drawn and not hidden
const shown = (s, id) => Array.from(s.page.document.querySelectorAll(`#bl-list [data-testid="roadmap-item"][data-item="${id}"] [data-testid="roadmap-item-finding"]`))
  .filter((li) => !li.closest('[hidden]'))
  .map((li) => textOf(li).replace(/\s+/g, ' ').replace(/\s*×\s*/g, ' ×').trim()); // the count may be its own element
const toggleText = (s, id) => { const b = inRow(s, id, 'roadmap-item-findings-toggle'); return b ? textOf(b).replace(/\s+/g, ' ').trim() : null; };

test('#187 three findings or fewer show as today, with no Show more', async () => {
  const s = await open(data([item('i1', 1, 'Security: upgrade 3 packages', { findings: findings(['postcss 8.4.31', 'nanoid 3.3.6', 'ws 8.13.0']) })]));
  assert.deepEqual(shown(s, 'i1'), ['postcss 8.4.31', 'nanoid 3.3.6', 'ws 8.13.0']);
  assert.equal(inRow(s, 'i1', 'roadmap-item-findings-toggle') === null, true, 'no toggle under 4 lines');
});

test('#187 21 findings with repeats: 3 merged lines and "Show more (+7)"', async () => {
  const s = await open(data([item('i85', 85, 'Security: upgrade 11 packages', { findings: RUN_85 })]));
  assert.deepEqual(shown(s, 'i85'), ['postcss 8.4.31', 'brace-expansion 1.1.11 ×8', 'picomatch 2.3.1 ×2']);
  assert.equal(toggleText(s, 'i85'), 'Show more (+7)');
});

test('#187 Show more lists every merged line once, then Show less folds them back', async () => {
  const s = await open(data([item('i85', 85, 'Security: upgrade 11 packages', { findings: RUN_85 })]));
  inRow(s, 'i85', 'roadmap-item-findings-toggle').click();
  await settle();
  assert.deepEqual(shown(s, 'i85'), [
    'postcss 8.4.31', 'brace-expansion 1.1.11 ×8', 'picomatch 2.3.1 ×2', 'nanoid 3.3.6 ×4', 'minimatch 3.0.4',
    'cross-spawn 7.0.3', 'semver 5.7.1', 'ws 8.13.0', 'braces 3.0.2', 'micromatch 4.0.5',
  ]);
  assert.equal(toggleText(s, 'i85'), 'Show less');
  inRow(s, 'i85', 'roadmap-item-findings-toggle').click();
  await settle();
  assert.deepEqual([shown(s, 'i85').length, toggleText(s, 'i85')], [3, 'Show more (+7)']);
});

test('#187 an expanded list stays expanded when the Roadmap redraws, per row', async () => {
  const s = await open(data([
    item('i85', 85, 'Security: upgrade 11 packages', { findings: RUN_85 }),
    item('i86', 86, 'Security: upgrade 10 packages', { findings: RUN_85.slice() }),
  ]));
  inRow(s, 'i85', 'roadmap-item-findings-toggle').click();
  await settle();
  s.ctx.render(); // a live update / poll
  await settle();
  assert.deepEqual([shown(s, 'i85').length, toggleText(s, 'i85')], [10, 'Show less']);
  assert.deepEqual([shown(s, 'i86').length, toggleText(s, 'i86')], [3, 'Show more (+7)']);
});

test('#187 Show more does not open the row\'s panel and does not start a drag', async () => {
  const s = await open(data([item('i85', 85, 'Security: upgrade 11 packages', { findings: RUN_85 })]));
  const toggle = inRow(s, 'i85', 'roadmap-item-findings-toggle');
  assert.equal(toggle.getAttribute('draggable'), 'false');
  toggle.click();
  await settle();
  const panel = inRow(s, 'i85', 'roadmap-item-panel');
  assert.deepEqual([row(s, 'i85').hasAttribute('data-open'), panel.hasAttribute('hidden'), inRow(s, 'i85', 'roadmap-item-toggle').getAttribute('aria-expanded')], [false, true, 'false']);
});

test('#187 pt-BR: the toggle reads "Ver mais (+n)"', async () => {
  const s = await open(data([item('i85', 85, 'Security: upgrade 11 packages', { findings: RUN_85 })]), { language: 'pt-BR' });
  assert.equal(toggleText(s, 'i85'), 'Ver mais (+7)');
});

test('#187 labels are escaped, merged lines included', async () => {
  const evil = '<img src=x onerror=alert(1)> 1.0.0';
  const s = await open(data([item('i1', 1, 'Security: upgrade', { findings: findings([evil, evil]) })]));
  assert.equal(s.page.$('#bl-list [data-testid="roadmap-item-findings"] img') === null, true, 'no element from a label');
  assert.deepEqual(shown(s, 'i1'), [`${evil} ×2`]);
});

test('#187 a long repeated label keeps the whole label in its line\'s tooltip (the line is cut with "…")', async () => {
  const long = '@scope/a-very-long-package-name-that-the-row-cuts-with-an-ellipsis 10.20.30-beta.4';
  const s = await open(data([item('i1', 1, 'Security: upgrade', { findings: findings([long, long, long]) })]));
  const li = inRow(s, 'i1', 'roadmap-item-finding');
  assert.equal((li.getAttribute('title') || '').startsWith(long), true, 'the title names the whole label');
  assert.deepEqual(shown(s, 'i1'), [`${long} ×3`]);
});

test('#187 a row without findings draws no findings list; its title and error keep their place', async () => {
  const s = await open(data([item('i1', 1, 'Login page', { status: 'failed', error: 'Run r-i1 failed' })]));
  assert.equal(inRow(s, 'i1', 'roadmap-item-findings') === null, true);
  const cell = s.page.$('#bl-list [data-item="i1"] .rm-cell-run');
  assert.deepEqual([/Login page/.test(textOf(cell)), /Run r-i1 failed/.test(textOf(cell))], [true, true]);
});

test('#187 the title stays above the findings and the error below them', async () => {
  const s = await open(data([item('i85', 85, 'Security: upgrade 11 packages', { status: 'failed', error: 'Run r-i85 failed', findings: RUN_85 })]));
  const text = textOf(s.page.$('#bl-list [data-item="i85"] .rm-cell-run'));
  const [title, first, more, error] = ['Security: upgrade 11 packages', 'postcss 8.4.31', 'Show more (+7)', 'Run r-i85 failed'].map((x) => text.indexOf(x));
  assert.deepEqual([title >= 0, title < first, first < more, more < error], [true, true, true, true]);
});
