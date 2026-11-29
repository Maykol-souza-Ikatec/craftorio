// #167 the `version_major` template filter (packages/engine/engine/run/templates.js): the major the Security
// workflow remembers after take_major and compares on each return to the major path.
const test = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('../../engine/workflow');

const major = (v, fallback) => render('{{ v | version_major(f) }}', { v, f: fallback });

test('#167 version_major: the first number, a 0.x version keeps its minor', () => {
  assert.equal(major('5.0.2'), '5');
  assert.equal(major('v6.1.0'), '6');
  assert.equal(major('^4.17.21'), '4');
  assert.equal(major('0.7.0'), '0.7');
  assert.equal(major('0'), '0');
});

test('#167 version_major: a value without a version takes the fallback\'s, else empty', () => {
  assert.equal(major('Simulated version', '0.7.0'), '0.7');
  assert.equal(major(undefined, '5.0.1'), '5');
  assert.equal(major('', ''), '');
});
