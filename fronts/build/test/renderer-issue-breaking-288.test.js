// #288: a breaking issue shown and marked in the Backlog. Contract the developer provides (chosen here):
// - views/backlog/backlog-issue-type.js typeChip(issue) also renders a breaking badge,
//   data-testid="issue-breaking-badge", for an issue IssueTypes.isBreakingIssue reads as breaking (Backlog rows
//   and roadmap items already draw typeChip, #277); none for another issue.
// The New issue form's "Breaking change" checkbox is the issue workflow's input `breaking` (checked in
// packages/engine/test/breaking-change-288.test.js and the backlog-local E2E scenario).
// backlog-issue-type.js runs alone in a vm with the real IssueTypes (as renderer-issue-type-277.test.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
function loadIssueType() {
  const vm = require('vm');
  const ctx = {
    window: { Select: { markup: (attrs) => `<select ${attrs}></select>` } },
    IssueTypes: require('@craftorio/shared/issue-types'),
    esc: (s) => String(s ?? ''),
    t: (k) => k,
    Element: class {},
    document: { addEventListener: () => {} },
  };
  vm.runInNewContext(fs.readFileSync(pageFileOf('views/backlog/backlog-issue-type.js'), 'utf8'), ctx);
  return ctx.window.BacklogIssueType;
}
const BADGE = /data-testid="issue-breaking-badge"/;

test('#288 a breaking issue (labelled `breaking`) shows the breaking badge beside its type chip', () => {
  const api = loadIssueType();
  const html = String(api.typeChip({ labels: [{ name: 'type:feat' }, { name: 'breaking' }] }));
  assert.deepEqual([/data-type="feat"/.test(html), BADGE.test(html)], [true, true]);
});

// The run screen's title row (views/run/run-header.js renderRunTitle, beside the Simulated badge) shows a breaking
// badge, data-testid="run-breaking-badge", for a breaking run (the run's `breaking`, recorded in summary.json).
// renderRunTitle has no cheap render seam (it writes into the page): its source is checked, as #277 does.
test('#288 the run screen\'s title shows a breaking badge (run-breaking-badge) for a breaking run', () => {
  const src = fs.readFileSync(pageFileOf('views/run/run-header.js'), 'utf8');
  const fn = /function renderRunTitle\(r\) \{[\s\S]*?\n\}/.exec(src)?.[0] || '';
  assert.deepEqual([/run-breaking-badge/.test(fn), /\br\.breaking\b/.test(fn)], [true, true]);
});

test('#288 an issue that is not breaking shows no breaking badge', () => {
  const api = loadIssueType();
  assert.equal(BADGE.test(String(api.typeChip({ labels: [{ name: 'type:feat' }] }))), false);
});
