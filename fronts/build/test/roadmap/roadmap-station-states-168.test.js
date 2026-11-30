// #168 a Roadmap row's stations that did not run (views/backlog/backlog-roadmap.js: stationHtml, stationAvatars,
// stationWord, findingsHtml), drawn on the whole page (packages/ui-kit/test/agent-chat-page-harness.js, as #187's
// tests) with the bundled Security workflow as api.listWorkflows gives it. Acceptance tests, written before the code.
//
// The contract (shared with the E2E writer):
// - a station whose steps the item's inputs never reach (Security's Secret for a finding that is not a secret)
//   is `.rm-station.st-na`, data-state="na";
// - a station the run went past without entering stays `.rm-station.st-skipped` (data-state="skipped");
// - the station's hover card (`.rm-st-who`) names the state in words: skipped "not run", na "does not apply",
//   not reached "not reached" (matched case-insensitively in the card's text, not in an attribute);
// - a skipped or na station's card draws no would-be agents (no `.rp-av` in it); a not reached station's still does;
// - two findings with the same label are told apart: never two identical lines (a count, or lines that differ).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const H = require('../roadmap-status-helpers');

const SECURITY = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'security.yaml');
// the workflow as api.listWorkflows lists it: the loaded file with its file name (plain data, no engine objects)
const securityWorkflow = () => JSON.parse(JSON.stringify({ ...require('@craftorio/engine/engine/workflow').loadWorkflow(SECURITY), file: 'security.yaml' }));

const T0 = '2026-11-30T10:00:00.000Z';
const entry = (step, status = 'done', agent = step) => ({ step, status, ts: T0, durationMs: status === 'done' ? 60000 : undefined, agents: [{ agent, provider: 'claude', model: 'claude-sonnet-5', cost: 0.1, durationMs: 60000 }] });
const run = (progress, status = 'running') => ({ status, mock: true, startedAt: T0, workflow: 'security.yaml', progress, stepTimes: {}, history: 0 });
const item = (id, number, title, over = {}) => ({ id, status: 'running', workflow: 'security.yaml', workflowName: 'security', inputs: { kind: 'dependency' }, mock: true, issues: [H.ref(number, title)], runId: `r-${id}`, runs: [`r-${id}`], error: null, ...over });
const data = (items) => ({ roadmap: { state: 'running', pausedBy: null, error: null, stages: [{ id: 's1', name: '', note: '', items }] }, issues: [] });

// a run at Check (Fix done): Merge not reached yet
const AT_CHECK = () => run([entry('confirm_finding'), entry('fix_dependency', 'done', 'dependency_fixer'), entry('final_check', 'running')]);
// a leaked secret's run gone on to Merge without entering Secret
const PAST_SECRET = () => run([entry('confirm_finding'), entry('fix_secret', 'done', 'code_fixer'), entry('final_check'), entry('code_review', 'done', 'reviewer'), entry('suite'), entry('pr_open', 'running', 'ci_pusher')]);

// the Roadmap drawn in the page, once the workflows are listed (the first draw asks for them, the second uses them)
async function open(d) {
  const page = await loadPage({ api: { roadmapItem: async () => d, listWorkflows: async () => [securityWorkflow()] } });
  const R = page.sandbox.BacklogRoadmap;
  const host = page.$('#bl-list');
  const ctx = { projectId: null, setData() {}, setError() {}, render: () => { host.innerHTML = R.html(d, () => ctx.render(), { showAll: true, since: 'total' }); } };
  ctx.render();
  await settle();
  ctx.render();
  host.addEventListener('click', (e) => { R.onClick(e, ctx, d); });
  return { page, ctx };
}
const station = (s, id, name) => s.page.$(`#bl-list [data-testid="roadmap-item"][data-item="${id}"] [data-testid="roadmap-station"][data-step="${name}"]`);
// what a station shows, as primitives: its classes, its state, its card's words and how many avatars the card draws
function look(s, id, name) {
  const st = station(s, id, name);
  assert.ok(st, `the row ${id} draws the ${name} station`);
  const card = st.querySelector('.rm-st-who');
  return {
    classes: String(st.getAttribute('class') || '').split(/\s+/),
    state: st.getAttribute('data-state'),
    card: card ? textOf(card).replace(/\s+/g, ' ').trim() : '',
    avatars: card ? card.querySelectorAll('.rp-av').length : 0,
  };
}

test('#168 a dependency finding\'s Secret station does not apply: st-na, data-state="na"', async () => {
  const s = await open(data([item('i1', 1, 'Security: upgrade lodash', { run: AT_CHECK() })]));
  const secret = look(s, 'i1', 'Secret');
  assert.deepEqual([secret.state, secret.classes.includes('st-na'), secret.classes.includes('st-todo')], ['na', true, false]);
});

test('#168 a planned dependency finding (no run yet) already draws Secret as st-na', async () => {
  const s = await open(data([item('i1', 1, 'Security: upgrade lodash', { status: 'planned', runId: null, runs: [] })]));
  const secret = look(s, 'i1', 'Secret');
  assert.deepEqual([secret.state, secret.classes.includes('st-na')], ['na', true]);
});

test('#168 guard: a leaked secret\'s Secret station applies (not st-na) before it is reached', async () => {
  const s = await open(data([item('i1', 1, 'Security: rotate a token', { inputs: { kind: 'secret' }, run: AT_CHECK() })]));
  const secret = look(s, 'i1', 'Secret');
  assert.deepEqual([secret.state === 'na', secret.classes.includes('st-na')], [false, false]);
});

test('#168 a na station\'s card says "does not apply" and draws no would-be agents', async () => {
  const s = await open(data([item('i1', 1, 'Security: upgrade lodash', { run: AT_CHECK() })]));
  const secret = look(s, 'i1', 'Secret');
  assert.equal(/does not apply/i.test(secret.card), true, `the card names the state: "${secret.card}"`);
  assert.equal(secret.avatars, 0, 'no robots of the agents that would have worked there');
});

test('#168 a skipped station keeps st-skipped (not the not reached class); its card says "not run" and draws no would-be agents', async () => {
  const s = await open(data([item('i1', 1, 'Security: rotate a token', { inputs: { kind: 'secret' }, run: PAST_SECRET() })]));
  const secret = look(s, 'i1', 'Secret');
  assert.deepEqual([secret.state, secret.classes.includes('st-skipped'), secret.classes.includes('st-todo')], ['skipped', true, false]);
  assert.equal(/not run/i.test(secret.card), true, `the card names the state: "${secret.card}"`);
  assert.equal(/not reached/i.test(secret.card), false);
  assert.equal(secret.avatars, 0, 'no robots of the agents that would have worked there');
});

test('#168 a not reached station\'s card says "not reached" and still draws the agents that will work there', async () => {
  const s = await open(data([item('i1', 1, 'Security: upgrade lodash', { run: AT_CHECK() })]));
  const merge = look(s, 'i1', 'Merge');
  assert.equal(merge.state, 'todo');
  assert.equal(/not reached/i.test(merge.card), true, `the card names the state: "${merge.card}"`);
  assert.equal(merge.avatars > 0, true, 'the would-be agents are still drawn');
});

test('#168 two findings with the same label and different ids are told apart, not two identical lines', async () => {
  const label = 'lodash 4.17.0';
  const findings = [{ id: 'GHSA-aaaa-bbbb-cccc', label }, { id: 'GHSA-dddd-eeee-ffff', label }];
  const s = await open(data([item('i1', 1, 'Security: upgrade lodash', { run: AT_CHECK(), findings })]));
  const lines = Array.from(s.page.document.querySelectorAll('#bl-list [data-testid="roadmap-item"][data-item="i1"] [data-testid="roadmap-item-finding"]'))
    .filter((li) => !li.closest('[hidden]'))
    .map((li) => textOf(li).replace(/\s+/g, ' ').trim());
  assert.equal(lines.length > 0, true, 'the findings are drawn');
  assert.equal(new Set(lines).size, lines.length, `no line twice: ${JSON.stringify(lines)}`);
  const all = lines.join(' | ');
  const counted = lines.some((l) => /\b2\b/.test(l.split(label).join(' ')));
  const named = findings.every((f) => all.includes(f.id));
  assert.equal(counted || named, true, `a count of 2 or each finding's id: ${JSON.stringify(lines)}`);
});
