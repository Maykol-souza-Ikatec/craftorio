// #277: issues carry their intent, a `type:<t>` label (one per issue) chosen at creation and at triage.
// Acceptance tests written before the code. Contract the developer provides (chosen here):
// packages/shared/issue-types.js (CommonJS) exports
// - ISSUE_TYPES: ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
// - typeLabel(t): 'type:' + t for a known type, null for an unknown one;
// - issueTypeOf(issue): the type of an issue ({ labels: [string | { name }], issueType? | type?: { name } | string }):
//   a `type:<known t>` label first, else the platform's native issue type (Bug → fix, Feature → feat, Task → chore),
//   else the legacy labels (bug → fix, enhancement → feat); none → null. Label names match in any case;
// - suggestIssueType({ title, body }): a type id; a conventional-commit prefix wins (`perf: `, `docs(readme): `,
//   `fix!: `), else obvious words (crash, broken, error → fix), else 'feat';
// - issueTypeName(t, lang) / issueTypeMeaning(t, lang) (lang 'en' | 'pt-BR'): the plain name and the one-line
//   meaning, read from the catalogs.
// Catalog keys (en.json is flat, `section.key` with snake_case sections): `issue_types.<t>.name` and
// `issue_types.<t>.meaning`, in en.json and pt-BR.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const en = require('../i18n/en.json');
const ptBR = require('../i18n/pt-BR.json');

const load = () => require('../issue-types');
const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];

test('#277 ISSUE_TYPES lists the 11 types in the conventional order', () => {
  assert.deepEqual([...load().ISSUE_TYPES], TYPES);
});

test('#277 typeLabel names the label type:<t>; an unknown type has no label', () => {
  const { typeLabel } = load();
  assert.deepEqual([typeLabel('perf'), typeLabel('revert'), typeLabel('feature')], ['type:perf', 'type:revert', null]);
});

test('#277 issueTypeOf reads a type:<t> label, as a string or a { name } object, in any case', () => {
  const { issueTypeOf } = load();
  assert.deepEqual([
    issueTypeOf({ labels: ['type:perf'] }),
    issueTypeOf({ labels: [{ name: 'complexity:2' }, { name: 'type:docs' }] }),
    issueTypeOf({ labels: [{ name: 'Type:CI' }] }),
  ], ['perf', 'docs', 'ci']);
});

test('#277 issueTypeOf reads the legacy labels when there is no type:* label: bug is fix, enhancement is feat', () => {
  const { issueTypeOf } = load();
  assert.deepEqual([issueTypeOf({ labels: ['bug'] }), issueTypeOf({ labels: [{ name: 'Enhancement' }] })], ['fix', 'feat']);
});

test('#277 issueTypeOf reads a GitHub native issue type (Bug, Feature, Task) when there is no type:* label', () => {
  const { issueTypeOf } = load();
  assert.deepEqual([
    issueTypeOf({ labels: [], issueType: { name: 'Bug' } }),
    issueTypeOf({ labels: [], issueType: { name: 'Feature' } }),
    issueTypeOf({ labels: [], issueType: 'Task' }),
    issueTypeOf({ labels: [], type: { name: 'Bug' } }),
  ], ['fix', 'feat', 'chore', 'fix']);
});

test('#277 issueTypeOf precedence: a type:* label beats the native type, the native type beats a legacy label', () => {
  const { issueTypeOf } = load();
  assert.deepEqual([
    issueTypeOf({ labels: ['bug', 'type:perf'], issueType: { name: 'Bug' } }),
    issueTypeOf({ labels: ['enhancement'], issueType: { name: 'Bug' } }),
  ], ['perf', 'fix']);
});

test('#277 issueTypeOf: no type label, no native type, no legacy label (or an unknown type:* label) is null', () => {
  const { issueTypeOf } = load();
  assert.deepEqual([issueTypeOf({ labels: ['complexity:3', 'area:docs'] }), issueTypeOf({ labels: ['type:whatever'] }), issueTypeOf({})], [null, null, null]);
});

test('#277 suggestIssueType: a conventional prefix in the title wins (scope and ! included)', () => {
  const { suggestIssueType } = load();
  assert.deepEqual([
    suggestIssueType({ title: 'perf: cache the city layout', body: '' }),
    suggestIssueType({ title: 'docs(readme): explain the workspace', body: '' }),
    suggestIssueType({ title: 'fix!: drop the old settings file', body: '' }),
    suggestIssueType({ title: 'ci: run the slow suite nightly', body: 'The build error shows up' }),
  ], ['perf', 'docs', 'fix', 'ci']);
});

test('#277 suggestIssueType: crash / broken / error words suggest fix; nothing obvious suggests feat', () => {
  const { suggestIssueType } = load();
  assert.deepEqual([
    suggestIssueType({ title: 'The app crashes when saving', body: '' }),
    suggestIssueType({ title: 'Settings page', body: 'The save button is broken' }),
    suggestIssueType({ title: 'Show the run cost on the dashboard', body: 'A small card with the total.' }),
  ], ['fix', 'fix', 'feat']);
});

test('#277 every type has a name and a one-line meaning in en.json and pt-BR.json (issue_types.<t>.name / .meaning)', () => {
  const missing = [];
  for (const [lang, catalog] of [['en', en], ['pt-BR', ptBR]]) {
    for (const t of TYPES) {
      for (const k of [`issue_types.${t}.name`, `issue_types.${t}.meaning`]) {
        const v = catalog[k];
        if (typeof v !== 'string' || !v.trim() || v.includes('\n')) missing.push(`${lang} ${k}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('#277 issueTypeName / issueTypeMeaning answer each language\'s catalog text; most names differ between en and pt-BR', () => {
  const { issueTypeName, issueTypeMeaning } = load();
  assert.deepEqual([issueTypeName('perf', 'en'), issueTypeMeaning('perf', 'en')], [en['issue_types.perf.name'], en['issue_types.perf.meaning']]);
  assert.deepEqual([issueTypeName('fix', 'pt-BR'), issueTypeMeaning('fix', 'pt-BR')], [ptBR['issue_types.fix.name'], ptBR['issue_types.fix.meaning']]);
  const translated = TYPES.filter((t) => issueTypeName(t, 'en') !== issueTypeName(t, 'pt-BR')).length;
  assert.ok(translated >= 6, `only ${translated} of 11 type names differ between en and pt-BR`);
});
