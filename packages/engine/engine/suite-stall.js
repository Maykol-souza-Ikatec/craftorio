// @ts-check
// A suite round is stopped only when it stopped moving (#570, owner: a suite is deterministic; its
// total time is not a reason to stop it). `stallWatch` follows a command's process tree for
// suite-step.js runCommand: it moved when it printed (touch) or when its tree started or ended a
// process or used at least BUSY_SHARE of one core (processes.js processTreeCpu, every pollMs); a tree
// whose CPU cannot be read counts as moving, so silence alone (a runner that prints only at the end)
// never stops it. STALL_MS (10 min) stays above the largest per-test budget (test-timeouts.js): a hung
// test fails by name first. The rest are runSuite's words for a cut round: the log header's limits,
// the `suite: … (round n, idle limit N min, log …)` line the run chat reads, `no_failed_test` (a stop
// with no failing test: a workflow routes it to its gate, not to a healer) and the messages, with how
// many passed and how many were left.

const { MAX_TEST_TIMEOUT_MS } = require('./test-timeouts');
const { plural } = require('./suite-text');

const STALL_MS = Math.max(10 * 60e3, MAX_TEST_TIMEOUT_MS + 2 * 60e3);
const STALL_POLL_MS = 30e3;
const BUSY_SHARE = 0.02;
// the failures of a cut round that are no failing test (no_failed_test)
const NOT_A_TEST = ['(the whole suite)', '(timed out in the whole suite)'];

const minutes = (ms) => (ms < 60e3 ? `${Math.round(ms / 1e3)} s` : `${Math.round(ms / 60e3)} min`);

// Whether a process tree moved between two CPU readings (Map pid → ms): a process started or ended,
// or the tree used at least busyMs; an unreadable reading counts as moving
function treeMoved(prev, cur, busyMs) {
  if (!cur || !prev) return true;
  if (cur.size !== prev.size || [...cur.keys()].some((pid) => !prev.has(pid))) return true;
  let used = 0;
  for (const [pid, ms] of cur) used += Math.max(0, ms - prev.get(pid));
  return used > 0 && used >= busyMs;
}

/**
 * Watches `pid`'s tree; onStall() once nothing moved for stallMs. null without a positive stallMs.
 * @returns {{ touch: () => void, idleMs: () => number, stop: () => void } | null}
 */
function stallWatch({ pid, stallMs, pollMs, treeCpu, ended, onStall }) {
  if (!(Number.isFinite(stallMs) && stallMs > 0) || !pid) return null;
  const every = pollMs > 0 ? pollMs : Math.max(1e3, Math.min(STALL_POLL_MS, stallMs / 4));
  let lastMove = Date.now();
  let seen = null;
  let at = Date.now();
  let checking = false;
  const timer = setInterval(async () => {
    if (checking || ended()) return;
    checking = true;
    try {
      const cpu = await treeCpu(pid).catch(() => null);
      const now = Date.now();
      if (treeMoved(seen, cpu, (now - at) * BUSY_SHARE)) lastMove = Math.max(lastMove, now);
      seen = cpu;
      at = now;
      if (now - lastMove >= stallMs) await onStall();
    } finally {
      checking = false;
    }
  }, every);
  return { touch: () => { lastMove = Date.now(); }, idleMs: () => Date.now() - lastMove, stop: () => clearInterval(timer) };
}

// No limit on the total time unless the step writes one; a round that stopped moving is stopped
// → the log header's words for both
function roundLimits(out, timeoutMs, stallMs) {
  out.timeout_ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : null;
  out.stall_ms = Number.isFinite(stallMs) && stallMs > 0 ? stallMs : null;
  return [out.timeout_ms ? `timeout ${minutes(out.timeout_ms)} (the step's timeout)` : 'no limit on the total time',
    out.stall_ms ? `stopped once nothing moved for ${minutes(out.stall_ms)} (no output, no work by its processes)` : ''].filter(Boolean).join('; ');
}

// the round's limit in its `suite: …` log line (the run chat reads it): `timeout N min` or `idle limit N min`
const limitLabel = (out) => (out.timeout_ms ? `timeout ${Math.round(out.timeout_ms / 60e3)} min` : `idle limit ${Math.round((out.stall_ms || 0) / 60e3)} min`);

// runCommand's result into the output
function takeRound(out, r) {
  out.exit_code = r.code;
  out.timed_out = r.timedOut;
  out.stalled = !!r.stalled;
  out.idle_ms = r.stalled ? r.idleMs ?? out.stall_ms : null;
  out.running = r.running || [];
}

// a cut round none of whose tests failed (nothing for a healer or a developer to fix)
function markNoFailedTest(out) {
  if (out.timed_out) out.no_failed_test = out.failures.every((f) => NOT_A_TEST.includes(f.test));
}

// " (500 passed, 186 left)" when the runner printed its counts (left: from the last whole round's count)
function passedLeft(out, wholeTests) {
  if (out.passed == null) return '';
  const left = Number(wholeTests) - (out.passed || 0) - (out.failed || 0);
  return ` (${out.passed} passed${left > 0 ? `, ${left} left` : ''})`;
}

// A red round's message: a stopped round with no failing test is told apart from failing tests
function failMessage(out, { what, round, classes, pre, wholeTests }) {
  const idle = minutes(out.idle_ms || out.stall_ms);
  if (out.stalled && out.no_failed_test) {
    return `${what} was stopped in round ${round} (\`${out.command}\`): nothing moved for ${idle}${out.running.length ? `, in ${out.running.join(', ')}` : ''}${passedLeft(out, wholeTests)}; no test failed${pre}. Log: ${out.log}`;
  }
  const cut = out.stalled ? `, stopped: nothing moved for ${idle}` : out.timed_out ? ', timed out' : '';
  return `${what} failed in round ${round} (\`${out.command}\`): ${plural(out.failures.length, 'failing test')}${classes}${cut}${pre}. Log: ${out.log}`;
}

// The failure of a round that was cut without a file still running to rerun: what stopped it
// (nothing moved for N, or the step's timeout), the files still running, what passed and what was left
function stoppedError(out, still, wholeTests) {
  const counts = out.passed != null ? `${passedLeft(out, wholeTests).replace(/^ \((.*)\)$/, ' $1')}.` : '';
  if (out.stalled) return `stopped: nothing moved for ${minutes(out.idle_ms || out.stall_ms)} (no output, no work by its processes): a test hangs.${still}${counts}`;
  return `timed out after ${minutes(out.timeout_ms)} (the step's timeout).${still}${counts}`;
}

module.exports = {
  failMessage,
  limitLabel,
  markNoFailedTest,
  minutes,
  roundLimits,
  STALL_MS,
  stallWatch,
  stoppedError,
  takeRound,
  treeMoved,
};
