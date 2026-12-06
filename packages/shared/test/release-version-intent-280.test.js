// #280: the version suggestion's reason names the issues that decided it (packages/shared/release-version.js
// suggestVersion / reasonText), in the cases the acceptance tests (release-version-types-280.test.js) left out:
// a commit naming its issue only in the subject, the issue of a changeset read from its file name
// (`.changeset/<slug>-<n>.md`), and an untyped issue next to a `type:docs` one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { suggestVersion, reasonText } = require('../release-version');

const suggest = (o) => suggestVersion({ last: '1.1.2', ...o });
const typed = (number, ...labels) => ({ number, title: `Issue ${number}`, labels });
const changeset = (file, level, body = 'A change.') => ({ file, text: `---\n"@craftorio/desktop": ${level}\n---\n\n${body}\n` });

test('#280 a feat commit naming its issue only in the subject decides a minor and the reason cites that issue', () => {
  const out = suggest({ commits: [{ sha: 'a1', subject: 'feat: export the roadmap (#41)', body: '' }] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.version, '1.2.0');
  assert.deepEqual(out.reason.values.issues, [41]);
  assert.match(reasonText(out.reason), /#41(?!\d)/);
});

test('#280 a feat commit with an empty closing list (no Closes) still cites the issue its subject names', () => {
  // the shape intentSince gives: `issues` from the closing keywords only, [] without a Closes line
  const out = suggest({ commits: [{ sha: 'a1', subject: 'feat: export the roadmap (#41)', body: '', issues: [] }] });
  assert.equal(out.bump, 'minor');
  assert.deepEqual(out.reason.values.issues, [41]);
});

test('#280 changesets win: the reason cites the issue in the changeset\'s file name', () => {
  const out = suggest({ issues: [typed(50, 'type:fix')], changesets: [changeset('.changeset/warm-theme-50.md', 'minor')] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.version, '1.2.0');
  assert.deepEqual(out.reason.values.issues, [50]);
  assert.match(reasonText(out.reason), /#50(?!\d)/);
});

test('#280 changesets win: a file name without a number cites the issue its text names', () => {
  const out = suggest({ changesets: [changeset('.changeset/quiet-hills.md', 'patch', 'The Inbox no longer flickers (#51).')] });
  assert.equal(out.bump, 'patch');
  assert.deepEqual(out.reason.values.issues, [51]);
});

test('#280 an untyped issue next to a type:docs one counts as a patch, decided by the untyped issue', () => {
  const out = suggest({ issues: [typed(1), typed(2, 'type:docs')] });
  assert.equal(out.bump, 'patch');
  assert.equal(out.version, '1.1.3');
  assert.deepEqual(out.reason.values.issues, [1]);
});
