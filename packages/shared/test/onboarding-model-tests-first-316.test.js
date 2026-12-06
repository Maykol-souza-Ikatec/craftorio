// #316: step 3's Feature / Fix cards say what the run does (packages/shared/onboarding-model.js and its texts in
// packages/shared/i18n/en.json, pt-BR.json). A `*-e2e` variant is test_order e2e_first, which in feature.yaml means
// tests first (the acceptance tests from the issue before the code); the E2E scenarios are off on a project with no
// E2E suite. So on a unit-only project the cards read "Tests first" / "Code first" and promise no E2E; with an E2E
// suite they name it; fix.yaml runs no E2E, so a unit-only fix row offers no "…, then E2E" card. The values stay
// `*-e2e` / `*-code` (saved projects and runs do not change); a project without tests keeps fix_notests (#844).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../onboarding-model');
const I18n = require('../i18n');

const UNIT = { mode: 'local', ci: 'none', tests: 'unit' };
const E2E = { mode: 'local', ci: 'none', tests: 'unit+e2e' };
const NONE = { mode: 'local', ci: 'none', tests: 'none' };
const row = (profile, id) => load().suggestWorkflows(profile).suggestions.find((s) => s.id === id);
const labels = (r, lang = 'en') => r.choices.map((c) => I18n.t(c.label, undefined, lang));

test('#316 unit-only project: the Feature cards read "Tests first" / "Code first", no E2E, values unchanged', () => {
  const feature = row(UNIT, 'feature');
  assert.deepEqual(feature.choices.map((c) => c.value).sort(), ['local-code', 'local-e2e', 'remote-code', 'remote-e2e']);
  for (const text of labels(feature)) assert.doesNotMatch(text, /E2E/i, `"${text}" promises no E2E`);
  const label = (v) => I18n.t(feature.choices.find((c) => c.value === v).label, undefined, 'en');
  assert.match(label('local-e2e'), /tests first/i);
  assert.match(label('local-code'), /code first/i);
  for (const text of labels(feature, 'pt-BR')) assert.doesNotMatch(text, /E2E/i, `pt-BR "${text}" promises no E2E`);
});

test('#316 unit-only project: the Fix row offers no "…, then E2E" card (fix.yaml runs no E2E)', () => {
  const fix = row(UNIT, 'fix');
  assert.ok(fix.choices.some((c) => c.value === fix.value), 'the suggested value is one of the cards');
  for (const text of labels(fix)) assert.doesNotMatch(text, /E2E/i, `"${text}" promises no E2E`);
  for (const text of labels(fix, 'pt-BR')) assert.doesNotMatch(text, /E2E/i, `pt-BR "${text}" promises no E2E`);
});

test('#316 unit-only project: the Feature reason says what Code first runs, not "unit tests only"', () => {
  const feature = row(UNIT, 'feature');
  const text = I18n.t(feature.reason.params.tests, undefined, 'en');
  assert.doesNotMatch(text, /unit tests only/i);
  assert.match(text, /acceptance tests/i);
});

test('#316 project with an E2E suite: the tests-first Feature card names both tests first and E2E', () => {
  const feature = row(E2E, 'feature');
  const text = I18n.t(feature.choices.find((c) => c.value === 'local-e2e').label, undefined, 'en');
  assert.match(text, /tests first/i);
  assert.match(text, /E2E/);
});

test('#316 a saved variant keeps a label on the project\'s Workflows cards, never promising E2E for the feature', () => {
  const M = load();
  assert.equal(I18n.t(M.variantLabelOf('feature', 'remote-e2e'), undefined, 'en'), 'Remote PR · tests first');
  assert.equal(I18n.t(M.variantLabelOf('feature', 'fork-code'), undefined, 'en'), 'Fork PR · code first');
  assert.ok(M.variantLabelOf('fix', 'local-e2e'), 'a fix saved as local-e2e before #316 still has a label');
  assert.equal(M.variantLabelOf('ci', 'none'), M.CHOICES.ci.none);
  assert.equal(M.variantLabelOf('feature', 'nope'), null);
});

test('#316 project without tests: the Fix row keeps the fix_notests labels (#844)', () => {
  const fix = row(NONE, 'fix');
  for (const c of fix.choices) assert.match(c.label, /^onboarding\.choice_fix_notests_/);
});
