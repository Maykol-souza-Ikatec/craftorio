// #421 Craftorio reviews the PRs people open (not factory runs) on a project with the option on.
// Acceptance tests, written before the code: the module is required inside each test.
//
// The interface these tests assume (packages/engine/engine/pr-review.js):
//   reviewStarts({ settings, pulls, memory }) → { starts: [{ number, url, head }], memory }
//     settings { enabled, threshold, budget_usd }; pulls [{ number, url, author, bot, runId, state, headSha }];
//     one review per new head commit of a person's open PR, never per poll; memory is plain JSON.
//   reviewEvent({ score, threshold }) → 'approve' | 'request_changes'
//   uiFilesChanged(files) → boolean
//   reviewPlan({ files, issueBody }) → { ui, mockups } (mockups as ui-review-checks.js issueMockups)
//   templateFindings({ body, files }) → [{ check: 'linked_issue'|'tests'|'screenshots', message }]
//   githubReviewPayload({ head, score, threshold, summary, notes }) → { commit_id, event, body, comments }
//   gitlabReviewPayload({ head, base, start, score, threshold, summary, notes }) → { approve, note, discussions }
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../engine/pr-review');

const ON = { enabled: true, threshold: 80, budget_usd: 2 };
const pull = (extra = {}) => ({
  number: 7, url: 'https://github.com/acme/shop/pull/7', author: 'maria', bot: false, runId: null, state: 'open', headSha: 'aaa111', ...extra,
});

// ---- reviewStarts ------------------------------------------------------------------------------

test('#421 reviewStarts: a person\'s open PR on a project with the option on starts one review of its head', () => {
  const { starts } = load().reviewStarts({ settings: ON, pulls: [pull()], memory: undefined });
  assert.deepEqual(starts.map((s) => [s.number, s.url, s.head]), [[7, 'https://github.com/acme/shop/pull/7', 'aaa111']]);
});

test('#421 reviewStarts: the same head commit on the next poll starts no review', () => {
  const { reviewStarts } = load();
  const first = reviewStarts({ settings: ON, pulls: [pull()], memory: undefined });
  const second = reviewStarts({ settings: ON, pulls: [pull()], memory: first.memory });
  assert.equal(second.starts.length, 0);
});

test('#421 reviewStarts: a new head commit starts exactly one review of it', () => {
  const { reviewStarts } = load();
  const first = reviewStarts({ settings: ON, pulls: [pull()], memory: undefined });
  const second = reviewStarts({ settings: ON, pulls: [pull({ headSha: 'bbb222' })], memory: first.memory });
  const third = reviewStarts({ settings: ON, pulls: [pull({ headSha: 'bbb222' })], memory: second.memory });
  assert.deepEqual([second.starts.map((s) => s.head), third.starts.length], [['bbb222'], 0]);
});

test('#421 reviewStarts: the option off starts no review', () => {
  const { starts } = load().reviewStarts({ settings: { ...ON, enabled: false }, pulls: [pull()], memory: undefined });
  assert.equal(starts.length, 0);
});

test('#421 reviewStarts: a PR a factory run opened (runId) is not reviewed', () => {
  const { starts } = load().reviewStarts({ settings: ON, pulls: [pull({ runId: 'r1' })], memory: undefined });
  assert.equal(starts.length, 0);
});

test('#421 reviewStarts: a bot\'s PR is not reviewed', () => {
  const { starts } = load().reviewStarts({ settings: ON, pulls: [pull({ author: 'app/dependabot', bot: true })], memory: undefined });
  assert.equal(starts.length, 0);
});

test('#421 reviewStarts: a closed or merged PR is not reviewed', () => {
  const { starts } = load().reviewStarts({ settings: ON, pulls: [pull({ state: 'closed' }), pull({ number: 8, state: 'merged' })], memory: undefined });
  assert.equal(starts.length, 0);
});

test('#421 reviewStarts: the memory survives a JSON round trip (no new review after a restart)', () => {
  const { reviewStarts } = load();
  const first = reviewStarts({ settings: ON, pulls: [pull()], memory: undefined });
  const saved = JSON.parse(JSON.stringify(first.memory));
  const again = reviewStarts({ settings: ON, pulls: [pull()], memory: saved });
  assert.equal(again.starts.length, 0);
});

test('#421 reviewStarts: two PRs are tracked independently', () => {
  const { reviewStarts } = load();
  const a = pull();
  const b = pull({ number: 9, url: 'https://github.com/acme/shop/pull/9', headSha: 'ccc333' });
  const first = reviewStarts({ settings: ON, pulls: [a, b], memory: undefined });
  const second = reviewStarts({ settings: ON, pulls: [a, { ...b, headSha: 'ddd444' }], memory: first.memory });
  assert.deepEqual(
    [first.starts.map((s) => s.number).sort((x, y) => x - y), second.starts.map((s) => `${s.number}:${s.head}`)],
    [[7, 9], ['9:ddd444']],
  );
});

// ---- reviewEvent -------------------------------------------------------------------------------

test('#421 reviewEvent: approve at or above the owner\'s threshold, request changes below', () => {
  const { reviewEvent } = load();
  assert.deepEqual(
    [reviewEvent({ score: 80, threshold: 80 }), reviewEvent({ score: 95, threshold: 80 }), reviewEvent({ score: 79, threshold: 80 })],
    ['approve', 'approve', 'request_changes'],
  );
});

// ---- uiFilesChanged ----------------------------------------------------------------------------

test('#421 uiFilesChanged: a screen or a stylesheet is a UI file', () => {
  const { uiFilesChanged } = load();
  assert.deepEqual(
    [uiFilesChanged(['fronts/build/views/pulls/pulls-preview.js']), uiFilesChanged(['packages/ui-kit/styles/base.css'])],
    [true, true],
  );
});

test('#421 uiFilesChanged: a test file under a front or the UI kit is not a UI file', () => {
  const { uiFilesChanged } = load();
  assert.deepEqual(
    [uiFilesChanged(['fronts/build/test/run-pull-requests/renderer-pulls-812.test.js']), uiFilesChanged(['packages/ui-kit/test/renderer-app-harness.js'])],
    [false, false],
  );
});

test('#421 uiFilesChanged: engine code, the README and no file are not UI files', () => {
  const { uiFilesChanged } = load();
  assert.deepEqual(
    [uiFilesChanged(['packages/engine/engine/pr-watcher.js']), uiFilesChanged(['README.md']), uiFilesChanged([])],
    [false, false, false],
  );
});

// ---- reviewPlan --------------------------------------------------------------------------------

const ISSUE_WITH_FRAME = 'The screen\n\n![C1.png](https://example.com/C1.png)\n';

test('#421 reviewPlan: UI files changed → the UI Reviewer runs against the linked issue\'s design frames', () => {
  const plan = load().reviewPlan({ files: ['fronts/build/views/pulls/pulls-preview.js'], issueBody: ISSUE_WITH_FRAME });
  assert.equal(plan.ui, true);
  assert.deepEqual(plan.mockups.map((m) => [m.file, m.ref]), [['C1.png', 'https://example.com/C1.png']]);
});

test('#421 reviewPlan: no UI file → no UI review and no mockups, even when the issue has frames', () => {
  const plan = load().reviewPlan({ files: ['packages/engine/engine/pr-watcher.js'], issueBody: ISSUE_WITH_FRAME });
  assert.deepEqual([plan.ui, plan.mockups.length], [false, 0]);
});

// ---- templateFindings --------------------------------------------------------------------------

const checks = (findings) => findings.map((f) => f.check).sort();

test('#421 templateFindings: a linked issue and a changed test, no UI file → no finding', () => {
  const findings = load().templateFindings({ body: 'Closes #12', files: ['packages/engine/engine/pr-watcher.js', 'packages/engine/test/x.test.js'] });
  assert.deepEqual(checks(findings), []);
});

test('#421 templateFindings: a body without an issue reference → linked_issue', () => {
  const findings = load().templateFindings({ body: 'Some change', files: ['packages/engine/test/x.test.js'] });
  assert.deepEqual(checks(findings), ['linked_issue']);
});

test('#421 templateFindings: no test file changed → tests', () => {
  const findings = load().templateFindings({ body: 'Closes #12', files: ['packages/engine/engine/pr-watcher.js'] });
  assert.deepEqual(checks(findings), ['tests']);
});

test('#421 templateFindings: a UI file changed and no image in the body → screenshots', () => {
  const findings = load().templateFindings({ body: 'Closes #12', files: ['fronts/build/views/pulls/pulls-preview.js', 'packages/engine/test/x.test.js'] });
  assert.deepEqual(checks(findings), ['screenshots']);
});

test('#421 templateFindings: a UI file changed with an image in the body → no screenshots finding', () => {
  const body = 'Closes #12\n\n![after](https://example.com/after.png)';
  const findings = load().templateFindings({ body, files: ['fronts/build/views/pulls/pulls-preview.js', 'packages/engine/test/x.test.js'] });
  assert.deepEqual(checks(findings), []);
});

test('#421 templateFindings: every finding has a message', () => {
  const findings = load().templateFindings({ body: 'Some change', files: ['fronts/build/views/pulls/pulls-preview.js'] });
  assert.deepEqual([checks(findings), findings.every((f) => typeof f.message === 'string' && f.message.length > 0)], [['linked_issue', 'screenshots', 'tests'], true]);
});

// ---- the GitHub review -------------------------------------------------------------------------

const NOTES = [
  { file: 'src/a.js', line: 12, severity: 'major', description: 'Unchecked null on the response' },
  { file: 'src/b.js', line: null, severity: 'minor', description: 'The module lacks a header comment' },
];

test('#421 githubReviewPayload: the head commit, the score and threshold in the body, APPROVE at the threshold', () => {
  const p = load().githubReviewPayload({ head: 'aaa111', score: 82, threshold: 80, summary: 'Looks good', notes: [] });
  assert.deepEqual([p.commit_id, p.event, p.body.includes('82'), p.body.includes('80')], ['aaa111', 'APPROVE', true, true]);
});

test('#421 githubReviewPayload: below the threshold → REQUEST_CHANGES', () => {
  const p = load().githubReviewPayload({ head: 'aaa111', score: 72, threshold: 80, summary: 'Needs work', notes: [] });
  assert.equal(p.event, 'REQUEST_CHANGES');
});

test('#421 githubReviewPayload: each note with a line is a line comment on the right side', () => {
  const p = load().githubReviewPayload({ head: 'aaa111', score: 72, threshold: 80, summary: 'Needs work', notes: NOTES });
  assert.deepEqual(
    p.comments.map((c) => [c.path, c.line, c.side, c.body.includes('Unchecked null on the response')]),
    [['src/a.js', 12, 'RIGHT', true]],
  );
});

test('#421 githubReviewPayload: a note without a line is in the review body, not a line comment', () => {
  const p = load().githubReviewPayload({ head: 'aaa111', score: 72, threshold: 80, summary: 'Needs work', notes: NOTES });
  assert.deepEqual(
    [p.body.includes('The module lacks a header comment'), p.comments.some((c) => c.body.includes('The module lacks a header comment'))],
    [true, false],
  );
});

test('#421 githubReviewPayload: never a merge', () => {
  const { githubReviewPayload } = load();
  const payloads = [82, 50].map((score) => githubReviewPayload({ head: 'aaa111', score, threshold: 80, summary: 's', notes: NOTES }));
  assert.deepEqual(
    payloads.map((p) => [['APPROVE', 'REQUEST_CHANGES'].includes(p.event), Object.hasOwn(p, 'merge'), Object.hasOwn(p, 'merge_method')]),
    [[true, false, false], [true, false, false]],
  );
});

// ---- the GitLab review -------------------------------------------------------------------------

const GL = { head: 'aaa111', base: 'bbb000', start: 'ccc000', summary: 'Review', notes: NOTES };

test('#421 gitlabReviewPayload: approve at or above the threshold, not below; the note carries the score', () => {
  const { gitlabReviewPayload } = load();
  const up = gitlabReviewPayload({ ...GL, score: 80, threshold: 80 });
  const down = gitlabReviewPayload({ ...GL, score: 64, threshold: 80 });
  assert.deepEqual([up.approve, down.approve, up.note.includes('80'), down.note.includes('64')], [true, false, true, true]);
});

test('#421 gitlabReviewPayload: each note with a line is a text discussion on the new line of the MR\'s diff', () => {
  const p = load().gitlabReviewPayload({ ...GL, score: 64, threshold: 80 });
  assert.deepEqual(
    p.discussions.map((d) => [
      d.position.position_type, d.position.new_path, d.position.new_line,
      d.position.head_sha, d.position.base_sha, d.position.start_sha, d.body.includes('Unchecked null on the response'),
    ]),
    [['text', 'src/a.js', 12, 'aaa111', 'bbb000', 'ccc000', true]],
  );
});

test('#421 gitlabReviewPayload: never a merge', () => {
  const p = load().gitlabReviewPayload({ ...GL, score: 90, threshold: 80 });
  assert.deepEqual([Object.hasOwn(p, 'merge'), Object.hasOwn(p, 'merge_method'), Object.hasOwn(p, 'merge_when_pipeline_succeeds')], [false, false, false]);
});
