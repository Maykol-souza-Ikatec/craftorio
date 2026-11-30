// #190 internals: computeOutputs keeps valid JSON that merely contains "[object Object]" (an issue
// title), and the load check reuses workflow-step's whole-expression rule.
const test = require('node:test');
const assert = require('node:assert');
const { methods } = require('../../engine/run/outputs');
const { wholeExpression } = require('../../engine/workflow-step');

function compute(outputs, ctx) {
  const events = [];
  const self = { wf: { outputs }, ctx, issues: [], emitEvent: (type, data) => events.push({ type, data }) };
  return { out: methods.computeOutputs.call(self), events };
}

test('#190 a to_json array output whose JSON contains the literal [object Object] is kept, with no warning', () => {
  const issues = [{ title: 'Card shows [object Object] instead of the name' }];
  const { out, events } = compute({ issues: { type: 'array', value: '{{ steps.record.output.issues | to_json }}' } },
    { steps: { record: { output: { issues } } } });
  assert.deepStrictEqual(out.issues, issues);
  assert.deepStrictEqual(events, []);
});

test('#190 wholeExpression returns the trimmed expression of a single {{ }} value, else null', () => {
  assert.strictEqual(wholeExpression('{{ steps.a.output.b }}'), 'steps.a.output.b');
  assert.strictEqual(wholeExpression('x {{ steps.a }}'), null);
  assert.strictEqual(wholeExpression('{{ a }} {{ b }}'), null);
  assert.strictEqual(wholeExpression(3), null);
});
