// #162: applying the Product Owner's plan in the drawer (views/backlog/backlog-po.js apply) carries the group's
// own estimates (`estimated`) to the roadmap, where they become complexity:n labels: "Add all to the roadmap"
// (api.proposeRoadmap items) and a group's own button (BacklogActions.roadmapGroup). A simulated answer
// (message model 'simulated') never sends them: made-up numbers never become labels.
// Harness: backlog-po-785-harness.js (the whole page, the drawer open; `added` collects the groups).
const test = require('node:test');
const assert = require('node:assert/strict');
const productOwner = require('@craftorio/engine/domains/po/product-owner');
const { FEATURE, QUICK, RUN_DEFAULTS, plain, openDrawer, click } = require('../backlog-po-785-harness');

// the harness' issue #7, unlabeled: the PO's estimate (1) counts
const ISSUE7 = { number: 7, state: 'open', title: 'Index the notes', url: 'https://example.test/7', labels: [], body: 'x'.repeat(200) };

function history(model) {
  const raw = { summary: 'O plano.', groups: [{ name: 'Notes', issues: [7], workflow: 'feature.yaml', reason: 'Same files.', stage: 1, complexity_estimates: [{ issue: 7, complexity: 1 }] }], conflicts: [], enrich: [] };
  const answer = productOwner.normalizeAnswer(raw, { issues: [ISSUE7], history: [], workflows: [FEATURE, QUICK], runDefaults: RUN_DEFAULTS });
  return plain([
    { role: 'user', text: 'Analyse the backlog', ts: '2026-11-05T10:00:00.000Z' },
    { role: 'po', text: answer.summary, ts: '2026-11-05T10:01:00.000Z', answer, model, costUsd: 0 },
  ]);
}

const estimatesOf = (list) => (list || []).map((e) => `${e.issue}:${e.complexity}`);

async function addAll(model) {
  const proposals = [];
  const page = await openDrawer({ history: history(model), api: { proposeRoadmap: async (_id, proposal) => { proposals.push(plain(proposal)); return { roadmap: { state: 'planned', stages: [] }, dropped: [] }; } } });
  await click(page, page.$('#po-log [data-po-act="roadmap-all"]'), 'Add all to the roadmap');
  return proposals.flatMap((p) => (p.stages || []).flatMap((s) => s.items || []));
}

async function addGroup(model) {
  const page = await openDrawer({ history: history(model) });
  await click(page, page.$('#po-log .po-group [data-po-act="roadmap"]'), 'the group\'s roadmap button');
  return page.added;
}

test('#162 Add all: a real answer sends each item\'s estimates', { timeout: 30000 }, async () => {
  const items = await addAll('claude-opus-5-5');
  assert.deepEqual([items.length, estimatesOf(items[0]?.estimated)], [1, ['7:1']]);
});

test('#162 Add all: a simulated answer sends no estimates', { timeout: 30000 }, async () => {
  const items = await addAll('simulated');
  assert.deepEqual([items.length, estimatesOf(items[0]?.estimated)], [1, []]);
});

test('#162 a group\'s button: a real answer passes the estimates to the roadmap', { timeout: 30000 }, async () => {
  const added = await addGroup('claude-opus-5-5');
  assert.deepEqual([added.length, estimatesOf(added[0]?.estimated)], [1, ['7:1']]);
});

test('#162 a group\'s button: a simulated answer passes no estimates', { timeout: 30000 }, async () => {
  const added = await addGroup('simulated');
  assert.deepEqual([added.length, estimatesOf(added[0]?.estimated)], [1, []]);
});
