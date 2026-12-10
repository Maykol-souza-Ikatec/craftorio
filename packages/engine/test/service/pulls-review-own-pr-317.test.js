// #317 a review GitHub refuses on the PRs screen (service/areas/pulls.js submitPullRequestReview): approving or
// requesting changes on one's own pull request answers HTTP 422 with a JSON body, and the screen showed that answer
// as it came back from `gh`. The refusal is a plain sentence (no JSON around it), the raw answer kept apart for
// "Details", and the draft's comments stay when the review is refused. pulls:detail's reviewAs says whether the PR's
// author is the signed-in account and which verdicts GitHub lets it give.
// Seams: the service on a scratch workspace (./helpers makeService), the fake gh of ../run/pulls-gh-fake-228.js
// (`denied`: every write fails with that output, as `gh api` prints it: the JSON body, then its own line).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { reviewRefusal } = require('../../domains/run/review-refusal');
const { makeService } = require('./helpers');
const { REPO, fakeGh, urlOf } = require('../run/pulls-gh-fake-228');

const DOCS = 'https://docs.github.com/rest/pulls/reviews#create-a-review-for-a-pull-request';
// what `gh api …/reviews -X POST` prints when GitHub refuses the review (the body, then gh's own line)
const refused = (reason) => `${JSON.stringify({ message: 'Unprocessable Entity', errors: [reason], documentation_url: DOCS, status: '422' })}gh: Unprocessable Entity (HTTP 422)`;
const settle = (p) => Promise.resolve().then(() => p).then((r) => r ?? {}, (e) => ({ thrown: String(e?.message || e) }));
const refusal = (r) => String(r.error ?? r.thrown ?? '');
const looksLikeJson = (s) => /[{}[\]]|"message"|documentation_url|HTTP 422/.test(s);

async function setup(t, denied, viewer = null) {
  const gh = fakeGh({ denied, viewer });
  const { service, api } = makeService(t, { readPrJson: (cli, args) => gh.reader(cli, args), runPrCommand: (cli, args) => gh.runner(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pulls-review-317-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  return { api, projectId: p.id };
}
const call = (api, channel, params) => settle(api[channel]?.(params));

test('#317 approving one\'s own PR: the refusal is a plain sentence, not GitHub\'s JSON', async (t) => {
  const { api, projectId } = await setup(t, refused('Review Can not approve your own pull request'));
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  const error = refusal(r);
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.equal(looksLikeJson(error), false, `the error shows GitHub's raw answer: ${error}`);
  assert.match(error, /own pull request/i, error);
});

test('#317 requesting changes on one\'s own PR: the refusal is a plain sentence, not GitHub\'s JSON', async (t) => {
  const { api, projectId } = await setup(t, refused('Review Can not request changes on your own pull request'));
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'request_changes', body: 'Rename it.' });
  const error = refusal(r);
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.equal(looksLikeJson(error), false, `the error shows GitHub's raw answer: ${error}`);
  assert.match(error, /own pull request/i, error);
});

test('#317 any other 422 refusal shows its errors[] text without the JSON around it', async (t) => {
  const { api, projectId } = await setup(t, refused('Line could not be resolved'));
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: 'A note.' });
  const error = refusal(r);
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.equal(looksLikeJson(error), false, `the error shows GitHub's raw answer: ${error}`);
  assert.match(error, /Line could not be resolved/, error);
});

test('#317 the raw answer of a refused review stays available for "Details"', async (t) => {
  const raw = refused('Review Can not approve your own pull request');
  const { api, projectId } = await setup(t, raw);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: '' });
  assert.match(String(r.details ?? ''), /Can not approve your own pull request/, JSON.stringify(r));
});

test('#317 a refused review keeps the draft\'s github comments', async (t) => {
  const { api, projectId } = await setup(t, refused('Review Can not approve your own pull request'));
  const note = { path: 'src/count.js', line: 12, body: 'Use a const here.', to: 'github' };
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: note });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: '' });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual([r.ok === true, (d.comments || []).map((c) => c.body)], [false, [note.body]], JSON.stringify([r, d]));
});

test('#317 the GitHub sentences of the two own-PR refusals say why and what to do instead', () => {
  const approve = reviewRefusal(refused('Review Can not approve your own pull request'));
  const changes = reviewRefusal(refused('Review Can not request changes on your own pull request'));
  assert.deepEqual([approve?.code, changes?.code], ['own_approve', 'own_request_changes']);
  assert.match(approve.error, /approve your own pull request: comment, or merge it/);
  assert.match(changes.error, /request changes on your own pull request: comment, or merge it/);
  // no JSON body (a refusal for permission): not one of these, worded as any write's error
  assert.equal(reviewRefusal('gh: Forbidden (HTTP 403)'), null);
});

// ---- who reviews: pulls:detail's reviewAs --------------------------------------------------------------------

test('#317 the PR\'s author is the signed-in account: its detail says so and offers neither Approve nor Request changes', async (t) => {
  const { api, projectId } = await setup(t, null, 'eduardo');
  const d = await call(api, 'pulls:detail', { projectId, url: urlOf(11) });
  assert.deepEqual(d.reviewAs, { author: 'eduardo', login: 'eduardo', own: true, approve: false, requestChanges: false }, JSON.stringify(d.reviewAs ?? d));
});

test('#317 someone else\'s PR: its detail offers every verdict', async (t) => {
  const { api, projectId } = await setup(t, null, 'eduardo');
  const d = await call(api, 'pulls:detail', { projectId, url: urlOf(14) });
  assert.deepEqual(d.reviewAs, { author: 'app/dependabot', login: 'eduardo', own: false, approve: true, requestChanges: true }, JSON.stringify(d.reviewAs ?? d));
});

test('#317 the signed-in account unread: every verdict stays offered (the refusal, if any, is then said in words)', async (t) => {
  const { api, projectId } = await setup(t, null, null);
  const d = await call(api, 'pulls:detail', { projectId, url: urlOf(11) });
  assert.deepEqual([d.reviewAs?.own, d.reviewAs?.approve, d.reviewAs?.requestChanges], [false, true, true], JSON.stringify(d.reviewAs ?? d));
});
