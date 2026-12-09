// #317 the PRs screen's review form (fronts/build/views/pulls/pulls-preview.js draftHtml, pulls-review-as.js): on a
// pull request the signed-in account opened (pulls:detail's reviewAs: own, approve false, requestChanges false)
// Approve and Request changes are drawn disabled (data-testid pr-review-kind-<value>) with one line saying why
// (pr-review-own) and the PR's Merge one click away (pr-review-own-merge); on someone else's PR every verdict is
// enabled. A review GitHub refuses (pulls:submitReview's code) shows a sentence in the app's language, not the JSON,
// with the raw answer behind Details (pr-review-error-details), and the summary stays in the form.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness, as renderer-pulls-review-228.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');
const contract = require('@craftorio/contract');

const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
const APP_INFO = { simulationOnly: false };
const URL = 'https://github.com/acme/shop/pull/501';
const methodOf = (channel) => contract.entries.find((e) => e.channel === channel).method;

const PULL = {
  number: 501, title: 'Channel PR 501', url: URL, author: 'eduardo', bot: false, draft: false,
  state: 'open', head: 'feat-501', base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 1, changedFiles: 1, additions: 2, deletions: 1, ci: { status: 'passed', passed: 1, total: 1, failed: [] },
  review: { status: 'none', by: [] }, conflicts: { status: 'none' }, runId: null, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: false },
};
const LIST = async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 1, merged: 0, closed: 0 }, pulls: [PULL], groups: { needYou: [PULL], waiting: [], others: [] }, nextCursor: null }] });
const FILES = [{ path: 'lib/alpha.js', status: 'modified', additions: 2, deletions: 1, fixRound: null, viewed: false }];
const DIFFS = { 'lib/alpha.js': { commit: 'c1c1c1c', hunks: [{ header: '@@ -1,1 +1,2 @@', lines: [{ kind: 'add', old: null, new: 1, text: 'newCall();' }] }] } };
const detailWith = (reviewAs) => ({
  body: 'Body of 501.', labels: [], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-20T10:20:00Z', actor: 'eduardo', commits: 1, files: 1 }],
  threads: [], reviews: [], checks: [], files: FILES, diffs: DIFFS, commits: [], sinceReview: null,
  ...(reviewAs ? { reviewAs } : {}),
});
const OWN = { author: 'eduardo', login: 'eduardo', own: true, approve: false, requestChanges: false };
const OTHERS = { author: 'ana', login: 'eduardo', own: false, approve: true, requestChanges: true };
const RAW = '{"message":"Unprocessable Entity","errors":["Review Can not approve your own pull request"],"documentation_url":"https://docs.github.com/rest/pulls/reviews#create-a-review-for-a-pull-request","status":"422"}gh: Unprocessable Entity (HTTP 422)';

// the PRs screen with PR 501's Review open; `review` answers pulls:submitReview, `merge` pulls:merge
async function openReview(reviewAs, { review = async () => ({ ok: true }), merge = async () => ({ merged: true }) } = {}) {
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, listPullRequests: LIST, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      [methodOf('pulls:detail')]: async () => detailWith(reviewAs),
      [methodOf('pulls:draft')]: async () => ({ comments: [] }),
      [methodOf('pulls:submitReview')]: review,
      [methodOf('pulls:merge')]: merge,
    },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  await act(app, '#pp-entry-501', { ppAct: 'select', number: '501' });
  await act(app, '#pp-details', { ppAct: 'details' });
  await act(app, '#pp-review', { ppAct: 'review' });
  return app;
}
async function act(app, sel, dataset) {
  await app.click(sel, { dataset, within: ['#pulls-preview'] });
  await app.settle(30);
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
// the radio of a verdict → 'on' | 'off' | 'absent'
function kindState(html, value) {
  const m = new RegExp(`<input[^>]*data-testid="pr-review-kind-${value}"[^>]*>`).exec(html);
  if (!m) return 'absent';
  return /\sdisabled\b/.test(m[0]) ? 'off' : 'on';
}
const kinds = (html) => ['comment', 'approve', 'request_changes'].map((v) => kindState(html, v));
const part = (html, testid) => (new RegExp(`<[a-z]+[^>]*data-testid="${testid}"[^>]*>[\\s\\S]*?</(p|details)>`).exec(html) || [''])[0];

test('#317 on the owner\'s own PR Approve and Request changes are disabled, Comment stays, and one line says why', async () => {
  const app = await openReview(OWN);
  const html = box(app);
  assert.deepEqual(kinds(html), ['on', 'off', 'off'], html);
  assert.match(text(part(html, 'pr-review-own')), /GitHub does not let you approve or request changes on your own pull request: comment, or merge it\./);
  assert.match(html, /data-testid="pr-review-own-merge"[^>]*data-pp-act="pull-action"[^>]*data-pull-action="merge"/);
  assert.deepEqual(app.errors, []);
});

test('#317 the line\'s Merge merges the PR from the review, one click', async () => {
  const merged = [];
  const app = await openReview(OWN, { merge: async (...a) => { merged.push(a); return { merged: true }; } });
  await act(app, '#pr-review-own-merge', { ppAct: 'pull-action', pullAction: 'merge', url: URL, number: '501' });
  assert.deepEqual(merged.map(([projectId, url, admin]) => [projectId, url, !!admin]), [['shop', URL, false]]);
});

test('#317 on someone else\'s PR every verdict is enabled and no line is shown', async () => {
  const html = box(await openReview(OTHERS));
  assert.deepEqual([kinds(html), html.includes('data-testid="pr-review-own"')], [['on', 'on', 'on'], false], html);
});

test('#317 a detail without reviewAs (the account unread) keeps every verdict enabled', async () => {
  const html = box(await openReview(null));
  assert.deepEqual([kinds(html), html.includes('data-testid="pr-review-own"')], [['on', 'on', 'on'], false], html);
});

test('#317 a refused review shows its sentence, not the JSON; the raw answer is behind Details; the summary stays', async () => {
  const sent = [];
  const review = async (...a) => { sent.push(a); return { ok: false, code: 'own_approve', reason: 'Can not approve your own pull request', error: 'GitHub does not let you approve your own pull request: comment, or merge it.', details: RAW }; };
  const app = await openReview(null, { review });
  const summary = app.el('#pulls-pp-review-body');
  Object.assign(summary.dataset, { ppReviewBody: '' });
  summary.value = 'Looks right to me.';
  app.el('#pulls-preview').dispatchEvent({ type: 'input', target: summary });
  await act(app, '#pr-publish', { ppAct: 'publish' });
  const html = box(app);
  const error = text(part(html, 'pr-review-error'));
  assert.equal(sent.length, 1);
  assert.match(error, /GitHub does not let you approve your own pull request: comment, or merge it\./);
  assert.doesNotMatch(error, /Unprocessable|documentation_url|\{/);
  assert.match(text(part(html, 'pr-review-error-details')), /Can not approve your own pull request/);
  assert.match(html, /Looks right to me\./);
});

test('#317 any other refusal shows the reason GitHub gave, worded by the app', async () => {
  const review = async () => ({ ok: false, code: 'refused', reason: 'Line could not be resolved', error: 'GitHub refused the review: Line could not be resolved', details: '{"errors":["Line could not be resolved"]}' });
  const app = await openReview(OTHERS, { review });
  await act(app, '#pr-publish', { ppAct: 'publish' });
  assert.match(text(part(box(app), 'pr-review-error')), /^GitHub refused the review: Line could not be resolved$/);
});
