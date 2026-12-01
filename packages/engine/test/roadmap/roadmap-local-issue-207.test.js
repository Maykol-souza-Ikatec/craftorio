// #207 acceptance, written before the code: the roadmap resolves an issue by its URL when it has one and by its local
// identity otherwise, never by a bare number across kinds. The bug: the Security tab filed local #204-#206, GitHub
// later gave #204 to a PR and #206 to an issue; roadmap:save with GitHub #206's URL planned the LOCAL #206 (no URL).
//
// Seam (existing): roadmap.js saveStages(dir, projectId, stages, { issues }) / readRoadmap / refreshCopies, what
// roadmap:save and a sync call, with `issues` = backlog.js readBacklog (the synced and the local issues together).
// Collision fixture: a local issue created first, then a synced cache whose platform issue has the number the local
// issue shows (read through run-pr.js defaultTitle, so the fixture holds whatever number space the change picks).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const localBacklog = require('../../domains/backlog/local-backlog');
const backlog = require('../../domains/backlog/backlog');
const roadmap = require('../../domains/roadmap/roadmap');
const { defaultTitle } = require('../../domains/run/run-pr');

const REPO = 'https://github.com/o/r';
const P = 'p207';

const shownNumber = (issue) => Number(String(defaultTitle({ issues: [issue] }) || '').split(' ')[0].match(/\d+/)?.[0]);
const platformIssue = (number) => ({
  number, title: `Platform issue ${number}`, state: 'open', url: `${REPO}/issues/${number}`, body: 'Platform text', labels: [],
  assignees: [], tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', pullRequests: [],
});

function collision(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-local-207-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const made = localBacklog.createLocalIssue(dir, P, { title: 'Private: secret in the logs', body: 'Local text', labels: ['security'], taken: [203, 204, 205] });
  const n = shownNumber(made);
  const platform = platformIssue(n);
  fs.writeFileSync(path.join(dir, `${P}.json`), JSON.stringify({ projectId: P, platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', issues: [platform], epics: [] }));
  const issues = backlog.readBacklog(dir, P).issues;
  return { dir, n, platform, issues, local: issues.find((i) => i.title === made.title) };
}

const items = (dir) => roadmap.readRoadmap(dir, P).stages.flatMap((s) => s.items);
const firstIssue = (item) => (item.issues || [item])[0];

test('#207 roadmap add by URL plans the platform issue, not the local issue with the same number', (t) => {
  const { dir, n, platform, issues } = collision(t);
  roadmap.saveStages(dir, P, [{ name: 'Stage one', items: [{ workflow: 'feature.yaml', issues: [{ number: n, url: platform.url }] }] }], { issues });
  const issue = firstIssue(items(dir)[0]);
  assert.equal(issue.url, platform.url);
  assert.equal(issue.title, platform.title);
  assert.equal(issue.body, 'Platform text');
  assert.equal(String(defaultTitle({ issues: [issue] })), `#${n} ${platform.title}`);
});

test('#207 an item planned for the local issue keeps pointing to it after a platform issue with its number syncs, and when re-saved', (t) => {
  const { dir, platform, issues, local } = collision(t);
  roadmap.saveStages(dir, P, [{ name: 'Stage one', items: [{ workflow: 'feature.yaml', issues: [local] }] }], { issues });
  // a sync refreshes the planned items' copies with the platform's issues (backlog.js syncBacklog)
  roadmap.refreshCopies(dir, P, [platform]);
  // the screen saves the roadmap again as it read it (an edit elsewhere)
  const stored = roadmap.readRoadmap(dir, P).stages;
  roadmap.saveStages(dir, P, stored, { issues: backlog.readBacklog(dir, P).issues });
  const issue = firstIssue(items(dir)[0]);
  assert.equal(issue.title, 'Private: secret in the logs');
  assert.equal(issue.body, 'Local text');
  assert.equal(Boolean(issue.url), false, 'still the local issue: no URL');
  assert.match(String(defaultTitle({ issues: [issue] })), /^L-\d+ Private: secret in the logs$/);
});

test('#207 the platform issue and the local issue with the same number can each have their own roadmap item', (t) => {
  const { dir, platform, issues, local } = collision(t);
  roadmap.saveStages(dir, P, [{
    name: 'Stage one',
    items: [
      { workflow: 'feature.yaml', issues: [{ number: platform.number, url: platform.url }] },
      { workflow: 'security-fix.yaml', issues: [local] },
    ],
  }], { issues });
  const planned = items(dir).map((x) => [x.workflow, firstIssue(x).title, Boolean(firstIssue(x).url)]);
  assert.deepEqual(planned, [
    ['feature.yaml', platform.title, true],
    ['security-fix.yaml', 'Private: secret in the logs', false],
  ]);
});
