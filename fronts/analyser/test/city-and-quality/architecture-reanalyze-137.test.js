// #137 acceptance, written before the code: when a REAL run of an issue filed from an Architecture finding (the
// project's <workspace>/architecture/<project>/filed.json) ends with its PR merged, the app updates main and runs
// the report again: one report after the last of several runs ending close together, never after a failed run, a
// run whose PR did not merge, a simulated run or a run of another issue, and never past the Oracle's daily budget
// (budgetRefusal). Under CRAFTORIO_SIMULATION_ONLY the report is the simulated one (no model, no cost).
//
// Seam: the Architecture channels (packages/engine/fronts/analyser/channels/architecture.js) built on a stand-in ctx,
// as the other channel tests build theirs: a real scratch workspace (setupWorkspace), an EventEmitter as ctx.events,
// and the Oracle faked at its boundary (ctx.oracleService() → { oneTurn, budgetRefusal }, oneTurn counted). To count
// a real turn, a test lifts CRAFTORIO_SIMULATION_ONLY for itself (no real model can start: the Oracle is the fake).
// The project is a real clone behind a bare remote (behind-remote-137.js): the merged PR is a new commit upstream.
//
// The contract assumed here (new in #137):
// - architecture.js listens to ctx.events 'run:event' (as channels/refactor.js does for its cadence): an event
//   { type: 'workflow.finished', run_id, status, summary } whose summary is a real run (`mock` false) with status
//   'success', of the project, for an issue (summary.issues[].number, or inputs.issue) recorded in filed.json, and
//   whose PR was merged, starts the report again (the same path as architecture:analyze: update main, facts, report,
//   saved under <workspace>/architecture/<project>/).
// - "its PR was merged" is read from the run as the roadmap reads it: its events show the merge (a `pr.merge` event
//   with merged: true, or a `gh pr merge` action that exited 0: roadmap-status.js mergedPullRequest) or its PR's state
//   (ctx.withPrState / ctx.refreshPr on the run's pr_url) is 'merged'. This fixture gives both for a merged run.
// - the report starts after a quiet period of at most 4 s after the last such run ended; runs ending within it give
//   one report. A pending start is cancelled when the workspace closes (no timer keeps the process alive).
// - the turn is refused by the Oracle's budget like architecture:analyze's (arch.analyze → budgetRefusal): no turn.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const arch = require('@craftorio/engine/domains/oracle/oracle-architecture');
const { setupWorkspace } = require('@craftorio/engine/domains/workspace/workspace');
const { behindRemote, tmp } = require('../helpers/behind-remote-137');

const PROJECT = 'arch137';
const FILED = [432, 433];
const OTHER_ISSUE = 900;
const ISSUE_URL = (n) => `https://github.com/o/r/issues/${n}`;
const PR_URL = (n) => `https://github.com/o/r/pull/${n}`;
const QUIET_MS = 6000; // longer than the 4 s quiet period of the contract

const REPORT = {
  summary: 'A small app after the refactor.',
  areas: [{ area: 'src', verdict: 'Cohesive.' }],
  findings: [{ kind: 'oversized-unit', title: 'app.js still busy', severity: 'low', files: [{ path: 'src/app.js', lines: '1-2' }], evidence: '2 lines, many commits.', refactor: 'Split it.' }],
};

// the Oracle at its boundary: counts each turn; `refusal` is what budgetRefusal answers (null: within budget)
function fakeOracle() {
  const o = {
    turns: 0,
    refusal: null,
    delayMs: 0, // a slow turn, to keep an analysis running
    budgetRefusal: () => o.refusal,
    oneTurn: async () => { o.turns++; if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs)); return { text: JSON.stringify(REPORT), costUsd: 0.2, tokens: { input: 100, output: 20 } }; },
  };
  return o;
}

function setup(t, { real = false } = {}) {
  if (real) {
    const before = process.env.CRAFTORIO_SIMULATION_ONLY;
    delete process.env.CRAFTORIO_SIMULATION_ONLY;
    t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
  }
  const ws = setupWorkspace(tmp(t, 'arch137-ws-'), { persist: false });
  const repo = behindRemote(t);
  fs.writeFileSync(path.join(ws.projects, `${PROJECT}.json`), JSON.stringify({ name: PROJECT, description: '', folder: repo.folder, repo: 'https://github.com/o/r', createdAt: '2026-11-01T00:00:00.000Z' }));
  const archRoot = path.join(ws.root, 'architecture');
  // the findings filed from the Architecture tab before (#730)
  for (const n of FILED) arch.recordFiled(archRoot, PROJECT, `oversized-unit:src/f${n}.js`, { issue: n, issueUrl: ISSUE_URL(n), reportId: 'r0', files: [{ path: `src/f${n}.js` }], at: '2026-11-01T00:00:00.000Z' });
  const oracle = fakeOracle();
  const prStates = new Map(); // the PR's state on the platform (ctx.refreshPr reads it)
  const cachedStates = new Map(); // the PR cache's state when it differs (ctx.withPrState reads it)
  const events = new EventEmitter();
  const stateOf = (url, cached) => (cached && cachedStates.has(url) ? cachedStates.get(url) : prStates.get(url)) || 'unknown';
  const withPrState = (pr) => ({ ...pr, state: stateOf(pr?.url, true), detail: stateOf(pr?.url, true), checkedAt: new Date().toISOString() });
  const ctx = {
    ws, events, host: { appVersion: '9.9.9', isPackaged: false }, active: new Map(),
    oracleService: () => oracle, notify: () => {}, liveRun: () => null,
    withPrState, refreshPr: async (pr) => ({ ...pr, state: stateOf(pr?.url, false), checkedAt: new Date().toISOString() }),
  };
  // built for its listener; `channels` for a test that also calls architecture:analyze itself
  const channels = require('@craftorio/engine/fronts/analyser/channels/architecture')(ctx);
  const channel = (name) => channels.find((c) => c.channel === name).fn;
  t.after(() => { events.removeAllListeners(); ctx.ws = null; });
  const reports = () => arch.listReports(archRoot, PROJECT);
  let seq = 0;
  // a run of `issue` that ended: written as the engine leaves it, then its workflow.finished pushed
  // mergeEvent false: merged on the platform (the PR monitor's path), no merge in the run's events; cached: the PR
  // cache's stale state then
  function endRun({ issue = FILED[0], status = 'success', mock = false, merged = true, mergeEvent = merged, cached = null } = {}) {
    const runId = `20261128-1200${String(++seq).padStart(2, '0')}-r137${seq}`;
    const dir = path.join(ws.runs, runId);
    fs.mkdirSync(dir, { recursive: true });
    const prNumber = 70 + seq;
    const at = new Date().toISOString();
    const started = new Date(Date.now() - 60000).toISOString();
    prStates.set(PR_URL(prNumber), merged ? 'merged' : 'open');
    if (cached) cachedStates.set(PR_URL(prNumber), cached);
    const evs = [
      { type: 'workflow.started', ts: started, run_id: runId, workflow: 'refactor', project_id: PROJECT, inputs: { issue: String(issue), repo_path: repo.folder } },
      { type: 'step.finished', ts: at, run_id: runId, step_id: 'open_pr', status: 'success', output: { pr_url: PR_URL(prNumber), pr_number: prNumber } },
      ...(mergeEvent ? [{ type: 'pr.merge', ts: at, run_id: runId, merged: true, pr_url: PR_URL(prNumber) }] : []),
      { type: 'workflow.finished', ts: at, run_id: runId, status },
    ];
    fs.writeFileSync(path.join(dir, 'events.jsonl'), evs.map((e) => JSON.stringify(e)).join('\n') + '\n');
    const summary = {
      run_id: runId, workflow: 'refactor', project_id: PROJECT, issues: [{ number: issue, url: ISSUE_URL(issue) }], status,
      started_at: started, finished_at: at, inputs: { issue: String(issue), repo_path: repo.folder }, mock, sessions: [],
    };
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary));
    events.emit('run:event', { type: 'workflow.finished', run_id: runId, status, summary });
    return runId;
  }
  return { ws, repo, oracle, reports, endRun, channel };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await pause(100);
  }
  return check();
}
const realReports = (list) => list.filter((r) => !r.simulated);

test('#137 a real run of a filed finding\'s issue ending with its PR merged updates main and starts one real report', async (t) => {
  const w = setup(t, { real: true });
  const merged = w.repo.advance();
  w.endRun({ issue: FILED[0] });
  assert.equal(await until(() => w.reports().length > 0), true, 'a report is saved after the merged run');
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 1, 'one Oracle turn');
  assert.equal(w.reports().length, 1, 'one report');
  const [saved] = w.reports();
  assert.equal(saved.simulated, false, 'a real report');
  assert.equal(saved.head?.commit, merged, 'it analyzes the merged commit of origin/main');
  assert.equal(w.repo.sha('main'), merged, 'local main was fast-forwarded first');
});

test('#137 several merged runs ending close together give one report, after the last one', async (t) => {
  const w = setup(t, { real: true });
  let last = null;
  for (const issue of [FILED[0], FILED[1], FILED[0]]) {
    last = w.repo.advance();
    w.endRun({ issue });
    await pause(300);
  }
  assert.equal(await until(() => w.reports().length > 0), true, 'a report is saved');
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 1, 'one Oracle turn for the three runs');
  assert.equal(w.reports().length, 1, 'one report');
  assert.equal(w.reports()[0].head?.commit, last, 'the report comes after the last run: its merged commit');
});

test('#137 a failed run, a run whose PR did not merge and a simulated run start no real report', async (t) => {
  const w = setup(t, { real: true });
  w.repo.advance();
  w.endRun({ issue: FILED[0], status: 'failed', merged: false });
  w.endRun({ issue: FILED[0], status: 'success', merged: false });
  w.endRun({ issue: FILED[1], status: 'success', mock: true, merged: true });
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 0, 'no Oracle turn');
  assert.equal(realReports(w.reports()).length, 0, 'no real report');
  // the same project, a real merged run now: the report does start (the listener is there)
  const merged = w.repo.advance();
  w.endRun({ issue: FILED[1] });
  assert.equal(await until(() => w.oracle.turns > 0), true, 'a real merged run starts the report');
  assert.equal(await until(() => realReports(w.reports()).length > 0), true);
  assert.equal(realReports(w.reports())[0].head?.commit, merged);
});

test('#137 a merged run of an issue not filed from an Architecture finding starts no report', async (t) => {
  const w = setup(t, { real: true });
  w.repo.advance();
  w.endRun({ issue: OTHER_ISSUE });
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 0, 'no Oracle turn');
  assert.equal(w.reports().length, 0, 'no report');
  w.endRun({ issue: FILED[0] });
  assert.equal(await until(() => w.oracle.turns === 1), true, 'a filed finding\'s merged run does start it');
});

test('#137 the Oracle\'s daily budget refuses the report: no turn, no report; within budget it runs', async (t) => {
  const w = setup(t, { real: true });
  w.oracle.refusal = { reason: 'budget', text: 'The Oracle\'s daily budget is spent.' };
  w.repo.advance();
  w.endRun({ issue: FILED[0] });
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 0, 'no turn past the budget');
  assert.equal(w.reports().length, 0, 'no report past the budget');
  w.oracle.refusal = null;
  const merged = w.repo.advance();
  w.endRun({ issue: FILED[1] });
  assert.equal(await until(() => w.reports().length === 1), true, 'within budget the report runs');
  assert.equal(w.oracle.turns, 1);
  assert.equal(w.reports()[0].head?.commit, merged);
});

test('#137 a run merged on the platform with no merge in its events re-analyzes once the PR is read as merged', async (t) => {
  const w = setup(t, { real: true });
  const merged = w.repo.advance();
  // the PR monitor's path: merged on GitHub, no pr.merge event, the PR cache still says ready
  w.endRun({ issue: FILED[0], mergeEvent: false, cached: 'ready' });
  assert.equal(await until(() => w.reports().length > 0), true, 'the PR read when the quiet period ends is merged: a report');
  assert.equal(w.oracle.turns, 1);
  assert.equal(w.reports()[0].head?.commit, merged);
});

test('#137 a merged run that ends while an analysis is running gets its report after that analysis', async (t) => {
  const w = setup(t, { real: true });
  w.oracle.delayMs = 5000; // the analysis started by hand outlasts the quiet period
  const merged = w.repo.advance();
  w.endRun({ issue: FILED[0] });
  await pause(500);
  const byHand = w.channel('architecture:analyze')({ projectId: PROJECT, mock: false });
  const first = await byHand;
  assert.ok(first.report, 'the analysis started by hand saved its report');
  assert.equal(await until(() => w.oracle.turns === 2, 20000), true, 'the re-analysis waited for it and ran after');
  assert.equal(await until(() => w.reports().length === 2, 20000), true, 'two reports: the one by hand, then the re-analysis');
  assert.equal(w.reports()[0].head?.commit, merged);
});

test('#137 a re-analysis refused by the Oracle\'s budget is logged with its project', async (t) => {
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => { warnings.push(args.map(String).join(' ')); });
  const w = setup(t, { real: true });
  w.oracle.refusal = { reason: 'budget', text: 'The Oracle\'s daily budget is spent.' };
  w.repo.advance();
  w.endRun({ issue: FILED[0] });
  assert.equal(await until(() => warnings.some((s) => s.includes(PROJECT))), true, `a warning names the project: ${JSON.stringify(warnings)}`);
  assert.equal(warnings.some((s) => s.includes(PROJECT) && /budget/i.test(s)), true, 'and says the budget refused it');
  assert.equal(w.oracle.turns, 0);
  assert.equal(w.reports().length, 0);
});

test('#137 under CRAFTORIO_SIMULATION_ONLY the report after a merged run is the simulated one: no model, no cost', async (t) => {
  assert.equal(process.env.CRAFTORIO_SIMULATION_ONLY, '1', 'the suite runs simulation only');
  const w = setup(t);
  const merged = w.repo.advance();
  w.endRun({ issue: FILED[0] });
  assert.equal(await until(() => w.reports().length > 0), true, 'a report is saved');
  await pause(QUIET_MS);
  assert.equal(w.oracle.turns, 0, 'no model turn');
  assert.equal(w.reports().length, 1);
  assert.equal(w.reports()[0].simulated, true, 'the simulated report');
  assert.equal(Number(w.reports()[0].costUsd || 0), 0, 'no cost');
  assert.equal(w.reports()[0].head?.commit, merged, 'main was updated first');
});
