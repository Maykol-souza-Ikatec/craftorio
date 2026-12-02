// #229 test helper (not a test: no *.test.js suffix): a fake `gh` for a PR's checks on the PRs screen (pulls:detail's
// checks and a failed check's log, pulls:rerunCheck, pulls:fixRun). One PR: 21, Dependabot's (no run opened it), on
// github.com/acme/shop, head branch dependabot/npm_and_yarn/electron-33, whose checks are:
//   lint  failed   (41 s)    workflow run 7001, job 8001 (its failed log: LINT_LOG, 300 lines)
//   unit  passed   (190 s)   workflow run 7001, job 8002
//   e2e   running  (no end)  workflow run 7002, job 8003
//   docs  skipped            workflow run 7002, job 8004
// each with its link https://github.com/acme/shop/actions/runs/<run>/job/<job>.
// It stands in for both of the host's seams: `reader(cli, args)` (host.readPrJson: resolves the parsed JSON, or the
// text of a log, or rejects) and `runner(cli, args)` (host.runPrCommand: resolves { exit_code, output }). Every call is
// recorded in `calls` ({ via, args, sent, write }); `writes()` lists the ones that change something (`gh run rerun`,
// `gh api … -X POST|PUT|PATCH|DELETE`, a GraphQL mutation, `gh pr comment|review|merge|close|edit`).
// The checks are answered in every shape gh gives them:
//   - `gh pr view <n|url> --json …statusCheckRollup…`  (CheckRun nodes: name, status, conclusion, startedAt,
//     completedAt, detailsUrl, workflowName),
//   - `gh pr checks <n|url> --json …`                  ([{ name, state, bucket, link, startedAt, completedAt, workflow }]),
//   - `gh api repos/acme/shop/commits/<sha>/check-runs` ({ total_count, check_runs: [{ id, name, status, conclusion,
//     started_at, completed_at, html_url, details_url }] }),
//   - `gh api repos/acme/shop/actions/runs/<run>/jobs`  ({ total_count, jobs: [{ id, run_id, name, status, conclusion,
//     started_at, completed_at, html_url }] }).
// A job's failed log: `gh run view <run> --log-failed` (with or without `--job <job>`), `gh run view --job <job>
// --log-failed` (lines "<job>\t<step>\t<time> <text>"), or `gh api repos/acme/shop/actions/jobs/<job>/logs` (lines
// "<time> <text>"). A rerun (`gh run rerun <run> --failed`, or POST …/actions/runs/<run>/rerun-failed-jobs) turns
// that workflow run's failed checks into running ones (status IN_PROGRESS, no conclusion, no end): a read after it
// sees them pending.
// fakeGh({ logFails: '<gh error text>' }): every log read fails with that text (the reader rejects, the runner exits 1).
// fakeGh({ rerunFails: '<gh error text>' }): every rerun fails with that text; the reads still answer.
// The runner answers like the real one (engine/machine-actions.js prCommand): its output trimmed and cut to its last
// 4000 characters, so a long log's first line in it may be cut in the middle.
// fakeGh({ longLines: true }): lint's 296 output lines are about 450 characters long, so the runner's 4000 characters
// hold fewer lines than an excerpt keeps and the first of them is cut inside its text (after its prefixes).
// fakeGh({ pull: { … } }): fields of the PR itself replaced (state: MERGED | CLOSED, isCrossRepository: true, …).
// fakeGh({ extraChecks: [{ name, run, job, status, conclusion, startedAt, completedAt, workflow, lines? }] }): more
// checks after the four (a check with its own `lines` has that failed log instead of lint's).
const fs = require('fs');

const REPO = 'https://github.com/acme/shop';
const PR = 21;
const PR_URL = `${REPO}/pull/${PR}`;
const HEAD = 'dependabot/npm_and_yarn/electron-33';
const HEAD_SHA = 'eee5555';
const at = (hms) => `2026-11-20T${hms}Z`;
const jobUrl = (run, job) => `${REPO}/actions/runs/${run}/job/${job}`;

// lint's failed log: 300 lines, the error at its end (the first line is the one a log excerpt drops)
const LINT_LINES = [
  ...Array.from({ length: 296 }, (_, i) => `lint output line ${String(i + 1).padStart(3, '0')}`),
  '/home/runner/work/shop/shop/src/count.js',
  "  3:7  error  'unused' is assigned a value but never used  no-unused-vars",
  '✖ 1 problem (1 error, 0 warnings)',
  '##[error]Process completed with exit code 1.',
];
const LINT_LOG = LINT_LINES.join('\n');
// the same log with long output lines (fakeGh({ longLines: true }))
const LONG_LINT_LINES = LINT_LINES.map((l, i) => (i < 296 ? `${l} ${'x'.repeat(400)} end ${String(i + 1).padStart(3, '0')}` : l));
// the runner's cut (machine-actions.js prCommand)
const RUNNER_TAIL = 4000;

// the checks as they start; each fakeGh() works on its own copy
const CHECKS = [
  { name: 'lint', run: 7001, job: 8001, status: 'COMPLETED', conclusion: 'FAILURE', startedAt: at('09:00:00'), completedAt: at('09:00:41'), workflow: 'CI' },
  { name: 'unit', run: 7001, job: 8002, status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: at('09:00:00'), completedAt: at('09:03:10'), workflow: 'CI' },
  { name: 'e2e', run: 7002, job: 8003, status: 'IN_PROGRESS', conclusion: '', startedAt: at('09:01:00'), completedAt: null, workflow: 'E2E' },
  { name: 'docs', run: 7002, job: 8004, status: 'COMPLETED', conclusion: 'SKIPPED', startedAt: at('09:01:00'), completedAt: at('09:01:00'), workflow: 'E2E' },
];

const PULL = {
  number: PR, title: 'Bump electron from 32.1.0 to 33.0.0', url: PR_URL, state: 'OPEN', isDraft: false,
  author: { login: 'app/dependabot', is_bot: true }, body: 'Bumps electron from 32.1.0 to 33.0.0.', labels: [{ name: 'dependencies' }],
  createdAt: at('08:55:00'), updatedAt: at('09:01:00'), headRefName: HEAD, baseRefName: 'main', headRefOid: HEAD_SHA,
  isCrossRepository: false, headRepositoryOwner: { login: 'acme' }, headRepository: { name: 'shop' },
  mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE', reviewDecision: '', changedFiles: 2, additions: 3, deletions: 3,
  commits: [], comments: [], reviewRequests: [], reviews: [], latestReviews: [],
};

const numberOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
const queryOf = (args) => String(args.find((a) => String(a).startsWith('query=')) || '');
const lower = (s) => String(s || '').toLowerCase();
const bucketOf = (c) => (c.status !== 'COMPLETED' ? 'pending' : c.conclusion === 'SUCCESS' ? 'pass' : c.conclusion === 'SKIPPED' ? 'skipping' : 'fail');
const stateOf = (c) => (c.status !== 'COMPLETED' ? c.status : c.conclusion);

function isWrite(args) {
  const a = args.map(String);
  if (a[0] === 'run' && a[1] === 'rerun') return true;
  if (a[0] === 'pr' && ['comment', 'review', 'merge', 'close', 'edit'].includes(a[1])) return true;
  if (a[0] !== 'api') return false;
  if (/^query=\s*mutation\b/.test(queryOf(a))) return true;
  if (a.includes('--input')) return true;
  const m = a.findIndex((x) => x === '-X' || x === '--method');
  if (m >= 0 && /^(POST|PUT|PATCH|DELETE)$/i.test(a[m + 1] || '')) return true;
  return a.some((x) => /^--method=(POST|PUT|PATCH|DELETE)$/i.test(x));
}

function sentOf(args) {
  const a = args.map(String);
  const i = a.indexOf('--input');
  let body = '';
  if (i >= 0 && a[i + 1] && a[i + 1] !== '-') { try { body = fs.readFileSync(a[i + 1], 'utf8'); } catch { body = ''; } }
  return [a.join(' '), body].filter(Boolean).join('\n');
}

// the workflow run a rerun names (gh run rerun <run> … / …/actions/runs/<run>/rerun…), else null
function rerunOf(args) {
  const a = args.map(String);
  if (a[0] === 'run' && a[1] === 'rerun') return Number(a.slice(2).find((x) => /^\d+$/.test(x))) || null;
  const p = a.join(' ');
  const m = /actions\/runs\/(\d+)\/rerun/.exec(p);
  return m ? Number(m[1]) : null;
}

// the job whose log a call reads (null: not a log read)
function logJobOf(args, checks) {
  const a = args.map(String);
  if (a[0] === 'run' && a[1] === 'view' && (a.includes('--log-failed') || a.includes('--log'))) {
    const j = a.indexOf('--job');
    if (j >= 0) return checks.find((c) => c.job === Number(a[j + 1])) || { missing: true };
    const run = Number(a.slice(2).find((x) => /^\d+$/.test(x)));
    return checks.find((c) => c.run === run && bucketOf(c) === 'fail') || { missing: true };
  }
  if (a[0] === 'api') {
    const m = /actions\/jobs\/(\d+)\/logs/.exec(a.join(' '));
    if (m) return checks.find((c) => c.job === Number(m[1])) || { missing: true };
  }
  return null;
}

function logText(c, args, longLines) {
  if (c.missing || bucketOf(c) !== 'fail') return '';
  const viaRun = String(args[0]) === 'run';
  return (c.lines || (longLines ? LONG_LINT_LINES : LINT_LINES)).map((l, i) => {
    const time = `2026-11-20T09:00:${String(Math.floor(i / 10)).padStart(2, '0')}.${String(i).padStart(7, '0')}Z`;
    return viaRun ? `${c.name}\tRun npm run lint\t${time} ${l}` : `${time} ${l}`;
  }).join('\n');
}

function read(args, checks, PULL) {
  const a = args.map(String);
  const rollup = () => checks.map((c) => ({
    __typename: 'CheckRun', name: c.name, status: c.status, conclusion: c.conclusion, startedAt: c.startedAt,
    completedAt: c.completedAt || '0001-01-01T00:00:00Z', detailsUrl: jobUrl(c.run, c.job), workflowName: c.workflow,
  }));
  if (a[0] === 'pr' && a[1] === 'view') {
    if (numberOf(a[2]) !== PR) throw new Error(`GraphQL: Could not resolve to a PullRequest with the number of ${numberOf(a[2])}. (repository.pullRequest)`);
    const pr = { ...PULL, statusCheckRollup: rollup() };
    const i = a.indexOf('--json');
    if (i < 0) return pr;
    return Object.fromEntries(String(a[i + 1]).split(',').filter((k) => k in pr).map((k) => [k, pr[k]]));
  }
  if (a[0] === 'pr' && a[1] === 'checks') {
    return checks.map((c) => ({
      name: c.name, state: stateOf(c), bucket: bucketOf(c), link: jobUrl(c.run, c.job), startedAt: c.startedAt,
      completedAt: c.completedAt || '0001-01-01T00:00:00Z', workflow: c.workflow, description: '', event: 'pull_request',
    }));
  }
  if (a[0] === 'pr' && a[1] === 'list') return [{ ...PULL, statusCheckRollup: rollup() }];
  const p = a.join(' ');
  if (a[0] === 'api' && /commits\/[^/\s]+\/check-runs/.test(p)) {
    const runs = checks.map((c) => ({
      id: c.job, name: c.name, status: lower(c.status), conclusion: c.conclusion ? lower(c.conclusion) : null, started_at: c.startedAt,
      completed_at: c.completedAt, html_url: jobUrl(c.run, c.job), details_url: jobUrl(c.run, c.job),
    }));
    return { total_count: runs.length, check_runs: runs };
  }
  const jobs = /actions\/runs\/(\d+)\/jobs/.exec(p);
  if (a[0] === 'api' && jobs) {
    const list = checks.filter((c) => c.run === Number(jobs[1])).map((c) => ({
      id: c.job, run_id: c.run, name: c.name, status: lower(c.status), conclusion: c.conclusion ? lower(c.conclusion) : null,
      started_at: c.startedAt, completed_at: c.completedAt, html_url: jobUrl(c.run, c.job),
    }));
    return { total_count: list.length, jobs: list };
  }
  if (a[0] === 'api' && a[1] === 'graphql' && /reviewThreads/.test(queryOf(a))) {
    return { data: { repository: { pullRequest: { reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null }, totalCount: 0 } } } } };
  }
  return {};
}

// → { reader, runner, calls, writes(), checks }
// fakeGh({ rerunFails, rerunFailsFor: <run> }): only the rerun of that workflow run fails (a partial rerun).
function fakeGh({ logFails = null, rerunFails = null, rerunFailsFor = null, longLines = false, pull = {}, extraChecks = [] } = {}) {
  const checks = [...CHECKS, ...extraChecks].map((c) => ({ ...c }));
  const thePull = { ...PULL, ...pull };
  const calls = [];
  const record = (via, cli, args) => {
    const call = { via, cli, args: (args || []).map(String), sent: sentOf(args || []), write: isWrite(args || []) };
    calls.push(call);
    return call;
  };
  // a rerun's effect on the checks → null, or the error text
  const rerun = (args) => {
    const run = rerunOf(args);
    if (rerunFails && (rerunFailsFor == null || Number(rerunFailsFor) === run)) return rerunFails;
    if (!checks.some((c) => c.run === run)) return `HTTP 404: Not Found (${REPO}/actions/runs/${run})`;
    for (const c of checks) if (c.run === run && bucketOf(c) === 'fail') Object.assign(c, { status: 'IN_PROGRESS', conclusion: '', completedAt: null });
    return null;
  };
  const reader = async (cli, args = []) => {
    const call = record('reader', cli, args);
    const job = logJobOf(call.args, checks);
    if (job) {
      if (logFails) throw new Error(`${cli}: ${logFails}`);
      return logText(job, call.args, longLines);
    }
    if (call.write) {
      const failed = rerunOf(call.args) ? rerun(call.args) : null;
      if (failed) throw new Error(`${cli}: ${failed}`);
      return {};
    }
    return read(call.args, checks, thePull);
  };
  // the real runner's answer: { exit_code, output } with output trimmed and cut to its last 4000 characters
  const answer = (exit_code, output) => ({ exit_code, output: String(output).trim().slice(-RUNNER_TAIL) });
  const runner = async (cli, args = []) => {
    const call = record('runner', cli, args);
    const job = logJobOf(call.args, checks);
    if (job) return logFails ? answer(1, logFails) : answer(0, logText(job, call.args, longLines));
    if (call.write) {
      const failed = rerunOf(call.args) ? rerun(call.args) : null;
      return failed ? answer(1, failed) : answer(0, '');
    }
    try { return answer(0, JSON.stringify(read(call.args, checks, thePull))); } catch (e) { return answer(1, e.message); }
  };
  return { reader, runner, calls, writes: () => calls.filter((c) => c.write), checks };
}

module.exports = { fakeGh, HEAD, HEAD_SHA, jobUrl, LINT_LOG, LONG_LINT_LINES, PR, PR_URL, REPO };
