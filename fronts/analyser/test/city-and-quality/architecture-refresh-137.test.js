// #137 acceptance, written before the code: the Architecture tab's report (Refresh and "Run the report again", both
// architecture:analyze) first fetches and fast-forwards the project's default branch, then computes the facts again
// and analyzes that commit. Through makeService (simulation only: the simulated report, no model, no cost) on a real
// clone behind a bare remote (behind-remote-137.js).
//
// The contract assumed here (new in #137):
// - architecture:analyze { projectId, mock } fetches origin and fast-forwards the local default branch (main) before
//   reading the facts; the saved report's `head.commit` is the commit analyzed.
// - its answer gains `updated`: { ok, branch, from, to, commit, reason, text }
//     ok      true when main now matches origin/main (fast-forwarded or already there), false when it could not be;
//     from/to the local main before / after (full shas; equal when not moved);
//     commit  the commit analyzed (= report.head.commit);
//     reason  null when ok, else 'dirty' (uncommitted changes in the checkout), 'other-branch' (another branch is
//             checked out), 'diverged' (local main has commits origin/main has not);
//     text    one sentence for the owner saying why and naming the commit analyzed (its first 7 characters at least).
// - when main cannot be fast-forwarded nothing in the checkout is touched (no reset, no stash, no checkout): local
//   main stays where it was, the uncommitted change stays, and the report analyzes local main.
// - the result schema of architecture:analyze declares `updated`.
// - architecture:report's findings[].filed gains `issueState` (the synced backlog's state of the issue: 'open' |
//   'closed' | null when unknown) and `prState` (the PR of the issue's roadmap run: 'merged' when that run merged it
//   (roadmap-status.js mergedPullRequest, or its PR read as merged), else its state, null with no PR). The E2E
//   scenario (fronts/analyser/features/architecture.feature, @issue-137) has no run folder: there the merged PR is
//   the synced backlog issue's `closedBy.pullRequest.state: 'merged'`, so read that source too.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const arch = require('@craftorio/engine/domains/oracle/oracle-architecture');
const { makeService } = require('@craftorio/engine/test/service/helpers');
const { behindRemote } = require('../helpers/behind-remote-137');
// Windows runners set core.autocrlf=true globally: every git this test's process starts (the code under test's and
// the checks') reads the files the same way, or a clean checkout shows as modified
Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false' });


async function setup(t) {
  const { service, api } = makeService(t);
  const repo = behindRemote(t);
  const project = await api['projects:create']({ name: 'arch137', folder: repo.folder });
  return { service, api, repo, projectId: project.id };
}

const analyze = (api, projectId) => api['architecture:analyze']({ projectId, mock: true });

test('#137 analyze on a clone behind its remote fast-forwards main and analyzes the remote\'s commit', async (t) => {
  const { api, repo, projectId } = await setup(t);
  const merged = repo.advance();
  assert.equal(repo.sha('main'), repo.start, 'the clone is behind before the report');
  const out = await analyze(api, projectId);
  assert.ok(out.report, 'a report is saved');
  assert.equal(out.report.head?.commit, merged, 'the report analyzes origin/main\'s commit');
  assert.equal(repo.sha('main'), merged, 'local main moved to the remote\'s commit');
  assert.equal(repo.local('status', '--porcelain'), '', 'the checkout is clean after the fast-forward');
  assert.equal(fs.existsSync(path.join(repo.folder, 'src', 'merged1.js')), true, 'the merged file is in the checkout');
  assert.equal(out.updated?.ok, true);
  assert.equal(out.updated?.branch, 'main');
  assert.equal(out.updated?.from, repo.start);
  assert.equal(out.updated?.to, merged);
  assert.equal(out.updated?.commit, merged);
  assert.equal(out.updated?.reason ?? null, null);
  // the facts read afterwards are the new commit's too
  const facts = await api['architecture:facts']({ projectId });
  assert.equal(facts.model.head.commit, merged);
});

test('#137 analyze on a clone already up to date: ok, nothing moved, the same commit analyzed', async (t) => {
  const { api, repo, projectId } = await setup(t);
  const out = await analyze(api, projectId);
  assert.equal(out.report.head?.commit, repo.start);
  assert.equal(out.updated?.ok, true);
  assert.equal(out.updated?.from, repo.start);
  assert.equal(out.updated?.to, repo.start);
  assert.equal(out.updated?.commit, repo.start);
});

test('#137 uncommitted changes: main is not updated, the answer says so and names the commit analyzed', async (t) => {
  const { api, repo, projectId } = await setup(t);
  repo.advance();
  repo.write('src/util.js', 'module.exports = "work in progress";\n');
  const out = await analyze(api, projectId);
  assert.equal(repo.sha('main'), repo.start, 'local main did not move');
  assert.equal(fs.readFileSync(path.join(repo.folder, 'src', 'util.js'), 'utf8'), 'module.exports = "work in progress";\n', 'the uncommitted change is kept');
  assert.equal(out.report.head?.commit, repo.start, 'the report analyzes local main');
  assert.equal(out.updated?.ok, false);
  assert.equal(out.updated?.reason, 'dirty');
  assert.equal(out.updated?.commit, repo.start);
  assert.match(String(out.updated?.text || ''), /uncommitted/i);
  assert.equal(String(out.updated?.text || '').includes(repo.start.slice(0, 7)), true, `names the commit: ${out.updated?.text}`);
});

test('#137 another branch checked out: main is not updated, the answer says so and names the commit analyzed', async (t) => {
  const { api, repo, projectId } = await setup(t);
  repo.advance();
  repo.local('checkout', '-q', '-b', 'feature');
  repo.write('src/feature.js', 'module.exports = 5;\n');
  const feature = repo.commit('feature');
  const out = await analyze(api, projectId);
  assert.equal(repo.local('rev-parse', '--abbrev-ref', 'HEAD'), 'feature', 'the checkout stays on its branch');
  assert.equal(repo.sha('feature'), feature);
  assert.equal(repo.sha('main'), repo.start, 'local main did not move');
  assert.equal(out.report.head?.commit, repo.start, 'the report analyzes local main');
  assert.equal(out.updated?.ok, false);
  assert.equal(out.updated?.reason, 'other-branch');
  assert.equal(out.updated?.commit, repo.start);
  assert.match(String(out.updated?.text || ''), /feature/);
  assert.equal(String(out.updated?.text || '').includes(repo.start.slice(0, 7)), true, `names the commit: ${out.updated?.text}`);
});

// ---------- the card of a filed finding whose issue closed and PR merged (until the next report) ----------

test('#137 architecture:report says a filed finding\'s issue is closed and its PR merged (issueState, prState)', async (t) => {
  const { service, api, projectId } = await setup(t);
  const ws = service.workspace();
  const URL_OF = (n) => `https://github.com/o/r/issues/${n}`;
  const archRoot = path.join(ws.root, 'architecture');
  const finding = (file) => ({ kind: 'oversized-unit', title: `${file} is busy`, severity: 'high', files: [{ path: file, lines: '1' }], evidence: 'Busy.', refactor: `Split ${file}.` });
  const reportId = arch.saveReport(archRoot, projectId, {
    date: '2026-11-01T10:00:00.000Z', head: null, branch: 'main', costUsd: 0, simulated: true,
    report: { summary: 'A small app.', areas: [], findings: [finding('src/app.js'), finding('src/util.js')] },
  }).id;
  arch.recordFiled(archRoot, projectId, arch.findingKey(finding('src/app.js')), { issue: 432, issueUrl: URL_OF(432), reportId, files: [{ path: 'src/app.js' }], at: '2026-11-01T11:00:00.000Z' });
  arch.recordFiled(archRoot, projectId, arch.findingKey(finding('src/util.js')), { issue: 433, issueUrl: URL_OF(433), reportId, files: [{ path: 'src/util.js' }], at: '2026-11-01T11:00:00.000Z' });
  // the synced backlog: #432 closed by its merged PR, #433 open
  fs.mkdirSync(ws.backlog, { recursive: true });
  const issue = (n, state) => ({ number: n, title: `Issue ${n}`, state, url: URL_OF(n), body: '', labels: ['refactor'], assignees: [], tasks: { done: 0, total: 0 } });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: 'https://github.com/o/r', issues: [issue(432, 'closed'), issue(433, 'open')] }));
  // the roadmap: #432's refactor item done by a real run whose PR merged; #433 planned
  const runId = '20261101-120000-merged01';
  const runDir = path.join(ws.runs, runId);
  fs.mkdirSync(runDir, { recursive: true });
  const pr = 'https://github.com/o/r/pull/77';
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), [
    { type: 'workflow.started', ts: '2026-11-01T11:30:00.000Z', run_id: runId, workflow: 'refactor', project_id: projectId, inputs: { issue: '432' } },
    { type: 'step.finished', ts: '2026-11-01T11:50:00.000Z', run_id: runId, step_id: 'open_pr', status: 'success', output: { pr_url: pr, pr_number: 77 } },
    { type: 'pr.merge', ts: '2026-11-01T11:55:00.000Z', run_id: runId, merged: true, pr_url: pr },
    { type: 'workflow.finished', ts: '2026-11-01T12:00:00.000Z', run_id: runId, status: 'success' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({
    run_id: runId, workflow: 'refactor', status: 'success', mock: false, project_id: projectId, issues: [{ number: 432, url: URL_OF(432) }],
    started_at: '2026-11-01T11:30:00.000Z', finished_at: '2026-11-01T12:00:00.000Z', sessions: [],
  }));
  const item = (n, status, run) => ({
    id: `item-${n}`, workflow: 'refactor.yaml', workflowName: 'Refactor', inputs: {}, mock: false, number: n, url: URL_OF(n), title: `Issue ${n}`, body: '',
    issues: [{ number: n, url: URL_OF(n), title: `Issue ${n}` }], status, runId: run, runs: run ? [run] : [], error: null,
  });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.roadmap.json`), JSON.stringify({
    state: 'paused', simulated: false, error: null, pausedBy: null, scope: null, updatedAt: null,
    stages: [{ id: 's1', name: 'Refactor', note: '', items: [item(432, 'done', runId)] }, { id: 's2', name: 'Next', note: '', items: [item(433, 'planned', null)] }],
  }));
  const view = await api['architecture:report']({ projectId, reportId });
  const byFile = (file) => view.findings.find((f) => f.files[0].path === file);
  const done = byFile('src/app.js').filed;
  assert.equal(done?.issue, 432);
  assert.equal(done?.issueState, 'closed', 'the issue is closed');
  assert.equal(done?.prState, 'merged', 'its PR merged');
  const open = byFile('src/util.js').filed;
  assert.equal(open?.issue, 433);
  assert.equal(open?.issueState, 'open');
  assert.equal(open?.prState ?? null, null, 'no PR yet');
  assert.equal(open?.stage, 2, 'an open issue keeps its stage');
});

test('#137 architecture:report reads a filed finding\'s PR from the synced backlog: ready, failing and draft are open, unknown is no state', async (t) => {
  const { service, api, projectId } = await setup(t);
  const ws = service.workspace();
  const URL_OF = (n) => `https://github.com/o/r/issues/${n}`;
  const archRoot = path.join(ws.root, 'architecture');
  // issue → the states of its PRs in the synced backlog, and the prState the card gets
  const cases = [[440, ['ready'], 'open'], [441, ['failing'], 'open'], [442, ['draft'], 'open'], [443, ['unknown'], null], [444, ['failing', 'merged'], 'merged'], [445, ['closed'], 'closed']];
  const finding = (n) => ({ kind: 'oversized-unit', title: `src/f${n}.js is busy`, severity: 'high', files: [{ path: `src/f${n}.js`, lines: '1' }], evidence: 'Busy.', refactor: 'Split it.' });
  const reportId = arch.saveReport(archRoot, projectId, {
    date: '2026-11-01T10:00:00.000Z', head: null, branch: 'main', costUsd: 0, simulated: true,
    report: { summary: 'A small app.', areas: [], findings: cases.map(([n]) => finding(n)) },
  }).id;
  for (const [n] of cases) arch.recordFiled(archRoot, projectId, arch.findingKey(finding(n)), { issue: n, issueUrl: URL_OF(n), reportId, files: [{ path: `src/f${n}.js` }], at: '2026-11-01T11:00:00.000Z' });
  fs.mkdirSync(ws.backlog, { recursive: true });
  const issues = cases.map(([n, states]) => ({
    number: n, title: `Issue ${n}`, state: 'open', url: URL_OF(n), body: '', labels: ['refactor'], assignees: [], tasks: { done: 0, total: 0 },
    pullRequests: states.map((state, i) => ({ number: 100 + n * 10 + i, url: `https://github.com/o/r/pull/${100 + n * 10 + i}`, title: 'PR', draft: state === 'draft', state })),
  }));
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: 'https://github.com/o/r', issues }));
  const view = await api['architecture:report']({ projectId, reportId });
  for (const [n, , want] of cases) {
    const filed = view.findings.find((f) => f.files[0].path === `src/f${n}.js`).filed;
    assert.equal(filed?.issue, n);
    assert.equal(filed?.prState ?? null, want, `#${n}'s PR state`);
  }
});

test('#137 main diverged from its remote: not updated, the answer says so and names the commit analyzed', async (t) => {
  const { api, repo, projectId } = await setup(t);
  repo.advance();
  repo.write('src/local.js', 'module.exports = "local only";\n');
  const mine = repo.commit('a local commit never pushed');
  const out = await analyze(api, projectId);
  assert.equal(repo.sha('main'), mine, 'local main keeps its own commit');
  assert.equal(out.report.head?.commit, mine, 'the report analyzes local main');
  assert.equal(out.updated?.ok, false);
  assert.equal(out.updated?.reason, 'diverged');
  assert.equal(out.updated?.commit, mine);
  assert.match(String(out.updated?.text || ''), /diverged/i);
  assert.equal(String(out.updated?.text || '').includes(mine.slice(0, 7)), true, `names the commit: ${out.updated?.text}`);
});
