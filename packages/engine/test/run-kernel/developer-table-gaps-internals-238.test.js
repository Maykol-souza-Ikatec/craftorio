// #238 (the developer's own tests): the `developer_table_gaps` filter, the incomplete rows of develop's
// review table that send it back once per round (blank strings, Tests/Measure criteria, no table).
const test = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('../../engine/workflow');

const gaps = (output) => JSON.parse(render('{{ output | developer_table_gaps | to_json }}', { output }));

test('developer_table_gaps: a reason or evidence made of spaces counts as missing', () => {
  const out = gaps({ requirements: [{ criterion: 'A', evidence: '  ', left_out_reason: ' ' }], reuse: [{ item: 'x', used: false, why_not: '   ' }] });
  assert.deepEqual(out.map((r) => r.criterion || r.item), ['A', 'x']);
});

test('developer_table_gaps: Tests and Measure criteria are never the developer\'s (#173)', () => {
  const out = gaps({ requirements: [{ criterion: '**Tests**: route tests', evidence: null }, { criterion: 'Measure: 10 runs' }, { criterion: 'Docs', evidence: null }] });
  assert.deepEqual(out.map((r) => r.criterion), ['Docs']);
});

test('developer_table_gaps: complete rows, no table or no output give nothing', () => {
  assert.deepEqual(gaps({ requirements: [{ criterion: 'A', evidence: 'a.js:1' }, { criterion: 'B', evidence: null, left_out_reason: 'later' }], reuse: [{ item: 'x', used: true }, { item: 'y', used: false, why_not: 'not needed' }] }), []);
  assert.deepEqual(gaps({ summary: 'old answer' }), []);
  assert.deepEqual(gaps(null), []);
});
