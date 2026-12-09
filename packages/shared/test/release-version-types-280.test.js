// #280: the version suggestion reads the intent, the issues' types (#277, a `type:<t>` label) and the commits'
// Conventional Commit prefixes (#279) since the last release, with semantic-release's rules: breaking → major,
// feat → minor, fix / perf → patch, docs / test / chore / ci / refactor / style / build → no bump on their own.
// Changesets, when there are some, still win, and a mismatch with the types is pointed out.
// Acceptance tests written before the code. The seam they fix (packages/shared/release-version.js):
// - suggestVersion({ last, issues, commits, changesets }) → { version, bump, counts, reason, mismatch }
//     issues: [{ number, labels: string[] }] with a `type:<t>` label; `breaking` (the existing label) makes it major;
//     commits: [{ sha, subject, body }] since the last release (`feat(scope)!: x (#n)`, a `BREAKING CHANGE:` footer);
//     changesets: [{ file, text }] as releases.js reads them (front matter `"pkg": minor`);
//     bump: 'major' | 'minor' | 'patch', and 'none' (or null) when only docs / test / chore / ci shipped;
//     mismatch: { changesets, types } (the two bumps) when the changesets and the types disagree, else null.
// - reasonText(reason): the reason's text cites the issues that decided the bump (#n).
// The Releases screen's use of it (decidedBy) and the notes: packages/engine/test/releases/release-notes-types-280.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');

// loaded inside each test: the behaviour is created by the change
const load = () => require('../release-version');
const suggest = (o) => load().suggestVersion({ last: '1.1.2', ...o });

const typed = (number, ...labels) => ({ number, title: `Issue ${number}`, labels });
const commit = (subject, body = '') => ({ sha: `${subject.length}abc1234`, subject, body });
const changeset = (file, level) => ({ file, text: `---\n"@craftorio/desktop": ${level}\n---\n\nA change.\n` });

test('#280 only fix, perf and docs types suggest a patch: 1.1.2 → 1.1.3', () => {
  const out = suggest({ issues: [typed(10, 'type:fix'), typed(11, 'type:perf'), typed(12, 'type:docs')] });
  assert.equal(out.bump, 'patch');
  assert.equal(out.version, '1.1.3');
});

test('#280 one feat type suggests a minor: 1.1.2 → 1.2.0', () => {
  const out = suggest({ issues: [typed(10, 'type:fix'), typed(11, 'type:feat'), typed(12, 'type:chore')] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.version, '1.2.0');
});

test('#280 a breaking issue (type:feat with the breaking label) suggests a major: 1.1.2 → 2.0.0', () => {
  const out = suggest({ issues: [typed(10, 'type:fix'), typed(11, 'type:feat', 'breaking')] });
  assert.equal(out.bump, 'major');
  assert.equal(out.version, '2.0.0');
});

test('#280 a commit `feat!:` since the last release suggests a major', () => {
  const out = suggest({ issues: [typed(10, 'type:fix')], commits: [commit('fix: keep the scroll (#10)'), commit('feat(api)!: drop the v1 routes')] });
  assert.equal(out.bump, 'major');
  assert.equal(out.version, '2.0.0');
});

test('#280 a commit with a BREAKING CHANGE footer suggests a major, whatever its type', () => {
  const out = suggest({ issues: [], commits: [commit('refactor(config): move the settings file', 'BREAKING CHANGE: the settings file moved to .craftorio/settings.yaml')] });
  assert.equal(out.bump, 'major');
  assert.equal(out.version, '2.0.0');
});

test('#280 only docs, test, chore and ci types suggest no bump', () => {
  const out = suggest({ issues: [typed(10, 'type:docs'), typed(11, 'type:test'), typed(12, 'type:chore'), typed(13, 'type:ci')], commits: [commit('docs: the release flow (#10)'), commit('ci: cache the install')] });
  assert.ok(['none', null].includes(out.bump), `bump ${JSON.stringify(out.bump)}`);
  assert.ok(['', '1.1.2'].includes(out.version), `version ${JSON.stringify(out.version)}`);
});

test('#280 a commit prefix counts with no issue behind it: docs issues and a `feat:` commit suggest a minor', () => {
  const out = suggest({ issues: [typed(10, 'type:docs')], commits: [commit('docs: the release flow (#10)'), commit('feat: export the roadmap as CSV')] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.version, '1.2.0');
});

test('#280 a `fix(scope):` commit with no issue suggests a patch over chore-only issues', () => {
  const out = suggest({ issues: [typed(10, 'type:chore')], commits: [commit('fix(engine): the gate waits for the suites')] });
  assert.equal(out.bump, 'patch');
  assert.equal(out.version, '1.1.3');
});

test('#280 the reason cites the issues that decided the bump (#n), not the others', () => {
  const { reasonText } = load();
  const out = suggest({ issues: [typed(10, 'type:fix'), typed(21, 'type:feat'), typed(22, 'type:feat'), typed(12, 'type:docs')] });
  assert.equal(out.bump, 'minor');
  const text = reasonText(out.reason);
  assert.match(text, /#21\b/, text);
  assert.match(text, /#22\b/, text);
  assert.doesNotMatch(text, /#12\b/, text);
});

test('#280 changesets win over the types: a minor changeset with fix-only types suggests a minor', () => {
  const out = suggest({ issues: [typed(10, 'type:fix')], changesets: [changeset('.changeset/warm-theme-10.md', 'minor')] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.version, '1.2.0');
});

test('#280 changesets saying patch while the types say minor: the changesets win and the mismatch is reported', () => {
  const out = suggest({ issues: [typed(10, 'type:fix'), typed(11, 'type:feat')], changesets: [changeset('.changeset/quiet-hills-10.md', 'patch')] });
  assert.equal(out.bump, 'patch');
  assert.equal(out.version, '1.1.3');
  assert.equal(out.mismatch?.changesets, 'patch');
  assert.equal(out.mismatch?.types, 'minor');
});

test('#280 changesets that agree with the types report no mismatch', () => {
  const out = suggest({ issues: [typed(11, 'type:feat')], changesets: [changeset('.changeset/warm-theme-11.md', 'minor')] });
  assert.equal(out.bump, 'minor');
  assert.equal(out.mismatch ?? null, null);
});
