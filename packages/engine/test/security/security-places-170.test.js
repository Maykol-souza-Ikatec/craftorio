// #170 internals: a code package's final check matches each rule + file pair (`places`), a file name with spaces
// too; a run planned before the pairs still matches its rules and files as text; kindOf tells a malicious package.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { kindOf, runInputsOf, stillReported } = require('../../domains/security/security-workflow');

const code = (id, rule, file) => ({ id, kind: 'code', rule, file, line: 1, tools: ['semgrep'], state: 'new', group: `code:${rule}:${file}` });

test('#170 places: one pair per finding, the final check matches the pair, not any rule in any file', () => {
  const inputs = runInputsOf([code('a', 'js/xss', 'My App/a.js'), code('b', 'js/sql', 'src/b.js')]);
  assert.deepEqual(inputs.places, ['js/xss|My App/a.js', 'js/sql|src/b.js']);
  const raws = [
    { kind: 'code', rule: 'js/xss', file: 'My App/a.js' },
    { kind: 'code', rule: 'js/xss', file: 'src/b.js' },
    { kind: 'code', rule: 'js/sql', file: 'src/b.js' },
  ];
  assert.deepEqual(stillReported(inputs, raws).map((r) => `${r.rule}|${r.file}`), ['js/xss|My App/a.js', 'js/sql|src/b.js']);
});

test('#170 places as JSON text (an input read back) are matched too', () => {
  const raws = [{ kind: 'code', rule: 'js/xss', file: 'src/a.js' }, { kind: 'code', rule: 'js/xss', file: 'src/c.js' }];
  assert.equal(stillReported({ kind: 'code', places: '["js/xss|src/a.js"]' }, raws).length, 1);
});

test('#170 a run without places matches its whole file text (spaces in the name) and its split lists', () => {
  const raws = [{ kind: 'code', rule: 'js/xss', file: 'My App/a.js' }];
  assert.equal(stillReported({ kind: 'code', rule: 'js/xss', file: 'My App/a.js' }, raws).length, 1);
  assert.equal(stillReported({ kind: 'code', rule: 'js/xss js/sql', file: 'x.js My App/a.js' }, raws).length, 0);
});

test('#170 a dependency package carries no places (its inputs stay as #159 planned them)', () => {
  const dep = { id: 'd', kind: 'dependency', package: 'axios', fixedIn: '0.21.2', ids: ['CVE-1'], tools: ['npm-audit'], state: 'new' };
  assert.equal('places' in runInputsOf([dep]), false);
});

test('#170 kindOf: a dependency with a MAL- id is malicious, another dependency is not', () => {
  assert.equal(kindOf({ kind: 'dependency', ids: ['MAL-2024-1'], package: 'evil' }), 'malicious');
  assert.equal(kindOf({ kind: 'dependency', ids: ['CVE-1'], package: 'axios' }), 'dependency');
  assert.equal(kindOf({ kind: 'secret' }), 'secret');
  assert.equal(kindOf({ kind: 'sast' }), 'code');
});
