// #519: in pt-BR, Project › Settings › Workflow parameters, Settings › Workflows' "Fills" line, the run summary and the
// workflows' descriptions showed a bundled workflow's texts raw from its YAML once the workspace copy was changed
// (origin modified): WorkflowInputs.localized (packages/ui-kit/workflow-inputs.js) translated only an untouched copy.
// A modified copy now reads in the interface language where its text is still the shipped one (the English
// catalog's), and keeps every text the owner wrote.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const I18n = require('@craftorio/shared/i18n');
const WorkflowInputs = require('../../workflow-inputs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PT = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', 'pt-BR.json'), 'utf8'));
const load = (name, origin) => {
  const doc = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', `${name}.yaml`), 'utf8'));
  return { ...doc, name: doc.metadata.name, description: doc.metadata.description, file: `${name}.yaml`, origin };
};

test.afterEach(() => I18n.setLanguage('en'));

test('#519 pt-BR: a modified feature copy shows its shipped parameter labels and options in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const shown = WorkflowInputs.localized(load('feature', 'modified'));
  assert.deepEqual(
    [shown.inputs.mode.label, shown.inputs.push_after_merge.label, shown.inputs.review.label, shown.inputs.ci.label],
    [PT['workflow_texts.feature_mode_label'], PT['workflow_texts.feature_push_after_merge_label'], PT['workflow_texts.feature_review_label'], PT['workflow_texts.feature_ci_label']],
  );
  assert.deepEqual(
    [WorkflowInputs.optionLabel(shown.inputs.push_after_merge, 'no'), WorkflowInputs.optionLabel(shown.inputs.review, 'single'), WorkflowInputs.optionLabel(shown.inputs.ci, 'pr+release')],
    [PT['workflow_texts.feature_push_after_merge_opt_no'], PT['workflow_texts.feature_review_opt_single'], PT['workflow_texts.feature_ci_opt_pr_release']],
  );
  assert.equal(shown.description, PT['projects.workflows_desc_feature']);
});

test('#519 pt-BR: a modified copy keeps the texts the owner changed', () => {
  I18n.setLanguage('pt-BR');
  const wf = load('feature', 'modified');
  wf.inputs.mode = { ...wf.inputs.mode, label: 'How we ship' };
  wf.description = 'Our own feature flow.';
  const shown = WorkflowInputs.localized(wf);
  assert.equal(shown.inputs.mode.label, 'How we ship');
  assert.equal(shown.description, 'Our own feature flow.');
  assert.equal(shown.inputs.review.label, PT['workflow_texts.feature_review_label'], 'an untouched label still translates');
});

test('#519 English: a modified copy reads as its file', () => {
  const wf = load('feature', 'modified');
  const shown = WorkflowInputs.localized(wf);
  assert.equal(shown.inputs.mode.label, wf.inputs.mode.label);
  assert.equal(shown.description, wf.description);
});

// a modified copy translates a text only while it equals the English catalog's: a description edited in the YAML
// and not in en.json would stay English in every modified copy (#519: 8 had drifted)
test('#519 every bundled workflow\'s description is en.json\'s projects.workflows_desc_<name>', () => {
  const EN = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', 'en.json'), 'utf8'));
  const names = fs.readdirSync(path.join(ROOT, 'workflows')).filter((f) => /\.ya?ml$/.test(f)).map((f) => f.replace(/\.ya?ml$/, ''));
  const drifted = names.filter((n) => EN[`projects.workflows_desc_${n.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`] !== load(n, 'default').description);
  assert.deepEqual(drifted, []);
});

test('#519 pt-BR: a custom workflow still keeps its own texts', () => {
  I18n.setLanguage('pt-BR');
  const wf = load('feature', 'custom');
  const shown = WorkflowInputs.localized(wf);
  assert.equal(shown.inputs.mode.label, wf.inputs.mode.label);
  assert.equal(shown.description, wf.description);
});
