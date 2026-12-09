// #147 internals: the scaled context allowance's one rule (packages/engine/engine/run/context-allowance.js) and
// what reads it besides the run: the issues a run records and starts from keep their complexity label
// (domains/backlog/backlog.js recordedIssues, withComplexityLabels), the Product Owner's size warning
// (domains/po/po-size.js contextLimitOf, sizeGroup) and the Night watch's day reference
// (domains/night/night-limits.js dayReference).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { allowanceFor, contextLimits, largestAllowance } = require('../../engine/run/context-allowance');
const backlog = require('../../domains/backlog/backlog');
const poSize = require('../../domains/po/po-size');
const nightLimits = require('../../domains/night/night-limits');

const SCALED = { context_per_point: '8M', context_floor: '20M', context_ceiling: '120M' };

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ctx-147-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('#147 allowanceFor: per point between floor and ceiling; a fixed number wins; none without either', () => {
  const scaled = contextLimits(SCALED);
  assert.equal(allowanceFor(scaled, 8), 64e6);
  assert.equal(allowanceFor(scaled, 1), 20e6);
  assert.equal(allowanceFor(scaled, 30), 120e6);
  assert.equal(allowanceFor(contextLimits({ ...SCALED, max_total_context: '40M' }), 8), 40e6);
  assert.equal(allowanceFor(contextLimits({}), 8), null);
  assert.equal(allowanceFor(contextLimits({ context_per_point: '{{ inputs.p }}' }, () => '5M'), 2), 10e6);
});

test('#147 largestAllowance: the fixed number, else the ceiling, else the allowance at complexity 3', () => {
  assert.equal(largestAllowance(contextLimits({ max_total_context: '60M' })), 60e6);
  assert.equal(largestAllowance(contextLimits(SCALED)), 120e6);
  assert.equal(largestAllowance(contextLimits({ context_per_point: '8M' })), 24e6);
  assert.equal(largestAllowance(contextLimits({})), null);
});

test('#147 recordedIssues keeps an issue\'s complexity label only, none without one', () => {
  const recorded = backlog.recordedIssues([
    { number: 1, url: 'u1', title: 't1', labels: [{ name: 'bug' }, { name: 'complexity:8' }] },
    { number: 2, url: 'u2', title: 't2', labels: ['bug'] },
  ]);
  assert.deepEqual(recorded[0].labels, ['complexity:8']);
  assert.equal('labels' in recorded[1], false);
});

test('#147 withComplexityLabels: a ref without a label takes its synced issue\'s complexity; one with a label keeps it', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'p1.json'), JSON.stringify({ issues: [
    { number: 1, url: 'https://x/1', title: 'a', labels: [{ name: 'complexity:8' }] },
    { number: 2, url: 'https://x/2', title: 'b', labels: [] },
  ] }));
  const refs = [
    { number: 1, url: 'https://x/1', title: 'a' },
    { number: 2, url: 'https://x/2', title: 'b' },
    { number: 3, url: '', title: 'c', labels: ['complexity:2'] },
    { number: 1, url: null, title: null },
  ];
  const out = backlog.withComplexityLabels(dir, 'p1', refs);
  assert.deepEqual(out[0].labels, ['complexity:8']);
  assert.equal(out[1], refs[1]);
  assert.equal(out[2], refs[2]);
  assert.deepEqual(out[3].labels, ['complexity:8'], 'a trigger\'s ref (no url) matches by number');
  assert.equal(backlog.withComplexityLabels(dir, null, refs), refs);
  assert.equal(backlog.withComplexityLabels(dir, 'missing', refs)[0], refs[0]);
});

test('#147 the Product Owner\'s warning reads a scaled allowance at the group\'s complexity', () => {
  const workflows = [{ file: 'feature.yaml', ...SCALED }, { file: 'refactor.yaml', max_total_context: '60M' }];
  const limit = poSize.contextLimitOf(workflows, 'feature.yaml');
  assert.deepEqual(limit, SCALED);
  assert.equal(poSize.contextLimitOf(workflows, 'refactor.yaml'), '60M');
  // #309: a workflow without a context limit is read at the guard rail (context-guard-rail-309.test.js)
  const issues = (n) => [{ number: 1, labels: [`complexity:${n}`] }];
  assert.deepEqual(poSize.sizeGroup([1], issues(11), [], { contextLimit: limit }).warnings, [], 'complexity 11 → 88M: no warning');
  const big = poSize.sizeGroup([1], issues(21), [], { contextLimit: limit }).warnings;
  assert.equal(big.length, 1);
  assert.match(big[0], /120M/);
});

test('#147 the Night watch\'s day reference counts a scaled workflow\'s ceiling', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'a.yaml'), 'orchestrator:\n  limits:\n    max_total_context: 60M\n');
  fs.writeFileSync(path.join(dir, 'b.yaml'), 'orchestrator:\n  limits:\n    context_per_point: 8M\n    context_floor: 20M\n    context_ceiling: 120M\n');
  assert.equal(nightLimits.dayReference(dir, {}).context, 120e6);
});

test('#147 the Night watch\'s day reference counts a scaled workflow without a ceiling at complexity 3', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'a.yaml'), 'orchestrator:\n  limits:\n    max_total_context: 10M\n');
  fs.writeFileSync(path.join(dir, 'b.yaml'), 'orchestrator:\n  limits:\n    context_per_point: 8M\n');
  assert.equal(nightLimits.dayReference(dir, {}).context, 24e6);
});
