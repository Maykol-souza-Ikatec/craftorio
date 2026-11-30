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

test('#190 a to_json object output whose JSON contains the literal [object Object] is kept, with no warning', () => {
  const issue = { title: 'Badge reads [object Object]', labels: ['bug'] };
  const { out, events } = compute({ issue: { type: 'object', value: '{{ steps.record.output.issue | to_json }}' } },
    { steps: { record: { output: { issue } } } });
  assert.deepStrictEqual(out.issue, issue);
  assert.deepStrictEqual(events, []);
});

test('#190 an array output with another filter and no to_json is caught at run time with the to_json hint', () => {
  const { out, events } = compute({ items: { type: 'array', value: '{{ steps.list.output.items | default([]) }}' } },
    { steps: { list: { output: { items: [{ name: 'a' }, { name: 'b' }] } } } });
  assert.strictEqual(out.items, null);
  const messages = events.filter((e) => e.type === 'log').map((e) => String(e.data.message));
  assert.strictEqual(messages.length, 1, messages.join('\n'));
  assert.match(messages[0], /^Output items rendered an object as text: add `\| to_json`/);
});

test('#190 wholeExpression returns the trimmed expression of a single {{ }} value, else null', () => {
  assert.strictEqual(wholeExpression('{{ steps.a.output.b }}'), 'steps.a.output.b');
  assert.strictEqual(wholeExpression('x {{ steps.a }}'), null);
  assert.strictEqual(wholeExpression('{{ a }} {{ b }}'), null);
  assert.strictEqual(wholeExpression(3), null);
});
