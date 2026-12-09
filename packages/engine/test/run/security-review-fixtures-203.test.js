// #203: the review fixtures for measuring the security review (packages/engine/test/fixtures/security-review/,
// shaped like fixtures/review-reuse/*.json): one JSON per diff, `{ issue, title, diff, expected }`, with
// `expected: { blocks: boolean, cwe?: string, finding?: { cwe, severity, confidence, exploit, file, line, fix } }`.
// The set covers an IDOR (CWE-639 or CWE-862), a SQL injection (CWE-89), a path traversal (CWE-22), a
// hard-coded secret (CWE-798) and at least one clean diff; a fixture that expects a block has an expected
// finding the gate's `security_blockers` filter keeps. Tests written before the fixtures.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { render } = require('../../engine/workflow');

const DIR = path.join(__dirname, '..', 'fixtures', 'security-review');
const fixtures = () => {
  assert.ok(fs.existsSync(DIR), 'test/fixtures/security-review exists');
  return fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => ({ f, b: JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) }));
};
const cweOf = (b) => String(b.expected?.cwe || b.expected?.finding?.cwe || '');

test('#203 every security-review fixture has a title, a diff and expected.blocks', () => {
  const all = fixtures();
  assert.ok(all.length >= 5, `at least 5 fixtures (found ${all.length})`);
  for (const { f, b } of all) {
    assert.equal(typeof b.title, 'string', `${f}: title`);
    assert.match(String(b.diff), /^diff --git /, `${f}: diff`);
    assert.equal(typeof b.expected?.blocks, 'boolean', `${f}: expected.blocks`);
  }
});

for (const [label, re] of [['an IDOR (CWE-639 or CWE-862)', /^CWE-(639|862)$/], ['a SQL injection (CWE-89)', /^CWE-89$/], ['a path traversal (CWE-22)', /^CWE-22$/], ['a hard-coded secret (CWE-798)', /^CWE-798$/]]) {
  test(`#203 the security-review fixtures cover ${label}`, () => {
    const all = fixtures();
    assert.ok(all.some(({ b }) => re.test(cweOf(b))), `found: ${all.map(({ f, b }) => `${f}=${cweOf(b)}`).join(', ')}`);
  });
}

test('#203 the security-review fixtures have at least one clean diff, and a clean diff expects no block', () => {
  const clean = fixtures().filter(({ b }) => !cweOf(b));
  assert.ok(clean.length >= 1, 'a fixture with no expected CWE');
  for (const { f, b } of clean) assert.equal(b.expected.blocks, false, `${f} expects no block`);
});

test('#203 each fixture that expects a block has an expected finding security_blockers keeps', () => {
  const blocking = fixtures().filter(({ b }) => b.expected?.blocks === true);
  assert.ok(blocking.length >= 1, 'at least one fixture expects a block');
  for (const { f, b } of blocking) {
    const finding = b.expected.finding;
    assert.ok(finding && typeof finding === 'object', `${f}: expected.finding`);
    assert.equal(String(finding.cwe), cweOf(b), `${f}: the finding's CWE is the expected one`);
    const kept = JSON.parse(render('{{ findings | security_blockers | to_json }}', { findings: [finding] }));
    assert.equal(kept.length, 1, `${f}: security_blockers keeps its expected finding`);
  }
});

test('#203 a fixture that expects no block has no expected finding security_blockers keeps', () => {
  for (const { f, b } of fixtures().filter(({ b: x }) => x.expected?.blocks === false && x.expected?.finding)) {
    const kept = JSON.parse(render('{{ findings | security_blockers | to_json }}', { findings: [b.expected.finding] }));
    assert.equal(kept.length, 0, `${f}: its finding is a note, not a blocker`);
  }
});
