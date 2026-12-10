// #374 review fixes (pure part of views/docs/docs-decisions.js): two options with the same short label read apart
// (their whole text, cut), and the commit subject of many decisions is cut at a word boundary, ≤ 119 characters.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { labels, subject } = require('../../views/docs/docs-decisions.js');

test('#374 labels: options sharing a first clause get their whole text; distinct ones keep the short label', () => {
  const out = labels([{ text: 'yes, with an index', recommended: true }, { text: 'yes, without an index', recommended: false }, { text: 'no', recommended: false }]);
  assert.deepEqual(out, ['Yes, with an index', 'Yes, without an index', 'No']);
});

test('#374 subject: a long request is cut at a word boundary with "…", within the engine\'s 120 characters', () => {
  const words = 'a long chosen option that keeps going with many words in it';
  const decisions = ['D1', 'D2', 'D3'].map((id, n) => ({ id, question: 'q', section: 'open-questions', line: n + 1, options: [{ text: words, recommended: true }] }));
  const answers = { D1: { option: 0 }, D2: { option: 0 }, D3: { option: 0 } };
  const s = subject(decisions, answers);
  assert.ok(s.length <= 120, s);
  assert.ok(s.endsWith('…'), s);
  assert.ok(s.startsWith('Record the chosen option for D1: '), s);
  const full = `Record the chosen option for ${['D1', 'D2', 'D3'].map((id) => `${id}: ${words}`).join('; ')}`;
  const kept = s.slice(0, -1);
  assert.ok(full.startsWith(kept), s);
  assert.match(full.slice(kept.length), /^[;:,]?\s/, s); // the cut falls between words
});
