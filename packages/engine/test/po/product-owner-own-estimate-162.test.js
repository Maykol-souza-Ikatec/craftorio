// #162 acceptance, written before the code: the Product Owner sizes a group with its own estimate of an
// unlabeled issue (the answer's `complexity_estimates`) instead of the default 3; the context warning
// follows the group's workflow `max_total_context` (60M by default, 40M keeps the old threshold of 7);
// a group over the strategy's cap carries `overCap: true`; the size warnings are in the interface language.
// Seam: product-owner.js normalizeAnswer (raw answer -> normalized groups) and ANSWER_SCHEMA.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const productOwner = require('@craftorio/engine/domains/po/product-owner');
const poCalibration = require('@craftorio/shared/po-calibration');

test.afterEach(() => I18n.setLanguage('en'));

const SPEED = poCalibration.STEPS.find((s) => s.name === 'Speed').level;
const WF = 'feature.yaml';
const issue = (number, complexity = null) => ({
  number, state: 'open', title: `Issue ${number}`, body: 'x'.repeat(200),
  labels: complexity == null ? [] : [{ name: `complexity:${complexity}` }],
});
const groupOf = (issues, extra = {}) => ({ name: 'G', issues, workflow: WF, reason: 'same files', stage: 1, ...extra });
function normalize(group, issues, opts = {}) {
  const raw = { summary: 'ok', groups: [group], conflicts: [], enrich: [] };
  return productOwner.normalizeAnswer(raw, { issues, history: [], workflows: [{ file: WF }], ...opts }).groups[0];
}

// ---- A. the answer schema ---------------------------------------------------------------------------

// #207: `issue` is the platform's number or a local issue's "L-<n>" key
test('#162 A the answer schema has complexity_estimates: an array of { issue: integer or "L-<n>", complexity: integer }', () => {
  const field = productOwner.ANSWER_SCHEMA.properties.groups.items.properties.complexity_estimates;
  assert.deepEqual(
    [field?.type, field?.items?.properties?.issue?.type, field?.items?.properties?.complexity?.type],
    ['array', ['integer', 'string'], 'integer'],
  );
});

// ---- B. the PO's own estimate ---------------------------------------------------------------------------

test('#162 B three unlabeled issues estimated 1 each: complexity 3, no warning, even at Speed', () => {
  const g = normalize(
    groupOf([1, 2, 3], { complexity_estimates: [{ issue: 1, complexity: 1 }, { issue: 2, complexity: 1 }, { issue: 3, complexity: 1 }] }),
    [issue(1), issue(2), issue(3)],
    { calibration: SPEED },
  );
  assert.equal(g.complexity, 3);
  assert.deepEqual(g.warnings, []);
});

test('#162 B the estimated issues are listed in group.estimated', () => {
  const g = normalize(
    groupOf([1, 2], { complexity_estimates: [{ issue: 1, complexity: 1 }, { issue: 2, complexity: 2 }] }),
    [issue(1), issue(2)],
  );
  assert.deepEqual(g.estimated, [{ issue: 1, complexity: 1 }, { issue: 2, complexity: 2 }]);
});

test('#162 B a labeled issue keeps its label: the estimate is ignored (guard)', () => {
  const g = normalize(groupOf([1], { complexity_estimates: [{ issue: 1, complexity: 1 }] }), [issue(1, 4)]);
  assert.equal(g.complexity, 4);
});

test('#162 B a labeled issue is not listed in group.estimated; an unlabeled one without estimate counts 3 and is guessed', () => {
  const g = normalize(
    groupOf([1, 2, 3], { complexity_estimates: [{ issue: 1, complexity: 1 }, { issue: 2, complexity: 1 }] }),
    [issue(1, 4), issue(2), issue(3)],
  );
  assert.deepEqual([g.complexity, g.guessed, g.estimated], [4 + 1 + 3, true, [{ issue: 2, complexity: 1 }]]);
});

// ---- C. the context warning follows the workflow's max_total_context ---------------------------------------

const contextWarnings = (g) => g.warnings.filter((w) => /context/i.test(w));

test('#162 C at 60M a group of complexity 9 has no context warning', () => {
  const g = normalize(groupOf([1, 2, 3]), [issue(1, 3), issue(2, 3), issue(3, 3)], { workflows: [{ file: WF, max_total_context: '60M' }] });
  assert.equal(g.complexity, 9);
  assert.deepEqual(contextWarnings(g), []);
});

test('#162 C a workflow without max_total_context counts as 60M: complexity 9 has no context warning', () => {
  const g = normalize(groupOf([1, 2, 3]), [issue(1, 3), issue(2, 3), issue(3, 3)], { workflows: [{ file: WF }] });
  assert.deepEqual(contextWarnings(g), []);
});

test('#162 C still warns about the context limit: complexity 12 at 60M, complexity 7 at 40M (guard)', () => {
  const at60 = normalize(groupOf([1, 2, 3]), [issue(1, 4), issue(2, 4), issue(3, 4)], { workflows: [{ file: WF, max_total_context: '60M' }] });
  const at40 = normalize(groupOf([1, 2]), [issue(1, 3), issue(2, 4)], { workflows: [{ file: WF, max_total_context: '40M' }] });
  const warns = (g) => g.warnings.some((w) => /context limit/i.test(w));
  assert.deepEqual([at60.complexity, warns(at60), at40.complexity, warns(at40)], [12, true, 7, true], JSON.stringify([at60.warnings, at40.warnings]));
});

// ---- D. over the strategy's cap ------------------------------------------------------------------------------

test('#162 D a group over the Speed cap keeps its "over 6" warning and gets overCap: true', () => {
  const g = normalize(groupOf([1, 2]), [issue(1, 4), issue(2, 4)], { calibration: SPEED });
  assert.deepEqual([g.complexity, g.warnings.some((w) => /over 6/.test(w)), g.overCap], [8, true, true]);
});

test('#162 D a group within the cap has no overCap true (guard)', () => {
  const g = normalize(groupOf([1]), [issue(1, 4)], { calibration: SPEED });
  assert.notEqual(g.overCap, true);
});

// ---- E. pt-BR ---------------------------------------------------------------------------------------------

test('#162 E pt-BR: the context warning is in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const g = normalize(groupOf([1, 2, 3]), [issue(1, 4), issue(2, 4), issue(3, 4)]);
  const shown = JSON.stringify(g.warnings);
  assert.deepEqual([/Complexidade 12/.test(shown), /likely to hit|context limit/.test(shown)], [true, false], shown);
});

test('#162 E pt-BR: the test-time warning has no English', () => {
  I18n.setLanguage('pt-BR');
  const g = normalize(groupOf([1, 2]), [issue(1, 2), issue(2, 3)]);
  const shown = JSON.stringify(g.warnings);
  assert.deepEqual([g.warnings.length > 0, /test step/i.test(shown)], [true, false], shown);
});
