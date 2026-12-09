// #331 The simulated provider's plan answers (engine/mock-plan.js applyMockPlan): write-doc's first
// draft of a plan has two steps in its Order of work and a draft DocModel's lint accepts; file_issues
// files one issue per step, titled "<title>: <step>". The prompts are rendered from
// workflows/write-doc.yaml itself, so a rewording of the workflow that the mock no longer recognises
// (the simulated plan falling back to one step, silently) fails here.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { applyMockPlan } = require('../../engine/mock-plan');
const { loadWorkflow } = require('../../engine/workflow');
const { render } = require('../../engine/run/templates');
const DocModel = require('@craftorio/shared/doc-model');
const { root } = require('../engine-helpers');

const step = (id) => loadWorkflow(path.join(root, 'workflows', 'write-doc.yaml')).steps.find((s) => s.id === id);
const scope = {
  inputs: { item: 'monthly-summary', document: 'plan', title: 'Monthly summary' },
  steps: { compete: { output: { succeeded: [] } }, scope: { output: { summary: 'a monthly summary' } }, evidence: { output: null } },
  run_id: 'r1',
};
const orderSteps = (md) => {
  const body = md.split('\n## ').find((s) => /^(Order of work|Ordem do trabalho)\n/.test(s)) || '';
  return body.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''));
};

test('#331 the simulated first draft of a plan, from write-doc.yaml\'s draft prompt, has two steps and passes the lint', () => {
  const out = { source_text: 'generic', translation_text: 'generic', reply: 'ok' };
  applyMockPlan(out, render(step('draft').prompt, scope));
  assert.deepEqual(orderSteps(out.source_text), ['Add the feature (simulated).', 'Show it on the screen (simulated).']);
  assert.equal(orderSteps(out.translation_text).length, 2);
  assert.match(out.source_text, /^item: monthly-summary$/m);
  assert.equal(/^# /m.test(out.source_text), false, 'no H1: the item keeps its title');
  assert.deepEqual(DocModel.lintDoc({ kind: 'plan', markdown: out.source_text, exists: () => true }).problems.map((p) => p.message), []);
  assert.deepEqual(DocModel.lintTranslation(out.source_text, out.translation_text).map((p) => p.message), []);
  assert.equal(out.reply, 'ok', 'the other fields of the mock answer stay');
});

test('#331 the simulated file_issues, from write-doc.yaml\'s prompt, files one issue per step titled "<title>: <step>"', () => {
  const out = { filed: [{ action: 'created', number: 1, url: '', title: 'generic' }], summary: 'generic' };
  applyMockPlan(out, render(step('file_issues').prompt, scope));
  assert.deepEqual(out.filed.map((f) => f.title), ['Monthly summary: Add the feature', 'Monthly summary: Show it on the screen']);
  assert.deepEqual(out.filed.map((f) => f.action), ['created', 'created']);
  assert.match(out.summary, /2 issues/);
});

test('#331 the simulated plan answers leave other prompts and other answers alone', () => {
  const draft = { source_text: 'generic spec', translation_text: 't' };
  applyMockPlan(draft, 'Write the first draft of the spec of `monthly-summary`');
  assert.deepEqual(draft, { source_text: 'generic spec', translation_text: 't' });
  const filed = { filed: [], summary: 's' };
  applyMockPlan(filed, 'Triage the findings');
  assert.deepEqual(filed, { filed: [], summary: 's' });
  const other = { verdict: 'pass' };
  applyMockPlan(other, 'file one issue per step');
  assert.deepEqual(other, { verdict: 'pass' });
  assert.doesNotThrow(() => applyMockPlan(null, 'x'));
});
