// @ts-check
// #467: the platform issues a run closes when its work lands (a plain function: the push_base tests run
// runPushBaseStep on a run without the WorkflowRun methods).
//   runClosingIssues({ issues, inputs, vars }, { staysOpen? })  → issue numbers, sorted: the run's issue refs that
//       have a platform URL (never a local issue, #207) and the issue URLs of inputs.issue / inputs.issues; [] when the
//       run keeps its issue open (vars.issue_stays_open, revert.yaml: the reverted issue was reopened) or
//       `staysOpen` (the same variable set by the transition being taken, applied only after its merge).
// Read by the local merge (transitions.js mergeWorktreeLocally → worktree.js mergeLocally's `issues`), the safety
// net after the push (machine-steps.js runPushBaseStep) and the PR/MR description (history-guard.js ensureRunPrCloses
// → pr-closing.js).

'use strict';

// an issue's URL: GitHub …/issues/<n>, GitLab …/-/issues/<n>
const ISSUE_URL = /\/issues\/(\d+)\/?(?:[?#].*)?$/;

/** @param {any} ref @returns {number | null} */
function urlNumber(ref) {
  const url = ref && typeof ref === 'object' ? ref.url : ref;
  const m = ISSUE_URL.exec(String(url || '').trim());
  return m ? Number(m[1]) : null;
}

/**
 * @param {{ issues?: any, inputs?: any, vars?: any }} run
 * @param {{ staysOpen?: any }} [o]
 * @returns {number[]}
 */
function runClosingIssues({ issues, inputs, vars } = {}, { staysOpen = null } = {}) {
  if (vars?.issue_stays_open || staysOpen) return [];
  const listed = Array.isArray(inputs?.issues) ? inputs.issues : String(inputs?.issues || '').split(/\s+/);
  const refs = [...(Array.isArray(issues) ? issues : []), inputs?.issue, ...listed];
  return [...new Set(refs.map(urlNumber).filter((n) => n && n > 0))].sort((a, b) => Number(a) - Number(b)).map(Number);
}

module.exports = {
  runClosingIssues,
};
