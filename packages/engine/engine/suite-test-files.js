// @ts-check
// Suite step of a `contract: move` refactor (#495), on a suite step with `same_test_files: <commit>` (the
// Refactor workflow's whole suite, from the pinned tests' commit): a green round fails, with the lists, when
// - the branch has not the same number of test files (tests_paths) as at that commit (the paths only one
//   side has);
// - a moved test file is not collected by the suite (the agent-mode report's per-file counts, when the
//   runner gives them);
// - the moved files do not run the same number of tests: their old paths in the base checkout (before),
//   their new paths in the worktree (after), each run alone (runFiles).
// The output gets `test_files` and `moved_tests`. Called by run/machine-steps.js (runSuiteStep, through
// sameTestFilesStep, which renders the step's template).
const capabilities = require('./capabilities');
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

const total = (/** @type {any} */ o) => (o && o.status !== 'blocked' && o.status !== 'not_run' && o.passed != null ? (o.passed || 0) + (o.failed || 0) : null);

// the tests the moved files run before (old paths, base checkout) and after (new paths, worktree); null
// counts when a side could not run or the run is simulated
/** @param {any} run @param {{ missing: string[], added: string[] }} counts @param {Function} runFiles */
async function movedTests(run, counts, runFiles) {
  const out = { before: /** @type {number|null} */ (null), after: /** @type {number|null} */ (null), files_before: counts.missing, files_after: counts.added };
  if (run.mock || !counts.missing.length || !counts.added.length) return out;
  const base = await Promise.resolve(run.suiteBase?.()).catch(() => null);
  if (base?.dir) out.before = total(await runFiles(counts.missing, base.dir, 'suite-moved-before').catch(() => null));
  out.after = total(await runFiles(counts.added, run.ctx.worktree_dir, 'suite-moved-after').catch(() => null));
  return out;
}

const list = (/** @type {string[]} */ files) => (files.length ? files.join(', ') : 'none');

// `run`: the engine (ctx.worktree_dir, wf.tests_paths, mock, suiteBase(), emitEvent()); `from`: the commit
// to compare with; runFiles(files, cwd, logName) → a suite output for those files alone
/** @param {any} run @param {{ id: string }} step @param {any} output @param {{ from: string, runFiles?: Function|null }} opts */
async function sameTestFiles(run, step, output, { from, runFiles = null }) {
  if (output?.status !== 'pass' || !run.ctx?.worktree_dir) return output;
  const counts = await testFileCounts(run.ctx.worktree_dir, from, run.wf?.tests_paths);
  if (!counts) return output;
  const problems = [];
  if (counts.before !== counts.after) problems.push(`the number of test files the suite runs (tests_paths) changed: ${counts.before} at ${String(counts.base_commit).slice(0, 8)}, ${counts.after} now (only before: ${list(counts.missing)}; only now: ${list(counts.added)})`);
  const lost = uncollected(output.file_counts, counts.added);
  if (lost?.length) problems.push(`the suite did not collect the moved test file(s) ${list(lost)}`);
  const tests = runFiles ? await movedTests(run, counts, runFiles) : null;
  if (tests?.before != null && tests.after != null && tests.before !== tests.after) problems.push(`the moved test files ran ${tests.before} test(s) at their old paths and ${tests.after} at their new paths`);
  const result = {
    ...output,
    test_files: { base_commit: counts.base_commit, before: counts.before, after: counts.after, missing: counts.missing, added: counts.added, not_collected: lost },
    ...(tests ? { moved_tests: tests } : {}),
  };
  if (!problems.length) return result;
  const message = `This move refactor lost tests: ${problems.join('; ')}.`;
  run.emitEvent('log', { level: 'warn', kind: 'suite_test_files', step_id: step.id, before: counts.before, after: counts.after, missing: counts.missing, added: counts.added, not_collected: lost, moved_tests: tests, message: `${step.id}: ${message}` });
  return { ...result, status: 'fail', message };
}

// runFiles for sameTestFiles: the step's `command` on `files` alone in `cwd` (the engine's runSuite, as a
// suite round runs: same environment and workers; no base check, nothing swept in a folder it may not own)
/** @param {any} run @param {string} command @param {number} round */
const filesRunner = (run, command, round) => (/** @type {string[]} */ files, /** @type {string} */ cwd, /** @type {string} */ logName) => run.machine.runSuite({
  command, cwd, runDir: run.runDir, round, files, logName: `${logName}-${round}`, base: null, mockResult: 'pass', sweep: false,
  env: { ...process.env, ...capabilities.agentEnv(null, null, { scripts: true }), ...(run.buildEnv || {}) },
  passthrough: run.envPassthrough(), testWorkers: run.workers?.suite, testsPaths: run.wf?.tests_paths, signal: run.abort?.signal,
  log: (/** @type {string} */ level, /** @type {string} */ message) => run.emitEvent('log', { level, message }),
});

// a suite step's round with its `same_test_files` template rendered: no commit (keep, change, any other
// workflow) leaves the output as it is
/** @param {any} run @param {any} step @param {any} output @param {string} command @param {number} round */
async function sameTestFilesStep(run, step, output, command, round) {
  const from = step.same_test_files ? render(String(step.same_test_files), run.ctx).trim() : '';
  return from ? sameTestFiles(run, step, output, { from, runFiles: filesRunner(run, command, round) }) : output;
}

module.exports = {
  filesRunner,
  sameTestFiles,
  sameTestFilesStep,
  uncollected,
};
