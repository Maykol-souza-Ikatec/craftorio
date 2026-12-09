// @ts-check
// Suite step of a `contract: move` refactor (#495), on a suite step with `same_test_files: <commit>` (the
// Refactor workflow's whole suite, from the pinned tests' commit): a green round fails, with the lists, when
// - the branch has not the same number of test files (tests_paths) as at that commit (the paths only one
//   side has); the test files the base itself added or removed since then (it moved during the run) are
//   left out of both sides (test-paths.js testFileCounts, `base_moved`);
// - a moved test file is not collected by the suite: by the agent-mode report's per-file counts when the
//   round has them; without them, by the whole round's test count, which must equal the base's whole suite
//   plus the pinned test files' tests (a moved file the runner no longer discovers lowers it);
// - the moved files do not run the same number of tests: their old paths in the base checkout (before),
//   their new paths in the worktree (after), each run alone (runFiles). Only when the command takes single
//   files (filteredCommand) and the rounds really ran those files alone (`scope: files`, no list_ignored).
// A comparison that cannot run leaves its counts null with a `reason` (output and a log line). The output
// gets `test_files` and `moved_tests` / `whole_tests`. Called by run/machine-steps.js (runSuiteStep, through
// sameTestFilesStep, which renders the step's template).
const fs = require('fs');
const path = require('path');
const capabilities = require('./capabilities');
const {
  filteredCommand,
  singleFilesMessage,
} = require('./filtered-command');
const { baseRefCandidates } = require('./base-ref');
const { detectTestCommand } = require('./suite-step');
const { testFileCounts } = require('./test-paths');
const { render } = require('./run/templates');

const slash = (/** @type {string} */ p) => String(p).replace(/\\/g, '/');
// the moved files the round's per-file counts do not name; null: the runner gave no per-file counts
/** @param {Record<string, any>|undefined} fileCounts @param {string[]} files */
function uncollected(fileCounts, files) {
  if (!fileCounts || typeof fileCounts !== 'object') return null;
  const keys = Object.keys(fileCounts).map(slash);
  return files.filter((f) => !keys.some((k) => k === f || k.endsWith(`/${f}`)));
}

// a round's tests; null when it did not run, or ran part of them (timed out, the run stopped)
const total = (/** @type {any} */ o) => (o && o.status !== 'blocked' && o.status !== 'not_run' && !o.timed_out && !o.aborted && o.passed != null ? (o.passed || 0) + (o.failed || 0) : null);
// a files round's tests, only when it ran those files alone (not the whole suite, not past its list)
const filesTotal = (/** @type {any} */ o) => (o?.scope === 'files' && !o.list_ignored ? total(o) : null);
const baseOf = async (/** @type {any} */ run) => Promise.resolve(run.suiteBase?.()).catch(() => null);
// why the step's command (or the one found in `dir`) cannot run `files` alone, or null
/** @param {string} command @param {string[]} files @param {string} dir */
function filesSkip(command, files, dir) {
  const cmd = String(command || '').trim() || detectTestCommand(dir) || '';
  return filteredCommand(cmd, files, dir) ? null : singleFilesMessage(cmd || '(no test command)');
}

// the tests the moved files run before (old paths, base checkout) and after (new paths, worktree); null
// counts, with a reason, when a side could not run alone or the run is simulated
/** @param {any} run @param {{ missing: string[], added: string[] }} counts @param {Function} runFiles @param {string} command */
async function movedTests(run, counts, runFiles, command) {
  const out = { before: /** @type {number|null} */ (null), after: /** @type {number|null} */ (null), files_before: counts.missing, files_after: counts.added, reason: /** @type {string|null} */ (null) };
  if (run.mock || !counts.missing.length || !counts.added.length) return out;
  const skip = filesSkip(command, counts.added, run.ctx.worktree_dir);
  if (skip) { out.reason = `${skip}: the moved files' tests were not counted`; return out; }
  const base = await baseOf(run);
  if (base?.dir) out.before = filesTotal(await runFiles(counts.missing, base.dir, 'suite-moved-before').catch(() => null));
  out.after = filesTotal(await runFiles(counts.added, run.ctx.worktree_dir, 'suite-moved-after').catch(() => null));
  if (out.before == null || out.after == null) out.reason = base?.dir ? 'a round of the moved files did not run them alone' : 'the run has no base checkout';
  return out;
}

// Without per-file counts: the whole round's tests (after) against the base's whole suite plus the pinned
// test files' tests (before; the pinned files are the test files at the pin commit the base lacks, run alone
// in the worktree: they never change). null counts, with a reason, when a side cannot be counted.
// The base checkout is prepared once (suiteBase): a base that moved since then (bringBaseIn) is not the
// base under the branch, so nothing is compared.
/** @param {any} run @param {any} output @param {{ at_from?: string[], base_moved?: { to: string }|null }} counts @param {Function} runFiles @param {string} command */
async function wholeTests(run, output, counts, runFiles, command) {
  const out = { before: /** @type {number|null} */ (null), after: /** @type {number|null} */ (null), base: /** @type {number|null} */ (null), pinned: /** @type {number|null} */ (null), pinned_files: /** @type {string[]} */ ([]), reason: /** @type {string|null} */ (null) };
  if (run.mock) { out.reason = 'a simulated run'; return out; }
  if (output.scope === 'files') { out.reason = 'the round ran selected test files, not the whole suite'; return out; }
  out.after = total(output);
  const base = await baseOf(run);
  if (!base?.dir) { out.reason = 'the run has no base checkout'; return out; }
  const under = counts.base_moved?.to;
  if (under && base.commit && !under.startsWith(String(base.commit))) {
    out.reason = `the base checkout is at ${String(base.commit).slice(0, 8)}, the branch on the base at ${under.slice(0, 8)} (the base moved)`;
    return out;
  }
  out.pinned_files = (counts.at_from || []).filter((f) => !fs.existsSync(path.join(base.dir, f)));
  if (out.pinned_files.length) {
    const skip = filesSkip(command, out.pinned_files, run.ctx.worktree_dir);
    if (skip) { out.reason = `${skip}: the pinned tests were not counted`; return out; }
    out.pinned = filesTotal(await runFiles(out.pinned_files, run.ctx.worktree_dir, 'suite-pinned').catch(() => null));
  } else out.pinned = 0;
  out.base = total(await runFiles(null, base.dir, 'suite-whole-before').catch(() => null));
  if (out.pinned != null && out.base != null) out.before = out.base + out.pinned;
  if (out.before == null || out.after == null) out.reason = 'the whole suite on the base, the pinned tests or this round gave no test count';
  return out;
}

const list = (/** @type {string[]} */ files) => (files.length ? files.join(', ') : 'none');

// the refs of the base under the branch: the round's own (a local run brought it in), else the run's base branch
/** @param {any} run @param {any} output @returns {string[]} */
const baseRefsOf = (run, output) => (output.base_commit ? [output.base_commit] : baseRefCandidates(run.worktree?.base, { remote: run.worktree?.remote !== false }));

// the comparisons of a green round against `counts` (testFileCounts): the problems found, the files the
// round's per-file counts do not name (lost), the moved files' tests (tests) and the whole suite's (whole)
/** @param {any} run @param {any} output @param {any} counts @param {Function|null} runFiles @param {string} command @param {Function} log */
async function compareTests(run, output, counts, runFiles, command, log) {
  const problems = [];
  if (counts.before !== counts.after) problems.push(`the number of test files the suite runs (tests_paths) changed: ${counts.before} at ${String(counts.base_commit).slice(0, 8)}, ${counts.after} now (only before: ${list(counts.missing)}; only now: ${list(counts.added)})`);
  const lost = uncollected(output.file_counts, counts.added);
  if (lost?.length) problems.push(`the suite did not collect the moved test file(s) ${list(lost)}`);
  const tests = runFiles ? await movedTests(run, counts, runFiles, command) : null;
  if (tests?.before != null && tests.after != null && tests.before !== tests.after) problems.push(`the moved test files ran ${tests.before} test(s) at their old paths and ${tests.after} at their new paths`);
  // no per-file counts: the moved files' collection is checked by the whole suite's test count
  const whole = lost == null && counts.added.length && runFiles ? await wholeTests(run, output, counts, runFiles, command) : null;
  if (whole) log('info', `the round gave no per-file counts: the moved files' collection is checked by the whole suite's test count (${whole.reason || `${whole.after} now, ${whole.before} expected`})`);
  if (whole?.before != null && whole.after != null && whole.before !== whole.after) problems.push(`the whole suite ran ${whole.after} test(s), the base's whole suite ${whole.base} plus ${whole.pinned} pinned (a moved test file the suite no longer finds? moved: ${list(counts.added)})`);
  for (const r of [tests?.reason, whole?.reason].filter(Boolean)) log('info', `not compared: ${r}`);
  return { problems, lost, tests, whole };
}

// `run`: the engine (ctx.worktree_dir, wf.tests_paths, worktree.base, mock, suiteBase(), emitEvent()); `from`: the commit
// to compare with; runFiles(files | null, cwd, logName) → a suite output for those files alone (null: the
// whole suite); `command`: the step's command (empty: the one found in the checkout)
/** @param {any} run @param {{ id: string }} step @param {any} output @param {{ from: string, runFiles?: Function|null, command?: string }} opts */
async function sameTestFiles(run, step, output, { from, runFiles = null, command = '' }) {
  if (output?.status !== 'pass' || !run.ctx?.worktree_dir) return output;
  const log = (/** @type {string} */ level, /** @type {string} */ message, /** @type {any} */ extra = {}) => run.emitEvent('log', { level, kind: 'suite_test_files', step_id: step.id, ...extra, message: `${step.id}: ${message}` });
  const counts = await testFileCounts(run.ctx.worktree_dir, from, run.wf?.tests_paths, { base: baseRefsOf(run, output) });
  if (!counts) {
    const reason = `the test files were not compared: \`${from}\` is not a commit of this checkout (or git failed)`;
    log('warn', reason);
    return { ...output, test_files: { base_commit: null, reason } };
  }
  const { problems, lost, tests, whole } = await compareTests(run, output, counts, runFiles, command, log);
  const theirs = counts.base_moved?.paths || [];
  if (theirs.length) log('info', `left out of the comparison, the base's own test file changes since the pin: ${list(theirs)}`);
  const result = {
    ...output,
    test_files: { base_commit: counts.base_commit, before: counts.before, after: counts.after, missing: counts.missing, added: counts.added, not_collected: lost, collection: lost != null ? 'file_counts' : whole ? 'whole_count' : null, base_moved: counts.base_moved },
    ...(tests ? { moved_tests: tests } : {}),
    ...(whole ? { whole_tests: whole } : {}),
  };
  if (!problems.length) return result;
  const message = `This move refactor lost tests: ${problems.join('; ')}.`;
  log('warn', message, { before: counts.before, after: counts.after, missing: counts.missing, added: counts.added, not_collected: lost, moved_tests: tests, whole_tests: whole });
  return { ...result, status: 'fail', message };
}

// runFiles for sameTestFiles: the step's `command` on `files` alone (null: the whole suite, in the machine's
// suite slot, #455) in `cwd` (the engine's runSuite, as a suite round runs: same environment and workers; no
// base check, nothing swept in a folder it may not own). A round the run's stop cut is marked `aborted`.
/** @param {any} run @param {string} command @param {number} round @param {string} [stepId] */
const filesRunner = (run, command, round, stepId = 'suite') => async (/** @type {string[]|null} */ files, /** @type {string} */ cwd, /** @type {string} */ logName) => {
  const out = await run.machine.runSuite({
    command, cwd, runDir: run.runDir, round, files, logName: `${logName}-${round}`, base: null, mockResult: 'pass', sweep: false,
    env: { ...process.env, ...capabilities.agentEnv(null, null, { scripts: true }), ...(run.buildEnv || {}) },
    passthrough: run.envPassthrough(), testWorkers: run.workers?.suite, testsPaths: run.wf?.tests_paths, signal: run.abort?.signal,
    log: (/** @type {string} */ level, /** @type {string} */ message) => run.emitEvent('log', { level, message }),
    ...(files == null && run.suiteSlot ? run.suiteSlot(stepId) : {}),
  });
  return run.abort?.signal?.aborted && out ? { ...out, aborted: true } : out;
};

// a suite step's round with its `same_test_files` template rendered: no commit (keep, change, any other
// workflow) leaves the output as it is
/** @param {any} run @param {any} step @param {any} output @param {string} command @param {number} round */
async function sameTestFilesStep(run, step, output, command, round) {
  const from = step.same_test_files ? render(String(step.same_test_files), run.ctx).trim() : '';
  return from ? sameTestFiles(run, step, output, { from, command, runFiles: filesRunner(run, command, round, step.id) }) : output;
}

module.exports = {
  filesRunner,
  sameTestFiles,
  sameTestFilesStep,
  uncollected,
};
