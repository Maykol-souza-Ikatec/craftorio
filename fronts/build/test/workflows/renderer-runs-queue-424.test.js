// #424: Workflows › Runs shows the run queue above the runs (the "Queue" section: position, title, issue, why, a
// returning run marked "Goes first") and, apart from it, the runs that only wait ("Waiting": a merge with its PR link,
// a person's answer with its gate). Seam: the real page (renderer-app-harness loads index.html's scripts in a vm),
// api.runsBoard returning the board with its `queue` (areas/runs-board.js); the test reads the markup the screen drew.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const summary = { running: 0, activeAgents: 0, waiting: { count: 0, sinceMinutes: null, step: null, runId: null }, last24h: { success: 0, failed: 0, rate: null, prevRate: null }, spent: { usd: 0, tokens: 0, perRunUsd: null, approx: false }, avgMinutes: null, avgRounds: null };
const QUEUE = {
  queued: [
    { position: 1, runId: 'r1', title: 'Returning run', issue: 12, reason: 'returning', returning: true, pr: 12, since: '2026-12-08T10:00:00Z' },
    { position: 2, runId: null, itemId: 'i2', projectId: 'p1', stage: 1, title: 'New roadmap item', issue: 22, reason: 'slot', returning: false, since: '2026-12-08T10:05:00Z' },
  ],
  waiting: [
    { runId: 'r3', title: 'Run waiting for merge', issue: 33, waits: 'merge', pr: 7, prUrl: 'https://github.com/o/r/pull/7', gate: null, since: '2026-12-08T09:00:00Z' },
    { runId: 'r4', title: 'Run waiting for a person', issue: 44, waits: 'gate', pr: null, gate: 'a1', since: '2026-12-08T09:30:00Z' },
  ],
};
const board = async () => ({
  source: 'engine', summary, attention: { items: [], total: 0 }, running: [], done: [],
  // the runs that hold the slots and the ones that wait exist: the screen is not the empty "no runs yet" one
  counts: { all: 4, running: 0, waiting: 0, success: 0, failed: 0 }, workflows: [], origins: [], hiddenSim: 0, totalRuns: 4,
  slots: { used: 3, max: 3, waiting: 2 }, queue: QUEUE,
});

async function openRuns() {
  const app = loadApp({ api: { runsBoard: board, runsBoardDetail: async () => null, listRuns: async () => ({ runs: [] }) } });
  await app.boot();
  app.run("state.workflowsTab = 'runs'; showView('workflows')");
  await app.settle(20);
  return String(app.el('#runsboard-body').innerHTML || '');
}
// the markup of each <li> with the given test id, in order
const items = (html, testid) => html.split(`data-testid="${testid}"`).slice(1).map((s) => s.slice(0, s.indexOf('</li>')));

test('#424 Runs: the Queue section lists the queue in order, the returning run marked "Goes first" with its PR, the new one waiting for a slot', async () => {
  const html = await openRuns();
  const rows = items(html, 'runs-queue-item');
  assert.deepEqual(
    rows.map((r) => [['Returning run', 'New roadmap item'].find((title) => r.includes(title)) || '', r.includes('Goes first'), /PR #12/.test(r), /waiting for a free run slot/.test(r)]),
    [['Returning run', true, true, true], ['New roadmap item', false, false, true]],
  );
  assert.equal(html.indexOf('data-testid="runs-queue-section"') < html.indexOf('data-testid="runs-waiting-section"'), true, 'the Queue comes before Waiting');
});

test('#424 Runs: the Waiting section links a merge to its PR (a new tab) and a person\'s answer to its gate', async () => {
  const html = await openRuns();
  const [merge, gate] = items(html, 'runs-waiting-item');
  const mergeLink = /<a [^>]*data-testid="runs-waiting-link"[^>]*>/.exec(merge)?.[0] || '';
  const gateLink = /<button [^>]*data-testid="runs-waiting-link"[^>]*>/.exec(gate)?.[0] || '';
  assert.deepEqual(
    [merge.includes('waiting for merge'), /href="https:\/\/github\.com\/o\/r\/pull\/7"/.test(mergeLink), /target="_blank"/.test(mergeLink), /waiting for a person(&#39;|&#x27;|')s answer/.test(gate), /data-rb-act="review"/.test(gateLink), /data-rb-id="r4"/.test(gateLink)],
    [true, true, true, true, true, true],
  );
});
