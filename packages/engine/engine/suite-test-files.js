// @ts-check
// Suite step of a `contract: move` refactor (#495): a green round fails when the branch has not the
// same number of test files (tests_paths) as where it left the base, with the paths only one side
// has. A moved file keeps its tests (the `edits_tests: paths` guard allows only import lines to
// change), so the same file count under tests_paths is the same tests, still found by the suite.
// No base ref: nothing to compare. Called by run/machine-steps.js (runSuiteStep).
const { testFileCounts } = require('./test-paths');

// `run`: the engine (ctx.worktree_dir, wf.tests_paths, baseRefs(), emitEvent()).
async function sameTestFiles(run, step, output) {
  if (output?.status !== 'pass' || !run.ctx?.worktree_dir) return output;
  const counts = await testFileCounts(run.ctx.worktree_dir, run.baseRefs(), run.wf?.tests_paths);
  if (!counts) return output;
  const test_files = { before: counts.before, after: counts.after, base_commit: counts.base_commit };
  if (counts.before === counts.after) return { ...output, test_files };
  const list = (files) => files.length ? files.join(', ') : 'none';
  const message = `This move refactor changed the number of test files the suite runs (tests_paths): ${counts.before} on the base, ${counts.after} now. Only on the base: ${list(counts.missing)}. Only on the branch: ${list(counts.added)}.`;
  run.emitEvent('log', { level: 'warn', kind: 'suite_test_files', step_id: step.id, before: counts.before, after: counts.after, missing: counts.missing, added: counts.added, message: `${step.id}: ${message}` });
  return { ...output, status: 'fail', test_files: { ...test_files, missing: counts.missing, added: counts.added }, message };
}

module.exports = {
  sameTestFiles,
};
