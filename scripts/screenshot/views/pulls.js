// Screenshot seed of the PRs / MRs screen (--view pulls, #812): the demo project's open pull requests, read through
// the engine's own run-pr.js listPulls and its grouping (only gh's answers are demo data, no gh call): Need you
// (#41 ready, #39 changes requested, #37 a conflict), Waiting (a two-PR stack #44 / #45, CI running, Merge on #44
// only; #42 waiting for someone's review) and Others (#2 from Dependabot, #192 with no run and a long title). The
// PRs a run opened get their run (a finished run whose pr step output names the PR: the "Open the run" link).
// #225: gh's list answers by its --state (merged #36 / #33, closed #31) for the Preview tab's states and counts.
// #226: a PR's detail (pulls:detail, domains/run/pull-detail.js readPullDetail) reads gh pr view's demo answer: #41's
// run has a plan gate, a fix round and a timeline of comments, a review, commits and checks; #2 (Dependabot's) has no
// run; #192 cannot be read (no access: the detail's error state).
// --mode empty: no open pull request (the empty state). --mode error: the project cannot be read (gh's error).
// A phone: --size 390x844.

const { DEMO_REPO, writeEvents } = require('../helpers');

const pr = (number) => `${DEMO_REPO}/pull/${number}`;
const ok = (name) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion: 'SUCCESS' });
const running = (name) => ({ __typename: 'CheckRun', name, status: 'IN_PROGRESS', conclusion: '' });
const review = (login, state) => ({ author: { login }, state });

// #225: the Preview's dates (Merged and Closed tabs: gh's state MERGED / CLOSED, who merged it and when)
const hoursAgo = (h) => new Date(Date.now() - h * 36e5).toISOString();

// gh pr list --json's entries: [number, title, author, head, base, fields]
const DEMO_PULLS = [
  [41, 'Survive a renamed workspace folder', 'developer', 'fix/workspace-rename', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED', latestReviews: [review('ana', 'APPROVED')], statusCheckRollup: [ok('unit'), ok('e2e')] }],
  [39, 'Export the run report as Markdown', 'developer', 'feat/run-report-md', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', reviewDecision: 'CHANGES_REQUESTED', latestReviews: [review('ana', 'CHANGES_REQUESTED')], statusCheckRollup: [ok('unit'), ok('e2e')] }],
  [37, 'Document the workflow YAML', 'developer', 'docs/workflow-yaml', 'main', { mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', reviewDecision: '', latestReviews: [], statusCheckRollup: [ok('unit')] }],
  [44, 'Roadmap stages: the data model', 'developer', 'stack/roadmap-model', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE', reviewDecision: '', latestReviews: [], statusCheckRollup: [ok('unit'), running('e2e')] }],
  [45, 'Roadmap stages: the screen', 'developer', 'stack/roadmap-screen', 'stack/roadmap-model', { mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE', reviewDecision: '', latestReviews: [], statusCheckRollup: [running('unit')] }],
  [42, 'Keep the computer awake while a run works', 'developer', 'feat/keep-awake', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', latestReviews: [], statusCheckRollup: [ok('unit'), ok('e2e')] }],
  [2, 'Bump electron from 38.1.0 to 38.2.1', 'app/dependabot', 'dependabot/npm_and_yarn/electron-38.2.1', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '', latestReviews: [], statusCheckRollup: [ok('unit'), ok('e2e')] }],
  [192, 'Try a second layout for the settings screen with the provider accounts grouped by machine and a search box', 'developer', 'spike/settings-layout', 'main', { mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', latestReviews: [], statusCheckRollup: [] }],
].map(([number, title, login, headRefName, baseRefName, rest], i) => ({
  number, title, url: pr(number), author: { login }, isDraft: false, headRefName, baseRefName, state: 'OPEN',
  // #225: the Preview's age and size of a PR
  createdAt: hoursAgo(30 + i * 9), updatedAt: hoursAgo(1 + i * 4), changedFiles: 2 + (i % 4), additions: 20 + i * 13, deletions: 3 + i * 2,
  ...rest,
}));
const WITH_RUN = [41, 39, 37, 44, 45, 42];
const DEMO_ENDED = [
  [36, 'Rate limit the login', 'developer', 'MERGED', { mergedAt: hoursAgo(3), closedAt: hoursAgo(3), mergedBy: { login: 'ana' } }],
  [33, 'Paginate the orders list', 'developer', 'MERGED', { mergedAt: hoursAgo(50), closedAt: hoursAgo(50), mergedBy: { login: 'ana' } }],
  [31, 'Spike: isolate runs in containers', 'developer', 'CLOSED', { closedAt: hoursAgo(30), mergedAt: null, mergedBy: null }],
].map(([number, title, login, state, rest]) => ({ number, title, url: pr(number), author: { login }, isDraft: false, headRefName: `old/${number}`, baseRefName: 'main', state, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN', reviewDecision: '', latestReviews: [], statusCheckRollup: [ok('unit')], ...rest }));

// gh pr list --state: none / open the open ones, closed the merged ones too (as gh), all every one
function byState(args) {
  const at = args.indexOf('--state');
  const state = at < 0 ? 'open' : args[at + 1];
  if (state === 'open') return DEMO_PULLS;
  if (state === 'merged') return DEMO_ENDED.filter((p) => p.state === 'MERGED');
  if (state === 'closed') return DEMO_ENDED;
  return [...DEMO_PULLS, ...DEMO_ENDED];
}

// a finished run whose pr step opened `number` (run-pr.js prOfEvents: the step's output pr_url)
function demoRun(ws, projectId, number, i) {
  const runId = `20260120-${String(100000 + i * 1500).padStart(6, '0')}-pull${String(number).padStart(4, '0')}`;
  const start = Date.parse('2026-01-20T10:00:00.000Z') + i * 15 * 6e4;
  const at = (m) => new Date(start + m * 6e4).toISOString();
  writeEvents(`${ws.runs}/${runId}`, runId, [
    { ts: at(0), type: 'workflow.started', workflow: 'software-development', file: 'software-development.yaml', project_id: projectId, mock: false, issues: [{ number: 100 + number, title: DEMO_PULLS.find((p) => p.number === number).title }], inputs: { task: DEMO_PULLS.find((p) => p.number === number).title } },
    // #226: the detail's run panel (a plan gate) and its fix round
    { ts: at(0.5), type: 'approval.requested', approval_id: 'plan', step_id: 'plan', message: 'Approve the plan?' },
    { ts: at(0.8), type: 'approval.resolved', approval_id: 'plan', step_id: 'plan', approved: true, by: 'ana' },
    { ts: at(1), type: 'step.started', step_id: 'pr', step_type: 'agent', agent: 'developer' },
    { ts: at(9), type: 'step.finished', step_id: 'pr', duration_ms: 8 * 6e4, output: { pr_url: pr(number), pr_number: number } },
    ...(number === 41 ? [
      { ts: at(30), type: 'pr.fix', step_id: 'pr_monitor', url: pr(number), round: 1, status: 'requested', ids: ['R1'], note: '', requests: [], by: 'ana' },
      { ts: at(38), type: 'pr.fix', step_id: 'pr_monitor', url: pr(number), round: 1, status: 'fixed', ids: ['R1'], note: '', requests: [], commit: 'c41b2e0', tokens: 18400 },
    ] : []),
    { ts: at(40), type: 'workflow.finished', status: 'success', summary: { cost_usd: 1.2, duration_ms: 40 * 6e4 } },
  ]);
  return start;
}

// #226: gh pr view <number> --json's demo answer (pull-detail.js DETAIL_FIELDS); `runStart` the run's start (ms)
function demoView(number, runStart) {
  if (number === 192) throw new Error('GraphQL: Resource not accessible by integration (repository.pullRequest)');
  const p = DEMO_PULLS.find((x) => x.number === number) || DEMO_ENDED.find((x) => x.number === number);
  if (!p) throw new Error(`GraphQL: Could not resolve to a PullRequest with the number of ${number}. (repository.pullRequest)`);
  const base = runStart || Date.parse(p.createdAt);
  const at = (m) => new Date(base + m * 6e4).toISOString();
  const bot = p.author.login.startsWith('app/');
  return {
    body: bot ? 'Bumps electron from 38.1.0 to 38.2.1.\n\nRelease notes: fixes a crash when a window closes during a drag.' : `${p.title}.\n\nCloses #${100 + number}. The developer agent opened this pull request from the run; the tests were added first.`,
    labels: bot ? [{ name: 'dependencies' }] : [{ name: 'bug' }, { name: 'needs-qa' }],
    author: p.author, createdAt: at(9), changedFiles: p.changedFiles,
    latestReviews: (p.latestReviews || []).map((r) => ({ ...r })),
    reviews: bot ? [] : [{ author: { login: 'ana' }, state: 'CHANGES_REQUESTED', submittedAt: at(25) }, ...(p.reviewDecision === 'APPROVED' ? [{ author: { login: 'ana' }, state: 'APPROVED', submittedAt: at(45) }] : [])],
    comments: bot ? [] : [{ author: { login: 'ana' }, createdAt: at(20), body: 'Does it still find the runs after the folder moves back?' }],
    commits: [
      { oid: 'a41f0c9d00', messageHeadline: p.title, committedDate: at(8), authors: [{ login: bot ? 'dependabot' : 'developer' }] },
      ...(bot ? [] : [{ oid: 'c41b2e0f11', messageHeadline: 'Answer the review: keep the old path as a fallback', committedDate: at(37), authors: [{ login: 'developer' }] }]),
    ],
    statusCheckRollup: (p.statusCheckRollup || []).map((c) => ({ ...c, completedAt: at(bot ? 12 : 42) })),
  };
}

// gh's answers: the list, and the repository's permissions (the account may merge, not bypass)
function demoReader(mode, starts = new Map()) {
  return async (_cli, args = []) => {
    if (args[0] === 'pr' && args[1] === 'view') return demoView(Number(args[2]), starts.get(Number(args[2])));
    if (args[0] === 'pr' && args[1] === 'list') {
      if (mode === 'error') throw new Error('HTTP 401: Bad credentials (https://api.github.com/graphql). Try authenticating with: gh auth login');
      return mode === 'empty' ? [] : byState(args);
    }
    if (args[0] === 'api' && args.some((a) => /^repos\/[^/]+\/[^/]+$/.test(a))) return { permissions: { push: true, admin: false } };
    // #225: the listed PRs' commits, counted (github.js pullCommitsCommand: an alias pN per number)
    const query = args.find((a) => String(a).startsWith('query=')) || '';
    if (args[1] === 'graphql' && query.includes('commits{totalCount}')) return [...query.matchAll(/pullRequest\(number:(\d+)\)/g)].map((m) => ({ number: Number(m[1]), commits: 1 + (Number(m[1]) % 5) }));
    return {};
  };
}

function seed({ ws, project, src, args }) {
  let runPr;
  try { runPr = src('domains/run/run-pr'); } catch (e) { if (e.code === 'MODULE_NOT_FOUND') return; throw e; }
  if (typeof runPr.listPulls !== 'function') return; // an app before #812
  const starts = new Map();
  if (!args.mode) WITH_RUN.forEach((n, i) => starts.set(n, demoRun(ws, project.id, n, i)));
  // the service's area calls runPr.listPulls at each read: the demo reader stands in for gh (one wrapper at a time)
  const real = runPr.listPulls.real || runPr.listPulls;
  const demo = (list, opts = {}) => real(list, { ...opts, reader: demoReader(args.mode), hasCli: () => true });
  demo.real = real;
  runPr.listPulls = demo;
  // #226: the same for a PR's detail (an app before #226 has no pull-detail.js)
  let pullDetail;
  try { pullDetail = src('domains/run/pull-detail'); } catch (e) { if (e.code === 'MODULE_NOT_FOUND') return; throw e; }
  const realDetail = pullDetail.readPullDetail.real || pullDetail.readPullDetail;
  const demoDetail = (where, opts = {}) => realDetail(where, { ...opts, reader: demoReader(args.mode, starts) });
  demoDetail.real = realDetail;
  pullDetail.readPullDetail = demoDetail;
}

module.exports = {
  modes: ['empty', 'error'],
  seed,
};
