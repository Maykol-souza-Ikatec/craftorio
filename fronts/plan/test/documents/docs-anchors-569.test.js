// #569 a review note finds its section by its anchor whenever the section exists (fronts/plan/views/docs/docs-review.js
// group / sectionOf): the reviewer anchors a note by its rubric's criterion (skills/intent-writing, spec-writing,
// plan-writing: `intent-outcome`, `intent-reach`, `spec-concerns`, `plan-order`), not only by the section's id;
// such a note was left under "General" (and out of its section's "Apply" place). An anchor naming no section, or
// several, stays general.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const review = require(path.join(__dirname, '..', '..', 'views', 'docs', 'docs-review.js'));
const { split } = require(path.join(__dirname, '..', '..', 'views', 'docs', 'docs-sections.js'));

const INTENT = ['# Intent: Export', '', '## Problem', '', 'Slow.', '', '## Proposed outcome', '', 'Fast.', '',
  '## Affected users and systems', '', 'Owners.', '', '## Constraints', '', 'None.', '', '## Open questions', '', 'None.', ''].join('\n');
const SPEC = ['# Spec: Export', '', '## Requirements', '', '**R1. List.** It lists.', '', '## Design', '', 'A table.', '',
  '## Areas of concern', '', 'Size.', '', '## Open questions', '', 'None.', ''].join('\n');
const PLAN = ['# Plan: Export', '', '## Files that change', '', 'a.js', '', '## Order of work', '', '1. Build.', '',
  '## Risks', '', 'None.', '', '## Proof', '', 'A test.', ''].join('\n');

const keysOf = (doc, md, anchors) => {
  const grouped = review.group(anchors.map((anchor) => ({ anchor, text: anchor })), split(md), doc);
  return Object.fromEntries(Object.entries(grouped).map(([k, list]) => [k, list.map((n) => n.anchor)]));
};

test('#569 an intent note anchored by its criterion (outcome, reach, questions) pins to its section', () => {
  assert.deepEqual(keysOf('intent', INTENT, ['intent-outcome', 'intent-reach', 'intent-questions', 'intent-problem']), {
    'proposed-outcome': ['intent-outcome'],
    'affected-users-and-systems': ['intent-reach'],
    'open-questions': ['intent-questions'],
    problem: ['intent-problem'],
  });
});

test('#569 spec and plan criteria pin to their sections; one naming no section stays general', () => {
  assert.deepEqual(keysOf('spec', SPEC, ['spec-concerns', 'spec-testable-requirements', 'spec-traceability']), {
    'areas-of-concern': ['spec-concerns'],
    requirements: ['spec-testable-requirements'],
    general: ['spec-traceability'],
  });
  assert.deepEqual(keysOf('plan', PLAN, ['plan-files', 'plan-order', 'plan-translation']), {
    'files-that-change': ['plan-files'],
    'order-of-work': ['plan-order'],
    general: ['plan-translation'],
  });
});

test('#569 a word two sections share is no guess: the note stays general', () => {
  const md = ['# Spec: X', '', '## Open questions', '', 'a', '', '## Closed questions', '', 'b', ''].join('\n');
  assert.deepEqual(keysOf('spec', md, ['spec-questions']), { general: ['spec-questions'] });
});
