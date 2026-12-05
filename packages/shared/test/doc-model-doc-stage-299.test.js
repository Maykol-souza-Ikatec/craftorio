'use strict';
// #299 DocModel's front-matter rule accepts `doc_stage:` as the document's stage. In a documents repository
// (craftorio-docs, CONVENTIONS.md "Initiative state") `stage` is the initiative's stage, carried only by the
// lead file, and each document writes its own stage as `doc_stage:` (plan | design | build | test | deploy |
// maintain). Acceptance tests written before the code; the module is loaded inside each test.
//
// The interface these tests assume: lintDoc({ kind, markdown }) (today's signature, no new option) accepts a
// front matter with `doc_stage: <value>` and no `stage:`; a front matter with neither still has a
// `front-matter` problem; a `doc_stage` whose value is empty or not a stage still has one.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../doc-model');

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`.trimEnd()).join('\n')}\n---\n`;
const base = (extra) => ({ item: '2026-12-05-demo', ...extra, status: 'accepted', date: '2026-12-05', translation: 'x.pt-BR.md' });

const PLAN_BODY = `
# Plan: demo

## Files that change

- \`src/app.js\`: the code.

## Order of work

1. Step one.

## Risks

None found.

## Proof

The unit tests.
`;
const TEST_BODY = `
# Test: demo evidence

## Suite and tests

| Run | Unit | E2E | Screenshots | Axe | Result |
|---|---|---|---|---|---|
| — | — | — | — | — | nothing yet |
`;
const SPEC_BODY = `
# Spec: demo

## Requirements

**R1. List.** The screen lists the items.

## Design

The list.

## Areas of concern

None.

## Open questions

None.
`;

const frontMatterProblems = (result) => result.problems.filter((p) => p.rule === 'front-matter').map((p) => p.message);

test('#299 a plan whose front matter has doc_stage (and no stage) passes the lint', () => {
  const r = load().lintDoc({ kind: 'plan', markdown: fm(base({ doc_stage: 'build' })) + PLAN_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r)], [true, []], JSON.stringify(r.problems));
});

test('#299 a test document with doc_stage: test (and no stage) passes the lint', () => {
  const r = load().lintDoc({ kind: 'test', markdown: fm(base({ doc_stage: 'test' })) + TEST_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r)], [true, []], JSON.stringify(r.problems));
});

test('#299 a spec with doc_stage: design (and no stage) passes the lint', () => {
  const r = load().lintDoc({ kind: 'spec', markdown: fm(base({ doc_stage: 'design' })) + SPEC_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r)], [true, []], JSON.stringify(r.problems));
});

test('#299 a document with neither stage nor doc_stage still fails the front-matter rule', () => {
  const r = load().lintDoc({ kind: 'plan', markdown: fm(base({})) + PLAN_BODY });
  const found = frontMatterProblems(r);
  assert.equal(r.ok, false);
  assert.equal(found.some((m) => /stage/.test(m)), true, JSON.stringify(r.problems));
});

test('#299 a doc_stage that is not a stage still fails the front-matter rule', () => {
  const r = load().lintDoc({ kind: 'plan', markdown: fm(base({ doc_stage: 'banana' })) + PLAN_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r).length > 0], [false, true], JSON.stringify(r.problems));
});

test('#299 an empty doc_stage still fails the front-matter rule', () => {
  const r = load().lintDoc({ kind: 'test', markdown: fm(base({ doc_stage: '' })) + TEST_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r).length > 0], [false, true], JSON.stringify(r.problems));
});

// a guard that stays green: the product repository's convention (`stage:`) still passes
test('#299 a plan with stage: plan (the product repository\'s convention) still passes the lint', () => {
  const r = load().lintDoc({ kind: 'plan', markdown: fm(base({ stage: 'plan' })) + PLAN_BODY });
  assert.deepEqual([r.ok, frontMatterProblems(r)], [true, []], JSON.stringify(r.problems));
});
