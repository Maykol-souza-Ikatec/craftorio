// #132: a refactor issue goes on the roadmap enabled, so the texts of "Create issue and prioritize", Send to
// Refactor / Add to roadmap now and their toasts no longer say it waits for the owner's OK, in English and in
// pt-BR. Allowed: the waiting stage's NAME suffix (refactor_cadence.waiting_suffix, still recognised on stages
// saved before) and the "where it went" line of a finding still in such a stage (common.refactor_where_waiting).
const test = require('node:test');
const assert = require('node:assert/strict');

const CATALOGS = { en: require('../i18n/en.json'), 'pt-BR': require('../i18n/pt-BR.json') };
const WAITS = /waiting|wait for|waits|aguardando|aguarda|espera|your OK|seu OK/i;
const OWNER_OK = /your OK|seu OK/i;

// shown today: the Health tab's and the onboarding review's button and its title
const REQUIRED = ['project_architecture.create_issue_prioritize', 'project_architecture.create_issue_prioritize_title'];
// the Refactor tab's button and toasts: when the catalog keeps them, they do not say waiting
const IF_KEPT = [
  'project_refactor.add_to_roadmap_now',
  'project_refactor.added_issue_to_the_roadmap_stage',
  'project_refactor.added_issue_to_the_waiting_stage',
  'project_refactor.run_now_title',
];
// the legacy waiting stage's name and the line of a finding still in such a stage
const ALLOWED = new Set(['refactor_cadence.waiting_suffix', 'common.refactor_where_waiting']);

const textOf = (v) => (typeof v === 'string' ? v : Object.values(v || {}).join(' | '));

for (const [lang, cat] of Object.entries(CATALOGS)) {
  for (const key of REQUIRED) {
    test(`#132 ${lang}: ${key} exists and does not say it waits for your OK`, () => {
      assert.equal(typeof cat[key], 'string', `${key} is in ${lang}.json`);
      assert.equal(cat[key].trim().length > 0, true);
      assert.doesNotMatch(cat[key], WAITS);
    });
  }

  test(`#132 ${lang}: the Refactor tab's button and toasts, when kept, do not say waiting for your OK`, () => {
    const offending = IF_KEPT.filter((k) => k in cat && WAITS.test(textOf(cat[k])));
    assert.deepEqual(offending, []);
  });

  test(`#132 ${lang}: no text but the legacy stage name and its line mentions the owner's OK`, () => {
    const offending = Object.keys(cat).filter((k) => !ALLOWED.has(k) && OWNER_OK.test(textOf(cat[k])));
    assert.deepEqual(offending, []);
  });
}

test('#132 the legacy waiting stage name is still recognised in both languages (refactor_cadence.waiting_suffix kept)', () => {
  assert.equal(CATALOGS.en['refactor_cadence.waiting_suffix'], '(waiting for your OK)');
  assert.equal(CATALOGS['pt-BR']['refactor_cadence.waiting_suffix'], '(aguardando seu OK)');
});
