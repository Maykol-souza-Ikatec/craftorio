// @ts-check
// #402: the deterministic PR watcher (no model). A `wait: probe: pr_checks` poll (run/transitions.js pollStep) reads
// the PR/MR's state as a snapshot (probes.js, through githubSnapshot / gitlabSnapshot) and `observe` compares it with
// what the watcher kept from the earlier polls: the agent is woken only when something changed that needs it.
// - snapshot: { state: open | merged | closed, head, base: { ref, head }, behind, conflict, jobs: [{ id, name, url?,
//   status: queued | in_progress | completed, conclusion: success | failure | cancelled | skipped | null,
//   log_available, log }], comments: [{ id, author, body, kind: comment | review | changes_requested }] }.
// - observe(memory, snapshot) → { memory (JSON, kept by the run as st.prWatch), wake, status, event, events, reason,
//   reason_key, action?, rerun_jobs?, failure_log?, failure_class? }. Wakes on: a job finished failed with its log
//   and no job running (#397: a failure whose log is not there yet, or with jobs still running, is pending), a
//   conflict that appears, a new review comment / change request, the base moved with the PR behind. The same event
//   never wakes twice (keys in the memory); a new head starts over (the agent's fix: wait for its checks).
//   An infrastructure failure (classifyFailure) is re-run once per head and job (action 'rerun'), no agent.
// - classifyFailure(log) → infra | code | unknown (the ci step's failure_class).
// - githubSnapshot({ pr, logs }) / gitlabSnapshot({ mr, jobs, discussions, logs }): the platforms' JSON → snapshot.
// - prWatchMethods.watchPr: pollStep's decision for a probe result with a snapshot (mixed into the run's methods;
//   run/wait-probe.js probeAction calls it, #397's bare-state reading decides without a snapshot).

'use strict';

const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');

// runner / infrastructure errors: re-running the job may pass, no code change helps (#397)
const INFRA_PATTERNS = [
  /error response from daemon/i,
  /failed to create endpoint/i,
  /network \S+ not found/i,
  /cannot connect to the docker daemon/i,
  /lost communication with the server/i,
  /runner has received a shutdown signal/i,
  /\b(?:502 bad gateway|503 service unavailable|504 gateway time-?out)\b/i,
  /job failed \(system failure\)/i,
  /no space left on device/i,
  // probes.js RUNNER_FAILURES (#397) not covered above
  /failed to set up container networking/i,
  /driver failed programming external connectivity/i,
];

/** @param {string | null | undefined} log @returns {'infra' | 'code' | 'unknown'} */
function classifyFailure(log) {
  const text = String(log || '').trim();
  if (!text) return 'unknown';
  return INFRA_PATTERNS.some((re) => re.test(text)) ? 'infra' : 'code';
}

const FAILED = ['failure', 'cancelled'];
const plural = (/** @type {number} */ n, /** @type {string} */ word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** @param {any} snap */
function ciOf(snap) {
  const jobs = Array.isArray(snap.jobs) ? snap.jobs : [];
  const running = jobs.filter((j) => j.status !== 'completed');
  const failed = jobs.filter((j) => j.status === 'completed' && FAILED.includes(j.conclusion));
  return { jobs, running, failed, noLog: failed.filter((j) => !j.log_available) };
}

// the CI part of a poll with no event of its own → { status, reason, reason_key }
/** @param {ReturnType<typeof ciOf>} ci @param {boolean} newHead */
function ciWaiting(ci, newHead) {
  const { jobs, running, failed, noLog } = ci;
  if (!jobs.length) return { status: 'pending', reason: newHead ? "waiting for the new commit's checks" : 'no check on the head commit yet', reason_key: 'run.watcher_new_checks' };
  if (failed.length && noLog.length) {
    const why = running.length ? `${noLog.map((j) => j.name).join(', ')} failed while ${plural(running.length, 'job')} still run` : `${noLog.map((j) => j.name).join(', ')} failed`;
    return { status: 'pending', reason: `${why}: waiting for the failed job's log`, reason_key: 'run.watcher_failed_log' };
  }
  if (failed.length) return { status: 'pending', reason: `${failed.map((j) => j.name).join(', ')} failed: waiting for the ${plural(running.length, 'running job')} to finish`, reason_key: 'run.watcher_failed_running' };
  if (running.length) return { status: 'pending', reason: `${running.length} of ${plural(jobs.length, 'check')} still running`, reason_key: 'run.watcher_checks_running' };
  return { status: 'passed', reason: `all ${plural(jobs.length, 'check')} passed`, reason_key: null };
}

const failureLog = (/** @type {any[]} */ jobs) => jobs.map((j) => `${j.name}:\n${String(j.log || '').trim()}`).join('\n\n');

// what the watcher keeps between polls; a new head (the agent's fix) starts the CI and conflict keys over
/** @param {any} prev @param {any} snap @param {boolean} newHead */
function memoryOf(prev, snap, newHead) {
  return {
    head: snap.head || null,
    ci_woken: newHead ? null : prev?.ci_woken ?? null,
    rerun: newHead ? [] : prev?.rerun || [],
    conflict_woken: snap.conflict ? (newHead ? null : prev?.conflict_woken ?? null) : null,
    behind_woken: prev?.behind_woken ?? null,
    comments: prev?.comments || [],
  };
}

// a conflict wakes once per head
/** @param {any} mem @param {any} snap @param {any[]} events */
function conflictEvent(mem, snap, events) {
  if (!snap.conflict || mem.conflict_woken === mem.head) return;
  mem.conflict_woken = mem.head;
  events.push({ kind: 'conflict', head: mem.head, why: 'the PR/MR conflicts with its base' });
}

// failed jobs with their logs and nothing running: an infrastructure failure is re-run once (out.action 'rerun'),
// otherwise it wakes once per head and set of failed jobs
/** @param {any} mem @param {ReturnType<typeof ciOf>} ci @param {any[]} events @param {any} out */
function ciEvent(mem, ci, events, out) {
  if (ci.running.length || !ci.failed.length || ci.noLog.length) return;
  const key = `${mem.head}:${ci.failed.map((j) => j.name).sort().join(',')}`;
  const classes = ci.failed.map((j) => classifyFailure(j.log));
  const infra = classes.every((c) => c === 'infra');
  const toRerun = infra ? ci.failed.filter((j) => !mem.rerun.includes(j.name)) : [];
  if (toRerun.length && toRerun.length === ci.failed.length) {
    mem.rerun = [...mem.rerun, ...toRerun.map((j) => j.name)];
    Object.assign(out, { action: 'rerun', rerun_jobs: toRerun.map((j) => j.name), rerun: toRerun });
    return;
  }
  if (mem.ci_woken === key) return;
  mem.ci_woken = key;
  const failureClass = infra ? 'infra' : classes.includes('code') ? 'code' : 'unknown';
  const names = ci.failed.map((j) => j.name);
  events.push({ kind: 'ci_failed', head: mem.head, jobs: names, failure_class: failureClass, why: `${names.join(', ')} failed${infra ? ' again after a re-run (infrastructure)' : ''}` });
  Object.assign(out, { failure_log: failureLog(ci.failed), failure_class: failureClass });
}

// each review comment / change request wakes once (by id)
/** @param {any} mem @param {any} snap @param {any[]} events */
function reviewEvent(mem, snap, events) {
  const fresh = (Array.isArray(snap.comments) ? snap.comments : []).filter((c) => !mem.comments.includes(String(c.id)));
  if (!fresh.length) return;
  mem.comments = [...mem.comments, ...fresh.map((c) => String(c.id))];
  const changes = fresh.some((c) => c.kind === 'changes_requested');
  const authors = [...new Set(fresh.map((c) => c.author || '?'))].join(', ');
  events.push({ kind: 'review', ids: fresh.map((c) => String(c.id)), why: `${changes ? 'changes requested' : plural(fresh.length, 'new review comment')} by ${authors}` });
}

// the PR behind its base wakes once per base head
/** @param {any} mem @param {any} snap @param {any[]} events */
function behindEvent(mem, snap, events) {
  if (!snap.behind) {
    mem.behind_woken = null;
    return;
  }
  const mark = snap.base?.head || 'behind';
  if (mem.behind_woken === mark) return;
  mem.behind_woken = mark;
  events.push({ kind: 'behind', base: snap.base?.head || null, why: `the base${snap.base?.ref ? ` ${snap.base.ref}` : ''} moved and the PR/MR is behind` });
}

/** @type {Record<string, string>} */
const EVENT_STATUS = { conflict: 'conflict', ci_failed: 'failed', review: 'review', behind: 'behind' };

// a poll without a new event: what the watcher is waiting for
/** @param {any} mem @param {any} snap @param {ReturnType<typeof ciOf>} ci @param {boolean} newHead */
function quietOutcome(mem, snap, ci, newHead) {
  if (snap.conflict) return { status: 'conflict', reason: 'the conflict was handed to the agent: waiting for its push', reason_key: 'run.watcher_handed' };
  const handed = mem.ci_woken && mem.ci_woken.startsWith(`${mem.head}:`) && ci.failed.length && !ci.running.length;
  if (handed) return { status: 'failed', reason: 'the failure was handed to the agent: waiting for its push', reason_key: 'run.watcher_handed' };
  return ciWaiting(ci, newHead);
}

/** @param {any} memory @param {any} snap */
function observe(memory, snap) {
  const prev = memory && typeof memory === 'object' ? memory : null;
  const newHead = !!prev && prev.head !== (snap.head || null);
  /** @type {any} */
  const mem = memoryOf(prev, snap, newHead);
  const state = String(snap.state || 'open');
  if (state === 'merged' || state === 'closed') {
    return { memory: mem, wake: false, status: state, event: null, events: [], reason: `the PR/MR was ${state === 'merged' ? 'merged' : 'closed without merge'}`, reason_key: null };
  }
  const ci = ciOf(snap);
  /** @type {any[]} */
  const events = [];
  /** @type {any} */
  const out = {};
  conflictEvent(mem, snap, events);
  ciEvent(mem, ci, events, out);
  reviewEvent(mem, snap, events);
  behindEvent(mem, snap, events);
  if (out.action === 'rerun') {
    return { memory: mem, wake: false, status: 'pending', event: null, events: [], reason: `infrastructure failure in ${out.rerun_jobs.join(', ')}: re-running the failed jobs once (no agent)`, reason_key: 'run.watcher_infra_rerun', ...out };
  }
  if (events.length) {
    return { memory: mem, wake: true, status: EVENT_STATUS[events[0].kind], event: events[0], events, reason: `woke the agent: ${events.map((e) => e.why).join('; ')}`, reason_key: null, ...out };
  }
  return { memory: mem, wake: false, event: null, events, ...quietOutcome(mem, snap, ci, newHead) };
}

// ---- the platforms' JSON → the snapshot ----------------------------------------------------------------
const lower = (/** @type {any} */ s) => String(s || '').toLowerCase();
/** @param {any} logs @param {string} name */
const logOf = (logs, name) => {
  const log = logs && typeof logs[name] === 'string' && logs[name].trim() ? logs[name] : null;
  return { log_available: !!log, log };
};

// `gh pr view --json state,mergeable,mergeStateStatus,headRefOid,baseRefName,baseRefOid,statusCheckRollup,comments,reviews`
/** @param {{ pr: any, logs?: any }} input */
function githubSnapshot({ pr, logs = {} }) {
  const jobs = (Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : []).filter((c) => c && typeof c === 'object').map((c) => {
    const name = String(c.name || c.context || '?');
    const bucket = github.checkBucket(c);
    const status = bucket !== 'pending' ? 'completed' : ['QUEUED', 'PENDING', 'WAITING', 'REQUESTED', 'EXPECTED'].includes(String(c.status || c.state || '').toUpperCase()) ? 'queued' : 'in_progress';
    const raw = lower(c.conclusion || c.state);
    const conclusion = bucket === 'pending' ? null : bucket === 'fail' ? (raw === 'cancelled' ? 'cancelled' : 'failure') : raw === 'skipped' ? 'skipped' : 'success';
    return { id: name, name, url: String(c.detailsUrl || c.targetUrl || ''), status, conclusion, ...(bucket === 'fail' ? logOf(logs, name) : { log_available: false, log: null }) };
  });
  const comments = [
    ...(pr.comments || []).map((/** @type {any} */ c) => ({ id: String(c.id), author: c.author?.login || '?', body: String(c.body || ''), kind: 'comment' })),
    // a review with neither text nor a decision (an approval with no comment) needs no answer
    ...(pr.reviews || []).filter((/** @type {any} */ r) => r.state === 'CHANGES_REQUESTED' || String(r.body || '').trim())
      .map((/** @type {any} */ r) => ({ id: String(r.id), author: r.author?.login || '?', body: String(r.body || ''), kind: r.state === 'CHANGES_REQUESTED' ? 'changes_requested' : 'review' })),
  ];
  const s = lower(pr.state);
  return {
    state: s === 'merged' ? 'merged' : s === 'closed' ? 'closed' : 'open',
    head: pr.headRefOid || null,
    base: { ref: pr.baseRefName || null, head: pr.baseRefOid || null },
    behind: String(pr.mergeStateStatus || '').toUpperCase() === 'BEHIND',
    conflict: pr.mergeable === 'CONFLICTING' || String(pr.mergeStateStatus || '').toUpperCase() === 'DIRTY',
    jobs,
    comments,
  };
}

// a GitLab job's status → the snapshot's status / conclusion (the adapter's bucket decides failed / passed)
/** @param {string} status */
function glJobState(status) {
  const s = lower(status);
  const bucket = gitlab.jobBucket(s);
  if (bucket === 'fail') return { status: 'completed', conclusion: s === 'failed' ? 'failure' : 'cancelled' };
  if (bucket === 'pass') return { status: 'completed', conclusion: 'success' };
  if (bucket === 'skipping') return { status: 'completed', conclusion: 'skipped' };
  return { status: s === 'running' ? 'in_progress' : 'queued', conclusion: null };
}

// `glab mr view --output json`, the head pipeline's jobs, the MR's discussions, the failed jobs' traces
/** @param {{ mr: any, jobs?: any[], discussions?: any[], logs?: any }} input */
function gitlabSnapshot({ mr, jobs = [], discussions = [], logs = {} }) {
  const s = lower(mr.state);
  const merge = lower(mr.detailed_merge_status || mr.merge_status);
  return {
    state: s === 'merged' ? 'merged' : s === 'closed' ? 'closed' : 'open',
    head: mr.sha || null,
    base: { ref: mr.target_branch || null, head: mr.diff_refs?.start_sha || null },
    behind: merge === 'need_rebase',
    conflict: !!mr.has_conflicts || merge === 'conflict',
    jobs: (jobs || []).filter((j) => j && typeof j === 'object').map((j) => {
      const name = String(j.name || '?');
      const st = glJobState(j.status);
      return { id: j.id, name, url: String(j.web_url || ''), ...st, ...(st.conclusion === 'failure' || st.conclusion === 'cancelled' ? logOf(logs, name) : { log_available: false, log: null }) };
    }),
    comments: (discussions || []).flatMap((d) => (Array.isArray(d?.notes) ? d.notes : []))
      .filter((n) => n && !n.system)
      .map((n) => ({ id: String(n.id), author: n.author?.username || '?', body: String(n.body || ''), kind: 'comment' })),
  };
}

// The run's method (mixed into run/transitions.js methods, `this` the run): pollStep's decision for a probe result
// with a snapshot → { action: poll | agent | output, output }. The memory lives on the step's state (st.prWatch:
// kept across the agent's turns, so the same event never wakes it twice); the reason goes on r (the step.probe event).
const prWatchMethods = {
  // run/wait-probe.js probeAction calls it for a probe result with a snapshot (the bare state decides without one)
  /** @this {any} @param {any} step @param {any} st @param {any} r @param {{ target: string, grace: string, finishWith: (key: string) => any }} opts */
  async watchPr(step, st, r, { target, grace, finishWith }) {
    const w = step.wait;
    const seen = observe(st.prWatch ?? null, r.snapshot);
    st.prWatch = seen.memory;
    Object.assign(r, { reason: seen.reason, reason_key: seen.reason_key, wake: seen.wake, failure_log: seen.failure_log || null });
    if (seen.action === 'rerun') {
      this.emitEvent('log', { level: 'info', kind: 'pr_watch_rerun', step_id: step.id, message: `${step.id}: ${seen.reason}` });
      const res = await Promise.resolve(this.machine.rerunJobs?.({ target, jobs: seen.rerun })).catch((/** @type {any} */ e) => ({ error: e.message }));
      if (res?.error) this.emitEvent('log', { level: 'warn', step_id: step.id, message: `${step.id}: the re-run failed (${res.error})` });
      return { action: 'poll', output: null };
    }
    if (seen.wake) {
      r.detail = seen.reason;
      // an infrastructure failure seen again after its re-run: wait.infra_output, no agent turn helps
      const infra = seen.event?.kind === 'ci_failed' && seen.failure_class === 'infra' && w.infra_output && seen.events.length === 1;
      if (infra) r.detail = `${seen.reason}\n${seen.failure_log}`;
      const output = infra ? finishWith('infra_output') : null;
      return { action: output ? 'output' : 'agent', output };
    }
    if (seen.status === 'passed' && w.output) {
      const output = finishWith('output');
      return { action: output ? 'output' : 'agent', output };
    }
    // #184: no check on the head commit yet: the grace (or wait.no_trigger_output) still decides
    if (r.state === 'none') return this.noCheckYet(w, st, grace, finishWith);
    return { action: 'poll', output: null };
  },
};

module.exports = {
  classifyFailure,
  githubSnapshot,
  gitlabSnapshot,
  observe,
  prWatchMethods,
};
