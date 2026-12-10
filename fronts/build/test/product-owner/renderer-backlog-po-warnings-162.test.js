// #162 acceptance, written before the code: in the Product Owner's drawer (views/backlog/backlog-po.js
// groupHtml), a group over the strategy's cap (`overCap: true`, set by the engine's normalizeAnswer) keeps
// its roadmap button, enabled, labelled "Put on the roadmap anyway" (pt-BR "Colocar no roadmap mesmo
// assim"); a group within the cap keeps the plain label; the group's warnings box is
// data-testid="po-group-warning", role "note", and never disables the roadmap button.
// Harness: backlog-po-785-harness.js (the whole page, the drawer open on "demo"; `added` collects the
// groups put on the roadmap). The answer is built by the engine's normalizeAnswer at the Speed step;
// `overCap` is set on the answer explicitly so these tests depend on the renderer only.
const test = require('node:test');
const assert = require('node:assert/strict');
const productOwner = require('@craftorio/engine/domains/po/product-owner');
const poCalibration = require('@craftorio/shared/po-calibration');
const { FEATURE, QUICK, RUN_DEFAULTS, plain, openDrawer, click, byTestId, textOf } = require('../backlog-po-785-harness');

const SPEED = poCalibration.STEPS.find((s) => s.name === 'Speed').level;
// the harness' issue #7 (the Backlog's data); here sized by its label for the answer
const issue7 = (complexity) => ({ number: 7, state: 'open', title: 'Index the notes', url: 'https://example.test/7', labels: [{ name: `complexity:${complexity}` }], body: 'x'.repeat(200) });

/** A conversation whose answer has one group of issue #7 at `complexity`, planned at Speed (cap 6). */
function history(complexity) {
  const raw = { summary: 'O plano.', groups: [{ name: 'Notes', issues: [7], workflow: 'feature.yaml', reason: 'Same files.', stage: 1 }], conflicts: [], enrich: [] };
  const answer = productOwner.normalizeAnswer(raw, { issues: [issue7(complexity)], history: [], workflows: [FEATURE, QUICK], runDefaults: RUN_DEFAULTS, calibration: SPEED });
  const over = complexity > poCalibration.step(SPEED).maxComplexity;
  answer.groups = answer.groups.map(({ overCap: _o, ...g }) => (over ? { ...g, overCap: true } : g));
  return plain([
    { role: 'user', text: 'Analisar o backlog e propor runs', ts: '2026-11-05T10:00:00.000Z' },
    { role: 'po', text: answer.summary, ts: '2026-11-05T10:01:00.000Z', answer, costUsd: 0 },
  ]);
}

const card = (page) => page.$('#po-log .po-group');
const roadmapButton = (page) => card(page)?.querySelector('[data-po-act="roadmap"]') ?? null;

test('#162 pt-BR: a group over the cap shows "Colocar no roadmap mesmo assim", enabled, and clicking it puts the group on the roadmap', { timeout: 30000 }, async () => {
  const page = await openDrawer({ history: history(8), language: 'pt-BR' });
  const btn = roadmapButton(page);
  const label = textOf(btn);
  const disabled = btn ? btn.hasAttribute('disabled') : null;
  await click(page, btn, 'the group\'s roadmap button');
  assert.deepEqual(
    [/mesmo assim/.test(label), disabled, page.added.length, Array.from(page.added[0]?.issues || [])],
    [true, false, 1, [7]],
    label,
  );
});

test('#162 en: a group over the cap\'s roadmap button says "anyway"', { timeout: 30000 }, async () => {
  const page = await openDrawer({ history: history(8) });
  assert.match(textOf(roadmapButton(page)), /anyway/i);
});

test('#162 pt-BR: a group within the cap keeps the plain "Colocar no roadmap" (guard)', { timeout: 30000 }, async () => {
  const page = await openDrawer({ history: history(2), language: 'pt-BR' });
  const label = textOf(roadmapButton(page));
  assert.deepEqual([label.includes('Colocar no roadmap'), /mesmo assim/.test(label)], [true, false], label);
});

test('#162 pt-BR: the group\'s warnings box is po-group-warning with role note, and the roadmap button stays enabled', { timeout: 30000 }, async () => {
  const page = await openDrawer({ history: history(8), language: 'pt-BR' });
  const box = byTestId(card(page), 'po-group-warning');
  const btn = roadmapButton(page);
  assert.deepEqual(
    [box === null, box?.getAttribute('role') ?? null, textOf(box) === '', btn === null, btn ? btn.hasAttribute('disabled') : null],
    [false, 'note', false, false, false],
  );
});
