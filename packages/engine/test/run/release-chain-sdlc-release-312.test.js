// #312: a shipped release chains sdlc-release once per initiative (an item with an intent.md in the
// documents' location) whose `issues:` hold an issue of the release; issue-only items and projects with
// no intent chain nothing; an initiative already released with this version is skipped; the initiative
// moves to Released only when the release holds its last issue (record_release's rule, #304, unchanged).
// The interface these tests assume:
// - packages/engine/domains/releases (public entry) releaseItems(dir, { issues, version, folder? }) →
//   the item names (folders under <dir>/<folder>, default docs/work) that have an intent.md whose front
//   matter lists one of `issues` ({ number, url } or a number), without those already `stage: released`
//   with `release: <version>`. Every matching item, not only the first (findItemByIssue returns one).
// - packages/shared/chain-model.js releaseThens({ status, version, items }) → one sdlc-release then per item
//   (see packages/shared/test/chain-sdlc-release-312.test.js).
// - workflows/sdlc-release.yaml declares a `version` input (the chain passes the release's version).
// - record-docs-step.js recordRelease (#304) is unchanged.
require('../../domains/run').useRunComposition();
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');
const { loadWorkflow } = require('../../engine/workflow');

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'sdlc-release.yaml');
const loadReleases = () => require('../../domains/releases');
const loadRecord = () => require('../../engine/record-docs-step');
const loadChain = () => require('@craftorio/shared/chain-model');

const DONE = '2026-12-05-workflows-by-intent';
const OPEN = '2026-12-03-craftorio-docs';
const ISSUE = (n) => ({ number: n, url: `https://github.com/o/r/issues/${n}` });
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
const intent = (item, issues, extra = {}) => `${fm({ item, stage: 'building', status: 'accepted', date: '2026-12-03', issues, translation: 'intent.pt-BR.md', ...extra })}
# Intent: Demo

## Problem

Text.

## Proposed outcome

Text.

## Affected users and systems

Text.

## Constraints

Text.

## Open questions

Text.
`;

// a documents repository in `intents/`: DONE lists #11 and #12, OPEN lists #13 and #14
function docsRepo(t, extra = {}) {
  const r = makeRepo(t, {
    [`intents/${DONE}/intent.md`]: intent(DONE, '[o/r#11, o/r#12]'),
    [`intents/${OPEN}/intent.md`]: intent(OPEN, '[o/r#13, o/r#14]'),
    ...extra,
  });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}
const front = (r, item) => DocModel.frontMatter(fs.readFileSync(path.join(r.dir, 'intents', item, 'intent.md'), 'utf8'));
const items = (r, issues, version = '1.9.0', folder = 'intents') => {
  const { releaseItems } = loadReleases();
  assert.equal(typeof releaseItems, 'function', 'domains/releases exports releaseItems');
  return [...releaseItems(r.dir, { issues, version, folder })].map(String).sort();
};

// ---- which items a release chains (releaseItems) ----------------------------------------------------------

test('#312 releaseItems: every initiative whose issues the release holds, not only the first', (t) => {
  const r = docsRepo(t);
  assert.deepEqual(items(r, [ISSUE(12), ISSUE(13)]), [OPEN, DONE].sort());
});

test('#312 releaseItems: an initiative none of whose issues is in the release is not chained', (t) => {
  const r = docsRepo(t);
  assert.deepEqual(items(r, [ISSUE(11), ISSUE(12)]), [DONE]);
});

test('#312 releaseItems: an issue-only item (no intent.md) chains nothing', (t) => {
  const r = makeRepo(t, { 'intents/2026-12-04-fix-only/plan.md': `${fm({ item: '2026-12-04-fix-only', issues: '[o/r#21]' })}\n# Plan\n` });
  assert.deepEqual(items(r, [ISSUE(21)]), []);
});

test('#312 releaseItems: a project with no documents folder chains nothing', (t) => {
  const r = makeRepo(t, { 'README.md': '# App\n' });
  assert.deepEqual(items(r, [ISSUE(11)], '1.9.0', 'docs/work'), []);
});

test('#312 releaseItems: an initiative already released with this version is skipped', (t) => {
  const r = docsRepo(t, { [`intents/${DONE}/intent.md`]: intent(DONE, '[o/r#11, o/r#12]', { stage: 'released', release: '"1.9.0"' }) });
  assert.deepEqual(items(r, [ISSUE(12), ISSUE(13)]), [OPEN]);
});

test('#312 releaseItems: the items are found in the default documents folder (docs/work) too', (t) => {
  const r = makeRepo(t, { [`docs/work/${DONE}/intent.md`]: intent(DONE, '[o/r#11, o/r#12]') });
  const { releaseItems } = loadReleases();
  assert.equal(typeof releaseItems, 'function', 'domains/releases exports releaseItems');
  assert.deepEqual([...releaseItems(r.dir, { issues: [ISSUE(12)], version: '1.9.0' })].map(String), [DONE]);
});

// ---- the chained workflow takes the version --------------------------------------------------------------

test('#312 sdlc-release declares a version input (the chain passes the release\'s version)', () => {
  const wf = loadWorkflow(WORKFLOW);
  assert.equal(!!wf.inputs?.version, true);
});

// ---- a release with two initiatives, one complete and one not ------------------------------------------

test('#312 a shipped release with two initiatives chains both; only the complete one reaches Released', async (t) => {
  const r = docsRepo(t);
  const release = { version: '1.9.0', issues: [ISSUE(11), ISSUE(12), ISSUE(13)] };
  const chained = items(r, release.issues, release.version);
  assert.deepEqual(chained, [OPEN, DONE].sort(), 'both initiatives are chained');

  const { releaseThens } = loadChain();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  const thens = releaseThens({ status: 'success', version: release.version, items: chained });
  assert.deepEqual(thens.map((x) => [String(x?.workflow).split(/[\\/]/).pop(), x?.inputs?.item, x?.inputs?.version]).sort(),
    [['sdlc-release.yaml', DONE, '1.9.0'], ['sdlc-release.yaml', OPEN, '1.9.0']].sort());

  // each chained sdlc-release's record_release step (#304, unchanged rule)
  const { recordRelease } = loadRecord();
  for (const item of chained) {
    await recordRelease(r.dir, { item, version: release.version, issues: release.issues, folder: 'intents', branch: `sdlc-release/${item}-run-312` });
  }
  const done = front(r, DONE);
  const open = front(r, OPEN);
  assert.deepEqual(
    [String(done.stage), String(done.release).replace(/^["']|["']$/g, ''), String(open.stage), open.release ?? null],
    ['released', '1.9.0', 'building', null],
  );
});

test('#312 a held release (cancelled) chains no sdlc-release, even with initiatives to release', (t) => {
  const r = docsRepo(t);
  const { releaseThens } = loadChain();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  assert.deepEqual(releaseThens({ status: 'cancelled', version: '1.9.0', items: items(r, [ISSUE(11), ISSUE(12)]) }), []);
});
