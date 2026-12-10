// #277: the issue's type shown and picked in the Backlog. The Backlog views run only inside the Electron
// renderer and have no cheap render seam for a row or the New issue form, so these tests check the page
// sources (as renderer-backlog-filters.test.js does). Contract the developer provides (chosen here):
// - a type chip, data-testid="issue-type-chip", on Backlog rows (views/backlog/backlog.js issueRow) and on
//   roadmap items (views/backlog/backlog-roadmap*.js), its type read with the shared issueTypeOf;
// - the New issue form's type picker, data-testid="issue-type-picker", somewhere under views/backlog/, with
//   the suggestion (suggestIssueType) pre-selected.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const BACKLOG_DIR = path.dirname(pageFileOf('views/backlog/backlog.js'));
const sources = () => fs.readdirSync(BACKLOG_DIR).filter((f) => f.endsWith('.js')).map((f) => ({ file: f, src: fs.readFileSync(path.join(BACKLOG_DIR, f), 'utf8') }));
const withTestid = (id) => sources().filter((s) => s.src.includes(`data-testid="${id}"`)).map((s) => s.file);

test('#277 a Backlog row renders the issue-type chip', () => {
  const src = fs.readFileSync(pageFileOf('views/backlog/backlog.js'), 'utf8');
  const row = /function issueRow\(i\) \{[\s\S]*?\n {2}\}/.exec(src)?.[0] || '';
  const chipIn = withTestid('issue-type-chip');
  // the row draws the chip itself or through a helper of a Backlog file that renders it
  assert.equal(chipIn.length > 0 && (/issue-type-chip/.test(row) || /[Tt]ype(Chip|Badge)\(/.test(row)), true, `chip files: ${chipIn.join(', ') || 'none'}`);
});

test('#277 roadmap items show the issue-type chip too', () => {
  const roadmap = sources().filter((s) => /^backlog-roadmap/.test(s.file));
  assert.equal(roadmap.some((s) => /issue-type-chip|[Tt]ype(Chip|Badge)\(/.test(s.src)), true);
});

// ---- the Product Owner draft's type: what Create files is what the select shows ----------------------------
// views/backlog/backlog-issue-type.js runs alone in a vm with the real IssueTypes; the page's globals it uses
// (esc, t, window.Select.markup, the document's change listener) are minimal stand-ins.
class FakeElement {}
function loadIssueType() {
  const vm = require('vm');
  const listeners = [];
  const ctx = {
    window: { Select: { markup: (attrs, options, value) => `<select ${attrs}>${options.map(([v]) => `<option value="${v}"${v === value ? ' selected' : ''}></option>`).join('')}</select>` } },
    IssueTypes: require('@craftorio/shared/issue-types'),
    esc: (s) => String(s ?? ''),
    t: (k) => k,
    Element: FakeElement,
    document: { addEventListener: (type, fn) => { if (type === 'change') listeners.push(fn); } },
  };
  vm.runInNewContext(fs.readFileSync(pageFileOf('views/backlog/backlog-issue-type.js'), 'utf8'), ctx);
  // the owner picks `value` in the open draft's select (data-po-type = its message's ts)
  const pick = (ts, value) => {
    const sel = { dataset: { poType: String(ts) }, value, title: '' };
    const target = Object.assign(new FakeElement(), { closest: () => sel });
    for (const fn of listeners) fn({ target });
  };
  return { api: ctx.window.BacklogIssueType, pick };
}
const selectedOf = (html) => /<option value="(\w+)" selected>/.exec(html)?.[1] || null;

test('#277 a Product Owner draft with no type is filed with the type its select shows (the suggestion of its text)', () => {
  const { api } = loadIssueType();
  const d = { title: 'Crash when the list is empty', body: 'The app crashes.', labels: ['impact:3'], related: [] };
  const html = api.draftHtml(d, 'ts-1');
  assert.deepEqual([selectedOf(html), api.chosen('ts-1', d)], ['fix', 'fix']);
});

test('#277 a Product Owner draft keeps its proposed type until the owner changes it, then files the pick', () => {
  const { api, pick } = loadIssueType();
  const d = { title: 'Cache the layout', body: 'Opens faster.', labels: [], related: [], type: 'perf', typeReason: 'Measured load time' };
  const before = [selectedOf(api.draftHtml(d, 'ts-2')), api.chosen('ts-2', d)];
  pick('ts-2', 'refactor');
  assert.deepEqual([...before, selectedOf(api.draftHtml(d, 'ts-2')), api.chosen('ts-2', d)], ['perf', 'perf', 'refactor', 'refactor']);
});

test('#277 a Backlog row of a legacy `bug` issue shows the fix chip; an issue with no type shows none', () => {
  const { api } = loadIssueType();
  assert.deepEqual([/data-type="fix"/.test(api.typeChip({ labels: [{ name: 'bug' }] })), api.typeChip({ labels: [] })], [true, '']);
});

test('#277 the New issue form offers a type picker (issue-type-picker) built from the 11 types, the suggestion pre-selected', () => {
  const files = withTestid('issue-type-picker');
  assert.notDeepEqual(files, []);
  const src = sources().filter((s) => files.includes(s.file)).map((s) => s.src).join('\n');
  assert.equal(/ISSUE_TYPES/.test(src) && /suggestIssueType/.test(src), true);
});
