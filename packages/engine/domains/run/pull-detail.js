// @ts-check
// #226: the detail of one pull/merge request for the PRs screen (channel pulls:detail, service/areas/pulls.js), any PR:
// a run's, a person's or a bot's. Read with gh / glab (no LLM) → the PRs screen's
// contract (pulls:detail's schema, service/channels/pulls.js): { body, labels: [name], reviewers: [{ login, state }],
// run: { id, workflow, issue, gates: [{ name, status, by, at }] } | null, fixRounds: { used, max, tokens },
// timeline: [{ kind, at, actor, ... }] }.
// - The run is the one that opened the PR (run-pr.js runOfPull, listPulls' rule); its gates are its approvals
//   (approval.requested → approval.resolved), its fix rounds its pr.fix events (pr-card foldFix, roundsTaken).
// - A gate's status: a yes/no gate records `approved`, a choice gate (the Feature workflow's) its `choice`; a refusal
//   (approved false, or a choice in REFUSED_CHOICES: the bundled workflows' stop, reject, changes…) is failed, any
//   other answer (approve, continue, retry…) approved. Assumption: a custom workflow's own choice ids count as approved.
// - The timeline merges the PR's events (opened, comments, reviews, commits, the checks) with the run's (started,
//   gates, fix rounds) by time; every event names its actor.
// - A PR the platform cannot read (deleted, no access, an invalid URL) answers { error } in words, never rejects.
// GitLab: `glab mr view` answers its whole JSON (description, labels, author, opening); #230: its commits, people's
// notes, approvals (the reviews: no time), reviewers and discussions are read too (pull-gitlab.js readMrExtras) and
// shaped as GitHub's, so the timeline, the threads, the reviews and the reviewers follow the same rules. The checks
// stay out of the MR's timeline (GitHub's statusCheckRollup has no GitLab twin here).
// #227: the detail also answers files, diffs, commits, sinceReview and the viewed marks (pull-files.js reads them from
// the platform); readPullDetailFiles answers pulls:files (one commit's changes, or one large file's whole diff).
// #228: threads (every review thread, the resolved ones too, with all its comments: its own reviewThreads query, the
// monitor's run-pr.js THREADS_QUERY stays as it is) and reviews ({ id, author, state, body, at }). A comment is the
// agents' answer ({ round }) on a run's PR only: the run's reply text (run-pr.js isAgentReply) on a thread its fix
// round asked for, posted after that ask; otherwise agent: null. Threads unread (no scope) → []; on GitLab a thread is
// a resolvable discussion (#230). The Review
// shows #227's files and diffs.
// #229: checks ({ name, bucket: pass | fail | pending | skipping, durationSec, url }) from statusCheckRollup (github.js
// checkBucket, a skipped check told apart); a failed check also carries log: the last LOG_LINES lines of its failed
// job's log (`gh run view <run> --job <job> --log-failed`, through the runner: the reader parses JSON), the job read
// from the check's link (…/actions/runs/<run>/job/<job>); null when it cannot be read (the detail still answers).
// readPullChecks reads only the checks, the PR's branch (headRefName: pulls:fixRun starts its run there), its state and
// whether the branch is a fork's, for pulls:rerunCheck and pulls:fixRun; without a runner no log is read (log: null),
// readCheckLog reads one check's. #230 GitLab: the checks are the MR's head pipeline's jobs (gitlab.js jobBucket, the
// duration GitLab's), a failed job's log the end of its trace (traceExcerpt: no ANSI escapes nor section markers),
// readPullChecks answers the MR's source branch, state and fork flag the same way.

const path = require('path');
const { parseTarget } = require('../../engine/probes');
const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { findPlatform, resolvePlatform } = require('@craftorio/shared/platforms');
const { FIX_ROUNDS, foldFix, roundsTaken } = require('@craftorio/shared/pr-card');
const {
  commitEntry,
  COMMIT_CI,
  DIFF_KINDS,
  FILE_STATUSES,
  readPullChanges,
  readPullFiles,
} = require('./pull-files');
const { readMrExtras } = require('./pull-gitlab');
const {
  isAgentReply,
  readJson,
  runOfPull,
  urlKey,
} = require('./run-pr');
const { runEvents } = require('./runs');

// gh pr view's --json fields of the detail (glab mr view returns its whole JSON)
const DETAIL_FIELDS = 'body,labels,author,createdAt,changedFiles,latestReviews,reviews,commits,comments,statusCheckRollup,headRefOid';
// #229: what pulls:rerunCheck and pulls:fixRun read (readPullChecks): the checks, the PR's branch, its state and
// whether that branch is a fork's
const CHECK_FIELDS = 'statusCheckRollup,headRefName,state,isCrossRepository';
// #229: a check's bucket (github.js checkBucket's three, and skipping for a skipped check)
const CHECK_BUCKETS = [
  'fail',
  'pass',
  'pending',
  'skipping',
];
// #229: how many lines of a failed check's log the detail keeps (its end: where the error is)
const LOG_LINES = 40;
const TIMELINE_KINDS = ['checks', 'comment', 'commit', 'fix_round', 'gate', 'opened', 'review', 'run_started'];
const GATE_STATUSES = ['approved', 'failed', 'passed', 'waiting'];
const APP = 'craftorio';
const CI_ACTOR = 'GitHub Actions';
const UNKNOWN_ACTOR = 'platform';
const list = (v) => (Array.isArray(v) ? v : []);

// a platform login → the actor's name: GitHub names an app "app/<name>" (app/dependabot → dependabot)
function actorOf(login, fallback = UNKNOWN_ACTOR) {
  const s = String(login || '').trim().replace(/^app\//, '');
  return s || fallback;
}

// gh's output refuses the account access (a read here, a write in service/areas/pulls.js: one rule for both)
const isAccessDenied = (msg) => /not accessible|permission|forbidden|403|access/i.test(String(msg || ''));

// a read's failure → why, in words; `noun`: the platform's (#230: merge request on GitLab)
function readError(e, noun = 'pull request') {
  const msg = String(e?.message || e || '').trim();
  if (/could not resolve to a pullrequest|not found|404/i.test(msg)) return `The ${noun} was not found: it may have been deleted (${msg}).`;
  if (isAccessDenied(msg)) return `No access to this ${noun}: ${msg}`;
  return `The ${noun} cannot be read: ${msg}`;
}

// the request's noun of the target's platform (pull request when it is unknown)
const nounOf = (t) => findPlatform(t?.platform)?.request?.noun || 'pull request';

// a choice gate's answers that refuse (the bundled workflows' ids)
const REFUSED_CHOICES = [
  'abort',
  'cancel',
  'changes',
  'discard',
  'reject',
  'revise',
  'stop',
];
// an approval.resolved → approved | failed
const resolvedStatus = (e) => (e.approved === false || REFUSED_CHOICES.includes(String(e.choice ?? '').toLowerCase()) ? 'failed' : 'approved');

// a run's approvals → gates [{ name, status, by, at }] (run-analysis.js pairs them the same way); a withdrawn
// question is no gate, an open one is waiting
function gatesOf(events) {
  const asked = new Map();
  const gates = [];
  for (const e of events) {
    if (e.type === 'approval.requested') asked.set(e.approval_id, e);
    else if (e.type === 'approval.resolved' && asked.has(e.approval_id)) {
      const r = asked.get(e.approval_id);
      asked.delete(e.approval_id);
      if (e.withdrawn) continue;
      gates.push({ name: String(r.step_id || e.step_id || ''), status: resolvedStatus(e), by: e.by ? String(e.by) : null, at: e.ts || null });
    }
  }
  for (const r of asked.values()) gates.push({ name: String(r.step_id || ''), status: 'waiting', by: null, at: r.ts || null });
  return gates;
}

// a run's pr.fix events of this PR (an event without a url is the run's own PR)
function fixEventsOf(events, url) {
  const key = urlKey(url);
  return events.filter((e) => e.type === 'pr.fix' && (!e.url || urlKey(e.url) === key));
}

// a run's pr.fix events of this PR → { rounds (foldFix's, each with the time of its last event), used, tokens }
function fixesOf(events, url) {
  const rounds = [];
  const lastAt = new Map();
  for (const e of fixEventsOf(events, url)) {
    foldFix(rounds, e);
    lastAt.set(Number(e.round) || rounds.length, e.ts);
  }
  const used = roundsTaken(rounds);
  const tokens = rounds.reduce((n, f) => n + (Number(f.tokens) || 0), 0);
  return { rounds: rounds.map((f) => ({ ...f, at: lastAt.get(f.round) || null })), used, tokens };
}

// the PR's own events (GitHub's JSON) → timeline entries
function pullEvents(raw) {
  const out = [];
  const author = actorOf(raw.author?.login ?? raw.author?.username);
  const opened = raw.createdAt ?? raw.created_at;
  if (opened) {
    const commits = Array.isArray(raw.commits) ? raw.commits.length : null;
    out.push({ kind: 'opened', at: opened, actor: author, ...(commits != null ? { commits } : {}), ...(Number.isFinite(raw.changedFiles) ? { files: raw.changedFiles } : {}) });
  }
  for (const c of list(raw.comments)) if (c?.createdAt) out.push({ kind: 'comment', at: c.createdAt, actor: actorOf(c.author?.login), body: String(c.body || '') });
  for (const r of list(raw.reviews)) if (r?.submittedAt) out.push({ kind: 'review', at: r.submittedAt, actor: actorOf(r.author?.login), state: String(r.state || '') });
  for (const c of list(raw.commits)) {
    const e = commitEntry(c, actorOf);
    if (e.at) out.push({ kind: 'commit', at: e.at, actor: e.author, sha: e.sha, message: e.message });
  }
  const checks = list(raw.statusCheckRollup);
  const times = checks.map((c) => c?.completedAt || c?.startedAt).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b));
  if (checks.length && times.length) {
    const ci = github.pullCi(raw);
    const passed = checks.filter((c) => github.checkBucket(c) === 'pass').length;
    out.push({ kind: 'checks', at: times[times.length - 1], actor: CI_ACTOR, status: ci.status, passed, total: checks.length });
  }
  return out;
}

// #229: one check of statusCheckRollup → its bucket (a skipped check run is skipping, not pass)
const bucketOf = (c) => (String(c?.conclusion || '').toUpperCase() === 'SKIPPED' ? 'skipping' : github.checkBucket(c));

// #229: a check's seconds from start to end; null while it runs (gh answers 0001-01-01 for no end)
function durationOf(c, bucket) {
  if (bucket === 'pending') return null;
  const start = Date.parse(c?.startedAt);
  const end = Date.parse(c?.completedAt);
  return Number.isNaN(start) || Number.isNaN(end) || end < start ? null : Math.round((end - start) / 1000);
}

// #229: a check's link → its workflow run and job ({ run, job }), or null (a commit status, another CI)
function checkRunOf(url) {
  const m = /\/actions\/runs\/(\d+)\/job\/(\d+)/.exec(String(url || ''));
  return m ? { run: m[1], job: m[2] } : null;
}

// #229: a `gh run view --log-failed` line whole: job, step and time before its text
const PREFIXED = /^[^\t]*\t[^\t]*\t\d{4}-\d\d-\d\dT/;

// #229: `gh run view --log-failed`'s text → its last LOG_LINES lines, without the job, step and time prefixes. The
// runner keeps only the output's end (machine-actions.js prCommand): a first line without its prefixes, under a
// prefixed one, was cut there and is left out
function logExcerpt(output) {
  const raw = String(output || '').replace(/\r/g, '').split('\n');
  if (raw.length > 1 && !PREFIXED.test(raw[0]) && PREFIXED.test(raw[1])) raw.shift();
  const lines = raw
    .map((l) => l.split('\t').slice(l.split('\t').length >= 3 ? 2 : 0).join('\t'))
    .map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.length ? lines.slice(-LOG_LINES).join('\n') : null;
}

// #230: a GitLab job's trace → its last LOG_LINES lines, readable: no ANSI escapes, no section markers (the runner's
// `section_start:<time>:<name>\r`), the text after a carriage return (what a terminal shows)
function traceExcerpt(output) {
  const lines = String(output || '')
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .split('\n')
    .map((l) => l.replace(/section_(?:start|end):\d+:[^\r\n]*\r/g, ''))
    .map((l) => l.split('\r').filter((part) => part.trim()).pop() || '');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  return lines.length ? lines.slice(-LOG_LINES).join('\n') : null;
}

// #230: a failed GitLab job's trace excerpt through the runner; null when unread
async function readJobLog(t, check, run) {
  const job = gitlab.jobIdOf(check.url);
  if (!job || !run) return null;
  const c = gitlab.jobTraceCommand(t, job);
  const r = await Promise.resolve().then(() => run(c.cli, c.args)).catch(() => null);
  return r && Number(r.exit_code) === 0 ? traceExcerpt(r.output) : null;
}

// #230: an MR's head pipeline's jobs → checks [{ name, bucket, durationSec, url, log? }] (the adapter's bucket; the
// duration GitLab's, rounded; null while the job waits or runs); [] with no pipeline or when the jobs cannot be read
async function glChecksOf(t, mr, reader, run) {
  const pipeline = mr?.head_pipeline || mr?.pipeline || null;
  if (!pipeline?.id) return [];
  const c = gitlab.pipelineJobsCommand(t, pipeline.id);
  const jobs = list(await Promise.resolve().then(() => reader(c.cli, c.args)).catch(() => []));
  const checks = jobs.filter((j) => j && typeof j === 'object').map((j) => {
    const bucket = gitlab.jobBucket(j.status);
    const secs = Number(j.duration);
    return { name: String(j.name || '?'), bucket, durationSec: bucket === 'pending' || j.duration == null || !Number.isFinite(secs) ? null : Math.round(secs), url: String(j.web_url || '') };
  });
  return Promise.all(checks.map(async (x) => (x.bucket === 'fail' ? { ...x, log: await readJobLog(t, x, run) } : x)));
}

// #229: a failed check's log excerpt through the runner (cli, args) → { exit_code, output }; null when unread
// (#230: a GitLab job's trace on an MR)
async function readCheckLog(t, check, run) {
  if (t?.platform && resolvePlatform(t.platform).id === gitlab.id) return readJobLog(t, check, run);
  const ids = checkRunOf(check.url);
  if (!ids || !run) return null;
  const args = ['run', 'view', ids.run, '--job', ids.job, '--log-failed', '--repo', `${t.host}/${t.repo}`];
  const r = await Promise.resolve().then(() => run(github.cli, args)).catch(() => null);
  return r && Number(r.exit_code) === 0 ? logExcerpt(r.output) : null;
}

// #229: the PR's checks [{ name, bucket, durationSec, url, log? }] (GitHub's JSON); `run` reads a failed one's log
async function checksOf(t, raw, run) {
  const checks = list(raw.statusCheckRollup).filter((c) => c && typeof c === 'object').map((c) => {
    const bucket = bucketOf(c);
    return { name: String(c.name || c.context || '?'), bucket, durationSec: durationOf(c, bucket), url: String(c.detailsUrl || c.targetUrl || '') };
  });
  return Promise.all(checks.map(async (c) => (c.bucket === 'fail' ? { ...c, log: await readCheckLog(t, c, run) } : c)));
}

// the run's events → timeline entries (started, gates, fix rounds)
function runEventsOf(events, run, gates, fixes) {
  const out = [];
  const started = events.find((e) => e.type === 'workflow.started');
  if (started?.ts) out.push({ kind: 'run_started', at: started.ts, actor: APP, issue: run.issue });
  for (const g of gates) if (g.at && g.status !== 'waiting') out.push({ kind: 'gate', at: g.at, actor: g.by || APP, name: g.name, status: g.status });
  for (const f of fixes.rounds) if (f.at) out.push({ kind: 'fix_round', at: f.at, actor: APP, round: f.round, ...(f.commit ? { commit: f.commit } : {}) });
  return out;
}

// #228: every review thread with all its comments (run-pr.js THREADS_QUERY's call, with each comment's createdAt)
const DETAIL_THREADS_QUERY = 'query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved path line comments(first:100){nodes{id author{login} body createdAt}}}}}}}';

// a GitHub PR's review threads, raw (GitHub's order); [] when unread
async function readThreads(t, reader) {
  const [owner, name] = t.repo.split('/');
  const args = ['api', 'graphql', ...github.apiHostArgs({ host: t.host }), '-f', `query=${DETAIL_THREADS_QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `n=${t.id}`];
  return list(await Promise.resolve().then(() => reader(github.cli, args)).then((r) => r?.data?.repository?.pullRequest?.reviewThreads?.nodes, () => null));
}

// the run's fix rounds of this PR → Map(thread id → [{ round, at }]) (each round's ask, oldest first)
function askedRounds(events, url) {
  const byThread = new Map();
  for (const e of fixEventsOf(events, url)) {
    if (e.status !== 'requested') continue;
    const ids = new Set([...list(e.ids), ...list(e.requests).map((q) => q?.thread)].filter(Boolean).map(String));
    for (const id of ids) {
      if (!byThread.has(id)) byThread.set(id, []);
      byThread.get(id).push({ round: Number(e.round) || 1, at: Date.parse(e.ts) });
    }
  }
  return byThread;
}

// raw threads → [{ id, path, line, resolved, comments: [{ id, author, body, at, agent }] }]; `asked` (askedRounds,
// null on a PR no run opened) marks the agents' answers
function threadsOf(raw, asked) {
  return raw.filter((n) => n?.id).map((n) => {
    const rounds = asked?.get(String(n.id)) || [];
    const agentOf = (c) => {
      if (!rounds.length || !isAgentReply(c.body)) return null;
      const when = Date.parse(c.createdAt);
      const r = rounds.filter((x) => !Number.isNaN(x.at) && x.at <= when).pop();
      return r ? { round: r.round } : null;
    };
    const comments = list(n.comments?.nodes).map((c) => ({ id: String(c?.id || ''), author: actorOf(c?.author?.login), body: String(c?.body || ''), at: c?.createdAt || null, agent: agentOf(c || {}) }));
    return { id: String(n.id), path: n.path ? String(n.path) : null, line: Number.isInteger(n.line) ? n.line : null, resolved: n.isResolved === true, comments };
  });
}

// GitHub's reviews → [{ id, author, state, body, at }]
const reviewsOf = (raw) => list(raw.reviews).filter((r) => r && typeof r === 'object').map((r) => ({
  id: String(r.id || ''), author: actorOf(r.author?.login), state: String(r.state || ''), body: String(r.body || ''), at: r.submittedAt || null,
}));

// both sides in one list by time (a stable sort: same-time events keep the run's first)
function mergeTimeline(...sides) {
  const ms = (e) => { const t = Date.parse(e.at); return Number.isNaN(t) ? Infinity : t; };
  return sides.flat().filter((e) => e && e.at).sort((a, b) => ms(a) - ms(b));
}

// The detail of the PR `url`; `runs` (runs.js listRuns, newest first) and `runsDir` name its run and read its events
// (`events(runDir)` replaces the read: runs.js runEvents by default); `reader(cmd, args)` replaces the CLI (tests).
/**
 * @param {{ url?: string, runs?: any[], runsDir?: string | null, events?: ((dir: string) => any[]) | null, viewed?: Set<string> }} [where]
 * @param {{ reader?: (cli: string, args: string[]) => Promise<any>, run?: ((cli: string, args: string[]) => Promise<any>) | null }} [opts]
 */
async function readPullDetail({ url, runs = [], runsDir = null, events = null, viewed = new Set() } = {}, { reader = readJson, run: runner = null } = {}) {
  const t = parseTarget(url);
  if (!t || t.kind !== 'pr') return { error: `${JSON.stringify(String(url ?? ''))} is not a pull/merge request URL.` };
  let raw;
  try {
    const p = resolvePlatform(t.platform);
    const c = p.requestViewCommand(t, DETAIL_FIELDS);
    raw = (await reader(c.cli, c.args)) || {};
  } catch (e) {
    return { error: readError(e, nounOf(t)) };
  }
  const changesError = (e) => readError(e, nounOf(t));
  const platform = resolvePlatform(t.platform).id;
  // #230: a GitLab MR's commits, notes, approvals, reviewers and discussions, in gh pr view's shape (pull-gitlab.js)
  let glThreads = null;
  const mr = raw;
  if (platform === gitlab.id) ({ raw, threads: glThreads } = await readMrExtras(t, raw, reader));
  const labels = list(raw.labels).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean).map(String);
  const reviewers = list(raw.latestReviews).filter((r) => r?.author?.login).map((r) => ({ login: actorOf(r.author.login), state: String(r.state || '') }));
  const body = raw.body ?? raw.description ?? null;
  // the threads read in parallel with #227's files, diffs and commits (the threads read empty when they fail)
  const threadsRead = glThreads ? Promise.resolve(glThreads) : platform === github.id ? readThreads(t, reader) : Promise.resolve([]);
  // #229: the checks and their failed logs, in parallel too (#230: a GitLab MR's head pipeline's jobs)
  const checksRead = platform === github.id ? checksOf(t, raw, runner) : platform === gitlab.id ? glChecksOf(t, mr, reader, runner) : Promise.resolve([]);
  const reviews = reviewsOf(raw);
  const r = runOfPull(runs, url);
  if (!r || !runsDir) {
    const [rawThreads, checks, changes] = await Promise.all([threadsRead, checksRead, readPullChanges(t, raw, { reader, viewed, actorOf, readError: changesError })]);
    return { body, labels, reviewers, run: null, fixRounds: { used: 0, max: FIX_ROUNDS, tokens: 0 }, timeline: mergeTimeline(pullEvents(raw)), threads: threadsOf(rawThreads, null), reviews, checks, ...changes };
  }
  const evs = runEventsOfPull(r, runsDir, events);
  const gates = gatesOf(evs);
  const fixes = fixesOf(evs, url);
  const run = { id: String(r.runId ?? r.id), workflow: r.workflow || null, issue: r.issues?.[0]?.number ?? null, gates };
  // #227: the files, diffs, commits and sinceReview from the platform; each file's fix round from the run's rounds
  const [rawThreads, checks, changes] = await Promise.all([threadsRead, checksRead, readPullChanges(t, raw, { reader, viewed, actorOf, readError: changesError, rounds: fixes.rounds })]);
  return {
    body, labels, reviewers, run,
    fixRounds: { used: fixes.used, max: FIX_ROUNDS, tokens: fixes.tokens },
    timeline: mergeTimeline(runEventsOf(evs, run, gates, fixes), pullEvents(raw)),
    threads: threadsOf(rawThreads, askedRounds(evs, url)),
    reviews,
    checks,
    ...changes,
  };
}

// #230: a GitLab MR's checks (its head pipeline's jobs), its source branch, state (opened → open) and whether it comes
// from a fork (its source project is not the target project) → readPullChecks' answer
async function glPullChecks(t, reader, run) {
  let mr;
  try {
    const c = gitlab.requestViewCommand(t);
    mr = (await reader(c.cli, c.args)) || {};
  } catch (e) {
    return { error: readError(e, nounOf(t)) };
  }
  const state = String(mr.state || 'opened').toLowerCase();
  const fork = mr.source_project_id != null && mr.target_project_id != null && String(mr.source_project_id) !== String(mr.target_project_id);
  return {
    checks: await glChecksOf(t, mr, reader, run),
    head: mr.source_branch ? String(mr.source_branch) : null,
    state: state === 'opened' ? 'open' : state,
    fork,
  };
}

// #229: a GitHub PR's checks (with the failed ones' logs) and its head branch → { checks, head } or { error } in words
// (#230: a GitLab MR's, glPullChecks)
/**
 * @param {{ url?: string }} [where]
 * @param {{ reader?: (cli: string, args: string[]) => Promise<any>, run?: ((cli: string, args: string[]) => Promise<any>) | null }} [opts]
 */
async function readPullChecks({ url } = {}, { reader = readJson, run = null } = {}) {
  const t = parseTarget(url);
  if (!t || t.kind !== 'pr') return { error: `${JSON.stringify(String(url ?? ''))} is not a pull/merge request URL.` };
  const platform = resolvePlatform(t.platform).id;
  if (platform === gitlab.id) return glPullChecks(t, reader, run);
  if (platform !== github.id) return { checks: [], head: null };
  let raw;
  try {
    const c = github.requestViewCommand(t, CHECK_FIELDS);
    raw = (await reader(c.cli, c.args)) || {};
  } catch (e) {
    return { error: readError(e) };
  }
  return {
    checks: await checksOf(t, raw, run),
    head: raw.headRefName ? String(raw.headRefName) : null,
    state: String(raw.state || 'OPEN').toLowerCase(),
    fork: raw.isCrossRepository === true,
  };
}

// the events of the run `r` that opened a PR ([] when they cannot be read)
function runEventsOfPull(r, runsDir, events) {
  const readEvents = events || ((dir) => runEvents(dir));
  try { return list(readEvents(path.join(runsDir, r.runId ?? r.id))); } catch { return []; }
}

// #227 pulls:files: one commit's files and diffs, or one file's whole diff, of the PR `url` → { files, diffs } or
// { error } in words; each file's fix round from the run that opened it (`runs`, `runsDir` as readPullDetail's)
/**
 * @param {{ url?: string, commit?: string | null, path?: string | null, runs?: any[], runsDir?: string | null, viewed?: Set<string> }} [where]
 * @param {{ reader?: (cli: string, args: string[]) => Promise<any> }} [opts]
 */
async function readPullDetailFiles({ url, commit = null, path: file = null, runs = [], runsDir = null, viewed = new Set() } = {}, { reader = readJson } = {}) {
  const t = parseTarget(url);
  if (!t || t.kind !== 'pr') return { error: `${JSON.stringify(String(url ?? ''))} is not a pull/merge request URL.` };
  const r = runOfPull(runs, url);
  const rounds = r && runsDir ? fixesOf(runEventsOfPull(r, runsDir, null), url).rounds : [];
  try {
    return await readPullFiles({ t, commit, path: file }, { reader, rounds, viewed });
  } catch (e) {
    return { error: readError(e, nounOf(t)) };
  }
}

module.exports = {
  actorOf,
  CHECK_BUCKETS,
  checkRunOf,
  COMMIT_CI,
  DETAIL_FIELDS,
  DIFF_KINDS,
  FILE_STATUSES,
  GATE_STATUSES,
  isAccessDenied,
  logExcerpt,
  mergeTimeline,
  nounOf,
  readCheckLog,
  readError,
  readPullChecks,
  readPullDetail,
  readPullDetailFiles,
  REFUSED_CHOICES,
  resolvedStatus,
  TIMELINE_KINDS,
  traceExcerpt,
};
