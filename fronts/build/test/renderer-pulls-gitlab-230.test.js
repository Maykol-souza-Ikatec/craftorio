// #230 the PRs screen's words on a GitLab project (fronts/build/views/pulls/pulls.js and pulls-preview.js): a GitLab
// project's screen says MR / merge request (and GitLab, and !<iid>), a GitHub project's still says PR / pull request
// (and GitHub, and #<number>). The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's
// scripts in a vm sandbox; nothing is parsed, the tests read the markup strings the views produce);
// window.api.listPullRequests is stubbed (pulls:list's answer, platform 'gitlab' or 'github'). Acceptance tests,
// written before the code: the view is reached inside each test.
// What these tests read (the words the owner sees, picked where they are stable):
//   - the screen's heading #pulls-heading (menuLabel(currentPlatform()): MRs / PRs);
//   - in the screen (#231: the former Preview, for everyone): an entry's number (.pulls-num: !11 on GitLab, as the real list's pulls.js
//     already writes it; #501 on GitHub), the selected request's details button (data-testid pulls-preview-details),
//     the external link to the request (the <a> whose href is its url: "GitLab" / "GitHub"), the empty list
//     (data-testid pulls-preview-empty) and the platform's error (data-testid pulls-preview-error).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

// #231: the new experience is the PRs screen for everyone, Simulation and Developer modes off, no Preview tab
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
const PLATFORMS = {
  gitlab: { id: 'site', name: 'Site', repo: 'https://gitlab.com/acme/site', url: (n) => `https://gitlab.com/acme/site/-/merge_requests/${n}` },
  github: { id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop', url: (n) => `https://github.com/acme/shop/pull/${n}` },
};

const pull = (platform, number, extra = {}) => ({
  number, title: `Request ${number}`, url: PLATFORMS[platform].url(number), author: 'eduardo', bot: false, draft: false,
  state: 'open', head: `feat-${number}`, base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: null, changedFiles: null, additions: null, deletions: null, ci: { status: 'passed', passed: null, total: null, failed: [] },
  review: { status: 'approved', by: ['ana'] }, conflicts: { status: 'none' }, runId: `r${number}`, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: true },
  ...extra,
});
const project = (platform, pulls, extra = {}) => ({
  projectId: PLATFORMS[platform].id, name: PLATFORMS[platform].name, platform, repo: PLATFORMS[platform].repo, error: null, reason: null,
  counts: { open: pulls.length, merged: 0, closed: 0 }, pulls, groups: { needYou: pulls, waiting: [], others: [] }, nextCursor: null, ...extra,
});
const NUMBER = { gitlab: 11, github: 501 };

// the app on the platform's project, the PRs screen open (#231: the former Preview is the screen, no tab to click)
async function openScreen(platform, { pulls = [pull(platform, NUMBER[platform])], extra = {} } = {}) {
  const p = PLATFORMS[platform];
  const answer = { projects: [project(platform, pulls, extra)] };
  const app = loadApp({
    api: { listProjects: async () => [{ id: p.id, name: p.name, repo: p.repo }], listPullRequests: async () => answer, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO },
    storage: { 'craftorio.currentProject': p.id },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  return app;
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
// the text of the first element carrying data-testid="<id>" (up to its closing tag)
const testidText = (html, id) => text((new RegExp(`<([a-z]+)[^>]*data-testid="${id}"[^>]*>([\\s\\S]*?)</\\1>`).exec(html) || [])[2] || '');
// the text of the link to `url`
const linkText = (html, url) => text((new RegExp(`<a[^>]*href="${url.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</a>`).exec(html) || [])[1] || '');
const numText = (html) => text((/<span[^>]*class="[^"]*pulls-num[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(html) || [])[1] || '');
const saysPr = (s) => /\bPRs?\b|pull requests?/i.test(s);
const saysMr = (s) => /\bMRs?\b|merge requests?/i.test(s);

test('#230 the screen\'s heading says MRs on a GitLab project and PRs on a GitHub one', async () => {
  const gl = await openScreen('gitlab');
  const gh = await openScreen('github');
  assert.deepEqual([text(String(gl.el('#pulls-heading').textContent || '')), text(String(gh.el('#pulls-heading').textContent || ''))], ['MRs', 'PRs']);
});

test('#230 the Preview numbers a GitLab MR !11 (GitLab\'s sign) and a GitHub PR #501', async () => {
  const gl = await openScreen('gitlab');
  const gh = await openScreen('github');
  assert.deepEqual([numText(box(gl)), numText(box(gh))], ['!11', '#501']);
});

test('#230 the Preview\'s details button says MR on a GitLab project, never PR; PR on a GitHub one', async () => {
  const gl = testidText(box(await openScreen('gitlab')), 'pulls-preview-details');
  const gh = testidText(box(await openScreen('github')), 'pulls-preview-details');
  assert.deepEqual([saysMr(gl), saysPr(gl), saysPr(gh), saysMr(gh)], [true, false, true, false], JSON.stringify([gl, gh]));
});

test('#230 the Preview\'s link to the request says GitLab on a GitLab project, GitHub on a GitHub one', async () => {
  const gl = linkText(box(await openScreen('gitlab')), PLATFORMS.gitlab.url(11));
  const gh = linkText(box(await openScreen('github')), PLATFORMS.github.url(501));
  assert.deepEqual([/GitLab/.test(gl), /GitHub/.test(gl), /GitHub/.test(gh)], [true, false, true], JSON.stringify([gl, gh]));
});

test('#230 an empty Preview list says no merge request matches on GitLab, no pull request on GitHub', async () => {
  const gl = testidText(box(await openScreen('gitlab', { pulls: [] })), 'pulls-preview-empty');
  const gh = testidText(box(await openScreen('github', { pulls: [] })), 'pulls-preview-empty');
  assert.deepEqual([saysMr(gl), saysPr(gl), saysPr(gh)], [true, false, true], JSON.stringify([gl, gh]));
});

test('#230 the platform\'s error in the Preview says the merge requests could not be read on GitLab, the pull requests on GitHub', async () => {
  const error = 'glab: 429 Too Many Requests';
  const gl = testidText(box(await openScreen('gitlab', { pulls: [], extra: { error } })), 'pulls-preview-error');
  const gh = testidText(box(await openScreen('github', { pulls: [], extra: { error } })), 'pulls-preview-error');
  assert.deepEqual([saysMr(gl), saysPr(gl), gl.includes('429'), saysPr(gh)], [true, false, true, true], JSON.stringify([gl, gh]));
});

// #230 review fix: GitLab has no "request changes" review, so the review draft does not offer it there
const methodOf = (channel) => require('@craftorio/contract').entries.find((e) => e.channel === channel).method;
const DETAIL = {
  body: 'Body.', labels: [], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 }, timeline: [], threads: [], reviews: [],
  checks: [], reviewDraft: { comments: [] }, files: [], diffs: {}, commits: [], sinceReview: null,
};
async function openReview(platform) {
  const p = PLATFORMS[platform];
  const n = NUMBER[platform];
  const answer = { projects: [project(platform, [pull(platform, n)])] };
  const app = loadApp({
    api: {
      listProjects: async () => [{ id: p.id, name: p.name, repo: p.repo }], listPullRequests: async () => answer, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      [methodOf('pulls:detail')]: async () => DETAIL,
      [methodOf('pulls:files')]: async () => ({ files: [], diffs: {} }),
      [methodOf('pulls:draft')]: async () => ({ comments: [] }),
    },
    storage: { 'craftorio.currentProject': p.id },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  for (const [sel, dataset] of [[`#pp-entry-${n}`, { ppAct: 'select', number: String(n) }], ['#pp-details', { ppAct: 'details' }], ['#pp-review', { ppAct: 'review' }]]) {
    await app.click(sel, { dataset, within: ['#pulls-preview'] });
    await app.settle(30);
  }
  return app;
}
const reviewKinds = (html) => [...html.matchAll(/<input[^>]*name="pp-review-kind"[^>]*value="([^"]*)"/g)].map((m) => m[1]);

test('#230 the review draft of a GitLab MR offers comment and approve, no "request changes"; a GitHub PR\'s offers all three', async () => {
  const gl = reviewKinds(box(await openReview('gitlab')));
  const gh = reviewKinds(box(await openReview('github')));
  assert.deepEqual([gl, gh], [['comment', 'approve'], ['comment', 'approve', 'request_changes']]);
});
