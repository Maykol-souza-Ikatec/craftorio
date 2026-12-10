// #277: the Inbox card's type picker (fronts/plan/views/inbox/inbox-issue-type.js): pickerHtml with the card's
// type pre-selected and tagsWith, the tags inbox.js saves. The module runs in a vm with stubbed page globals
// (Select.markup, esc, t) and the shared IssueTypes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const IssueTypes = require('@craftorio/shared/issue-types');

const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);

function load() {
  const window = {
    Select: { markup: (attrs, options, value) => `<select ${attrs}>${options.map(([v, l]) => `<option value="${v}"${v === value ? ' selected' : ''}>${l}</option>`).join('')}</select>` },
  };
  const ctx = { window, IssueTypes, esc: (s) => String(s), t: (k) => k };
  vm.runInNewContext(fs.readFileSync(pageFileOf('views/inbox/inbox-issue-type.js'), 'utf8'), ctx);
  return window.InboxIssueType;
}

test('#277 the Inbox picker lists the 11 types with the card\'s type tag selected', () => {
  const html = load().pickerHtml({ id: 'c1', title: 'A CSV export', tags: ['type:perf'] });
  assert.match(html, /data-testid="card-issue-type"/);
  assert.equal((html.match(/<option /g) || []).length, 11);
  assert.match(html, /<option value="perf" selected>/);
  assert.match(html, /<label for="inbox-card-type"/);
});

test('#277 a card without a type tag pre-selects fix for a bug and the suggestion otherwise', () => {
  const { pickerHtml } = load();
  assert.match(pickerHtml({ id: 'c1', title: 'Something', type: 'bug' }), /<option value="fix" selected>/);
  assert.match(pickerHtml({ id: 'c2', title: 'docs: the gates', type: 'idea' }), /<option value="docs" selected>/);
  assert.equal(pickerHtml(null), '');
});

test('#277 tagsWith swaps the type tag and keeps the card\'s other tags', () => {
  assert.deepEqual([...load().tagsWith({ tags: ['ux', 'type:feat'] }, 'refactor')], ['ux', 'type:refactor']);
});
