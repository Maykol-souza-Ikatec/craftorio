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

const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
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

test('#277 the New issue form offers a type picker (issue-type-picker) built from the 11 types, the suggestion pre-selected', () => {
  const files = withTestid('issue-type-picker');
  assert.notDeepEqual(files, []);
  const src = sources().filter((s) => files.includes(s.file)).map((s) => s.src).join('\n');
  assert.equal(/ISSUE_TYPES/.test(src) && /suggestIssueType/.test(src), true);
});
