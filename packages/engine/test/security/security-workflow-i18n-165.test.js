// #165: the Security workflow (workflows/security.yaml) reads in the interface language. Every catalog
// (packages/shared/i18n/*.json) has, non-empty:
// - each step's name: its `display_key`, else the bundled convention workflow_texts.security_step_<id>
//   (WorkflowInputs.localized, packages/ui-kit/workflow-inputs.js);
// - each input's label and description: its label_key / help_key, else workflow_texts.security_<input>_label|_desc;
// - each gate choice's label_key (and help_key when it has a help), the feedback field's label_key;
// - each of the five gates' message_key, whose {placeholders} are the same in every language and are all named by
//   the gate's message_params (the values the English message shows).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${lang}.json`), 'utf8'));
const CATALOGS = Object.fromEntries(I18n.languages().map((l) => [l, catalog(l)]));
const WF = loadWorkflow(path.join(ROOT, 'workflows', 'security.yaml'));
const GATES = ['major_gate', 'still_reported', 'unproven_gate', 'rotation_gate', 'history_gate'];
const snake = (s) => String(s ?? '').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
// the folder inputs no workflow keys (repo_path, project_path: the project's folder)
const FOLDER_INPUTS = new Set(['repo_path', 'project_path', 'mockup_dir']);

// the keys missing (or empty) in some catalog, as "<lang>: <key>"
const missing = (keys) => Object.entries(CATALOGS).flatMap(([lang, cat]) => keys
  .filter((k) => typeof cat[k] !== 'string' || !cat[k].trim()).map((k) => `${lang}: ${k}`));
const placeholders = (text) => [...new Set([...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
const step = (id) => WF.steps.find((s) => s.id === id);

test('#165 the catalogs are en and pt-BR at least', () => {
  assert.ok(CATALOGS.en && CATALOGS['pt-BR']);
});

test('#165 Security: every step\'s name has its key in every catalog', () => {
  assert.ok(WF.steps.length > 20, String(WF.steps.length));
  assert.deepEqual(missing(WF.steps.map((s) => s.display_key || `workflow_texts.security_step_${snake(s.id)}`)), []);
});

test('#165 Security: every input\'s label and description have their keys in every catalog', () => {
  const keys = Object.entries(WF.inputs).filter(([k]) => !FOLDER_INPUTS.has(k)).flatMap(([k, d]) => [
    d.label_key || `workflow_texts.security_${snake(k)}_label`,
    ...(d.description ? [d.help_key || `workflow_texts.security_${snake(k)}_desc`] : []),
  ]);
  assert.deepEqual(missing(keys), []);
});

for (const id of GATES) {
  test(`#165 Security ${id}: every choice names a label_key (and a help_key with its help) every catalog has`, () => {
    const s = step(id);
    assert.ok(s, `${id} is a step of security.yaml`);
    assert.ok(s.choices?.length, `${id} has choices`);
    const unnamed = s.choices.flatMap((c) => [...(c.label_key ? [] : [`${c.id}.label_key`]), ...(c.help && !c.help_key ? [`${c.id}.help_key`] : [])]);
    assert.deepEqual(unnamed, []);
    assert.deepEqual(missing(s.choices.flatMap((c) => [c.label_key, ...(c.help_key ? [c.help_key] : [])])), []);
  });

  test(`#165 Security ${id}: a message_key every catalog has, its placeholders the same in every language and named by message_params`, () => {
    const s = step(id);
    assert.ok(s.message_key, `${id} has a message_key`);
    assert.deepEqual(missing([s.message_key]), []);
    const english = placeholders(CATALOGS.en[s.message_key]);
    for (const [lang, cat] of Object.entries(CATALOGS)) assert.deepEqual(placeholders(cat[s.message_key]), english, lang);
    const params = Object.keys(s.message_params || {});
    assert.deepEqual(english.filter((p) => !params.includes(p)), [], 'every placeholder has its message_params entry');
  });
}

test('#165 Security major_gate: the message names the package, the fixed version, the branch and the tests', () => {
  const s = step('major_gate');
  const params = Object.values(s.message_params || {}).join('\n');
  for (const value of ['inputs.package', 'inputs.fixed_version', 'steps.try_major.output.branch', 'steps.major_tests.output']) {
    assert.ok(params.includes(value), `message_params uses ${value}`);
  }
});

test('#165 Security major_gate: its feedback field names a label_key every catalog has', () => {
  const fb = step('major_gate').feedback;
  assert.ok(fb && fb.label_key, 'feedback.label_key');
  assert.deepEqual(missing([fb.label_key]), []);
});
