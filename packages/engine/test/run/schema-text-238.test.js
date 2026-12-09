// #238: the output schema in an agent's prompt is the same JSON in fewer lines (run/schema-text.js), so the
// develop prompt of feature.yaml keeps under its budget with the review tables in its schema.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { schemaText } = require('../../engine/run/schema-text');
const { loadWorkflow } = require('../../engine/workflow');

test('schemaText is the same JSON as the schema, shorter than two-space JSON', () => {
  const wf = loadWorkflow(path.join(__dirname, '..', '..', '..', '..', 'workflows', 'feature.yaml'));
  for (const step of wf.steps.filter((s) => s.output_schema)) {
    const text = schemaText(step.output_schema);
    assert.deepEqual(JSON.parse(text), step.output_schema, step.id);
    assert.ok(text.length <= JSON.stringify(step.output_schema, null, 2).length, step.id);
  }
});

test('schemaText keeps a short object on one line and breaks a long one', () => {
  assert.equal(schemaText({ type: 'string' }), '{ "type": "string" }');
  const long = { type: 'object', properties: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`field_${i}`, { type: 'string' }])) };
  const text = schemaText(long);
  assert.ok(text.includes('\n  "properties": {\n'), text);
  assert.ok(text.includes('"field_0": { "type": "string" }'));
});
