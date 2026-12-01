// #207 acceptance, written before the code: a local issue (the local backlog, a private Security issue) gets an
// identity that can never equal a platform number. Before #207 it took the number after the platform's at filing
// time (local-backlog.js createLocalIssue), and GitHub kept numbering issues AND pull requests on one counter, so the
// same "#206" later named a local issue and the platform's issue, and the backlog, the runs and the roadmap mixed them.
//
// Collision fixture: local issues created while the platform's last number was 203, then a sync that brings the
// platform's issue and an open PR whose numbers are the local issues' displayed numbers.
// Seams (existing): local-backlog.js createLocalIssue, backlog.js readBacklog / syncBacklog / linkRuns / freshIssues /
// recordedIssues, roadmap.js saveStages, run-pr.js defaultTitle (the run's title, the run list's), ui-kit
// run-badges.js defaultTitle (the screens' run title rule).
// Assumptions (the issue leaves the format open): a local issue is shown as "L-<n>", a platform one as "#<n>";
// the display is read through the run title rule (defaultTitle) only, never through an id field's name.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const localBacklog = require('../../domains/backlog/local-backlog');
const backlog = require('../../domains/backlog/backlog');
const roadmap = require('../../domains/roadmap/roadmap');
const { defaultTitle } = require('../../domains/run/run-pr');
const RunBadges = require('../../../ui-kit/run-badges');

const REPO = 'https://github.com/o/r';
const P = 'p207';

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-ids-207-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// The head of an issue's run title ("L-3" / "#206")
const shown = (issue) => String(defaultTitle({ issues: [issue] }) || '').split(' ')[0];
// The number an issue shows, whatever its prefix
const shownNumber = (issue) => Number(shown(issue).match(/\d+/)?.[0]);

const platformIssue = (number, title = `Platform issue ${number}`) => ({
  number, title, state: 'open', url: `${REPO}/issues/${number}`, body: 'Platform text', labels: [], assignees: [],
  tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', pullRequests: [],
});

// Two local issues filed after the platform's #203 (a private Security one and a plain one), then a synced cache
// where the platform's issue has the second local issue's displayed number.
function collision(t) {
  const dir = tmpDir(t);
  const secret = localBacklog.createLocalIssue(dir, P, { title: 'Private: token printed in logs', body: 'Keep it private', labels: ['security'], taken: [201, 202, 203] });
  const plain = localBacklog.createLocalIssue(dir, P, { title: 'Local: tidy the settings page', body: 'Local text', taken: [201, 202, 203] });
  const n = shownNumber(plain);
  fs.writeFileSync(path.join(dir, `${P}.json`), JSON.stringify({ projectId: P, platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z', issues: [platformIssue(n)], epics: [] }));
  const all = backlog.readBacklog(dir, P).issues;
  return {
    dir, n, secretTitle: secret.title, plainTitle: plain.title, all,
    local: all.find((i) => i.title === plain.title),
    platform: all.find((i) => i.url === `${REPO}/issues/${n}`),
  };
}

test('#207 a local issue is shown as L-n (run title and the screens\' rule), a platform issue as #n', (t) => {
  const { local, platform, n } = collision(t);
  assert.ok(local, 'the local issue is in the backlog');
  assert.match(String(defaultTitle({ issues: [local] })), /^L-\d+ Local: tidy the settings page$/);
  assert.match(String(RunBadges.defaultTitle({ issues: [local] })), /^L-\d+ Local: tidy the settings page$/);
  assert.equal(String(defaultTitle({ issues: [platform] })), `#${n} Platform issue ${n}`);
  assert.equal(String(RunBadges.defaultTitle({ issues: [platform] })), `#${n} Platform issue ${n}`);
});

test('#207 the backlog never shows two issues under the same label, though a local and a platform issue share the number', (t) => {
  const { all, n } = collision(t);
  const labels = all.map(shown);
  assert.equal(labels.length, 3);
  assert.equal(new Set(labels).size, labels.length, `labels: ${labels.join(', ')}`);
  assert.equal(labels.filter((l) => l === `#${n}`).length, 1, 'only the platform issue is #n');
});

test('#207 a run started for the local issue (as its roadmap item records it) links to it only; the platform\'s run to the platform issue only', async (t) => {
  const { dir, all, local, platform, plainTitle } = collision(t);
  // the roadmap item planned for the local issue, then the issues its run records (as the start does)
  roadmap.saveStages(dir, P, [{ name: 'Stage one', items: [{ workflow: 'feature.yaml', issues: [local] }] }], { issues: all });
  const item = roadmap.readRoadmap(dir, P).stages[0].items[0];
  const { issues: fresh } = await backlog.freshIssues({ item, fromPlatform: false, cache: backlog.readBacklog(dir, P) });
  const recorded = backlog.recordedIssues(fresh);
  assert.equal(recorded[0].title, plainTitle, 'the run records the local issue');
  const runs = [
    { runId: 'r-local', workflow: 'Feature', status: 'running', startedAt: '2026-11-21T10:00:00Z', mock: false, issues: recorded },
    { runId: 'r-platform', workflow: 'Feature', status: 'running', startedAt: '2026-11-21T11:00:00Z', mock: false, issues: [{ number: platform.number, url: platform.url, title: platform.title }] },
  ];
  const linked = backlog.linkRuns(backlog.readBacklog(dir, P).issues, runs);
  const runsOf = (pick) => (linked.find(pick)?.runs || []).map((r) => r.runId);
  assert.deepEqual(runsOf((i) => i.title === plainTitle), ['r-local']);
  assert.deepEqual(runsOf((i) => i.url === platform.url), ['r-platform']);
  // the run's title names the same issue as its roadmap item
  assert.equal(String(defaultTitle({ issues: recorded })), String(defaultTitle({ issues: item.issues })));
  assert.match(String(defaultTitle({ issues: recorded })), /^L-\d+ /);
});

test('#207 a sync bringing a platform issue and a PR with the local issues\' numbers leaves the local issues as they were', async (t) => {
  const { dir, n, secretTitle, plainTitle } = collision(t);
  const secretNumber = shownNumber(backlog.readBacklog(dir, P).issues.find((i) => i.title === secretTitle));
  const before = backlog.readBacklog(dir, P).issues.filter((i) => !i.url).map((i) => [i.title, shown(i)]);
  const exec = async (_cli, a) => {
    if (a[0] === 'issue' && a[1] === 'list') {
      return JSON.stringify([{ number: n, title: `Platform issue ${n}`, state: 'OPEN', labels: [], url: `${REPO}/issues/${n}`, author: { login: 'o' }, assignees: [], body: '', createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T10:00:00Z' }]);
    }
    if (a[0] === 'pr' && a[1] === 'list') {
      // the platform's PR took the private issue's number, and its title names that number
      return JSON.stringify([{ number: secretNumber, title: `Update the logger (#${secretNumber})`, url: `${REPO}/pull/${secretNumber}`, isDraft: false, body: '', closingIssuesReferences: [] }]);
    }
    return '[]';
  };
  await backlog.syncBacklog({ dir, project: { id: P, repo: REPO }, platform: 'github', exec });
  const after = backlog.readBacklog(dir, P).issues;
  const locals = after.filter((i) => !i.url);
  assert.deepEqual(locals.map((i) => [i.title, shown(i)]).sort(), [...before].sort(), 'same local issues, same labels');
  for (const [, label] of before) assert.match(label, /^L-\d+$/);
  assert.deepEqual(after.find((i) => i.title === secretTitle)?.pullRequests || [], [], 'the PR is not the private issue\'s');
  assert.equal(shown(after.find((i) => i.url === `${REPO}/issues/${n}`)), `#${n}`);
  assert.equal(after.some((i) => i.title === plainTitle), true);
});
