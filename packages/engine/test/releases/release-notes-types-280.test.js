// #280: the release notes group by the intent, the issues' types (#277, a `type:<t>` label): Breaking changes,
// Features, Fixes, Performance, and Other (docs / test / chore / ci / refactor / style / build), in en and pt-BR,
// each line citing its issue (#n). Work merged without a changeset still reaches the notes through its type.
// Acceptance tests written before the code. The seams they fix:
// - packages/engine/domains/releases/release-notes.js draftNotes({ version, date, issues, changesets, language }):
//     issues: [{ number, title, labels: ['type:<t>', 'breaking'?] }]; changesets: [{ file, text }] as in #224;
//     sections `### Breaking changes` / `### Features` / `### Fixes` / `### Performance` / `### Other` (en);
//     pt-BR: `### Desempenho` and `### Outros` (the catalog's words), Features / Fixes / Breaking changes in
//     Portuguese (Funcionalidades or Novidades, Correções, Mudanças incompatíveis).
//     A changeset's line goes under its issue's type; a changeset whose issue has no type goes by its level
//     (minor / major → Features, patch → Fixes). An issue is listed once.
// - packages/engine/domains/releases/release-overview.js buildOverview → next.version.decidedBy: the issues whose
//     type decided the suggested bump.
// - workflows/release.yaml: the notes writer keeps the type sections of the draft.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');
const { ROOT } = require('../reuse-pass-text');

// loaded inside each test, so a missing behaviour fails each test on its own
const notes = () => require('../../domains/releases/release-notes');

const typed = (number, title, ...labels) => ({ number, title, labels });
const ISSUES = [
  typed(41, 'Export the roadmap as CSV', 'type:feat'),
  typed(42, 'The Backlog keeps its scroll position', 'type:fix'),
  typed(43, 'The city renders twice as fast', 'type:perf'),
  typed(44, 'Document the release flow', 'type:docs'),
  typed(45, 'Cover the gate with tests', 'type:test'),
  typed(46, 'Update the dependencies', 'type:chore'),
  typed(47, 'Drop the v1 configuration file', 'type:feat', 'breaking'),
  typed(48, 'Cache the install in CI', 'type:ci'),
  typed(50, 'A warmer dark theme', 'type:feat'),
];
const CHANGESETS = [
  { file: '.changeset/warm-theme-50.md', text: '---\n"@craftorio/desktop": minor\n---\n\nA warmer theme for the dark mode.\n' },
  { file: '.changeset/quiet-hills.md', text: '---\n"@craftorio/desktop": patch\n---\n\nThe Inbox no longer flickers on refresh (#51).\n' },
];
const draft = (language, o = {}) => notes().draftNotes({ version: '1.9.0', date: '2026-12-06', issues: ISSUES, changesets: CHANGESETS, language, previous: '1.8.1', ...o });

// the `### Heading` sections of a section's Markdown: { heading: item lines }
function sections(md) {
  const out = {};
  let current = null;
  for (const line of String(md).split(/\r?\n/)) {
    const h = /^### (.+)$/.exec(line);
    if (h) { current = h[1].trim(); out[current] = []; continue; }
    if (current && line.startsWith('- ')) out[current].push(line);
  }
  return out;
}
const numbersOf = (lines = []) => lines.flatMap((l) => [...l.matchAll(/#(\d+)\b/g)].map((m) => Number(m[1]))).sort((a, b) => a - b);
const occurrences = (text, needle) => String(text).split(needle).length - 1;

test('#280 the English notes have the sections Breaking changes, Features, Fixes, Performance and Other, nothing else', () => {
  const found = Object.keys(sections(draft('en'))).sort();
  assert.deepEqual(found, ['Breaking changes', 'Features', 'Fixes', 'Other', 'Performance']);
});

test('#280 each issue goes under its type: feat in Features, fix in Fixes, perf in Performance, breaking in Breaking changes', () => {
  const s = sections(draft('en'));
  assert.deepEqual(numbersOf(s.Features), [41, 50]);
  assert.deepEqual(numbersOf(s.Fixes), [42, 51]);
  assert.deepEqual(numbersOf(s.Performance), [43]);
  assert.deepEqual(numbersOf(s['Breaking changes']), [47]);
});

test('#280 Other folds the docs, test, chore and ci issues', () => {
  assert.deepEqual(numbersOf(sections(draft('en')).Other), [44, 45, 46, 48]);
});

test('#280 every item line cites its issue (#n), and an issue is listed once', () => {
  const md = draft('en');
  const items = Object.values(sections(md)).flat();
  assert.equal(items.length, 10);
  for (const line of items) assert.match(line, /#\d+\b/, line);
  for (const n of [41, 42, 43, 44, 45, 46, 47, 48, 50, 51]) assert.equal(occurrences(md, `#${n}`), 1, `#${n} in\n${md}`);
});

test('#280 an issue merged without a changeset reaches the notes under its type, next to the changesets\' lines', () => {
  const s = sections(notes().draftNotes({ version: '1.9.0', date: '2026-12-06', issues: [typed(41, 'Export the roadmap as CSV', 'type:feat'), typed(50, 'A warmer dark theme', 'type:feat')], changesets: [CHANGESETS[0]], language: 'en' }));
  assert.equal(s.Features?.length, 2, JSON.stringify(s));
  assert.equal(s.Features.some((l) => l.includes('Export the roadmap as CSV') && /#41\b/.test(l)), true, s.Features.join('\n'));
  assert.equal(s.Features.some((l) => l.includes('A warmer theme for the dark mode') && /#50\b/.test(l)), true, s.Features.join('\n'));
});

test('#280 the pt-BR notes: Desempenho and Outros, and Portuguese headings for features, fixes and breaking changes', () => {
  const s = sections(draft('pt-BR'));
  const headings = Object.keys(s);
  assert.equal(headings.length, 5, headings.join(', '));
  assert.deepEqual(numbersOf(s.Desempenho), [43]);
  assert.deepEqual(numbersOf(s.Outros), [44, 45, 46, 48]);
  const features = headings.find((h) => /^(Funcionalidades|Novidades)$/.test(h));
  const fixes = headings.find((h) => /^Corre(ção|ções)$/.test(h));
  const breaking = headings.find((h) => /incompatíve(l|is)/i.test(h));
  assert.ok(features && fixes && breaking, headings.join(', '));
  assert.deepEqual(numbersOf(s[features]), [41, 50]);
  assert.deepEqual(numbersOf(s[fixes]), [42, 51]);
  assert.deepEqual(numbersOf(s[breaking]), [47]);
});

test('#280 the Releases screen: a type:feat issue decides a minor and decidedBy lists it', () => {
  const { buildOverview } = require('../../domains/releases/release-overview');
  const list = {
    projectId: 'p', run: null, candidates: [],
    next: {
      since: '2026-12-03T00:00:00.000Z', commits: 3, cost: 0, generated: true, notes: '', runs: [],
      issues: [typed(253, 'Roadmap block', 'type:fix'), typed(267, 'Project Settings', 'type:feat'), typed(300, 'Docs', 'type:docs')],
    },
    releases: [{ version: '1.6.0', tag: 'v1.6.0', date: '2026-12-03T00:00:00.000Z', issues: [], runs: [] }],
  };
  const v = buildOverview({ list, now: Date.parse('2026-12-04T00:00:00.000Z') }).next.version;
  assert.equal(v.bump, 'minor');
  assert.equal(v.suggested, '1.7.0');
  assert.deepEqual(v.decidedBy, [267]);
});

test('#280 release.yaml: the notes writer keeps the draft\'s sections by type', () => {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', 'release.yaml'));
  const prompt = String(wf.agents?.notes_writer?.system_prompt || '');
  assert.ok(prompt, 'workflows/release.yaml has a notes_writer agent with a system_prompt');
  assert.match(prompt, /\btypes?\b/i, prompt);
});
