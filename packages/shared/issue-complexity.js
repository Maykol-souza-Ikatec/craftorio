// @ts-check
// An issue's complexity (#147, from packages/engine/domains/roadmap/live-roadmap.js and
// packages/engine/domains/usage/cost-estimate.js): `complexityOf(issue)` reads its `complexity:n` label (a
// string or `{ name }`; null without one); `complexityOfIssues(issues)` sums a list's, DEFAULT_COMPLEXITY
// (3) for each issue without a label and for an empty list. One rule for the roadmap's estimates and
// the run's context allowance (packages/engine/engine/run/costs.js contextAllowanceOf). Pure.
// Browser: window.IssueComplexity; Node: module.exports.
(function (root) {
  const COMPLEXITY = /^complexity\s*[:=/-]?\s*(\d+)/i;
  const DEFAULT_COMPLEXITY = 3;
  /** @param {any} l */
  const labelName = (l) => String(l?.name ?? l);

  /** An issue's `complexity:n` label (null when it has none). @param {any} issue @returns {number | null} */
  function complexityOf(issue) {
    for (const l of issue?.labels || []) {
      const m = labelName(l).match(COMPLEXITY);
      if (m) return Number(m[1]);
    }
    return null;
  }

  /** The complexity of a list of issues (labels), DEFAULT_COMPLEXITY for each issue without one. @param {any[] | null | undefined} issues @returns {number} */
  function complexityOfIssues(issues) {
    const list = issues || [];
    return list.length ? list.reduce((a, i) => a + (complexityOf(i) ?? DEFAULT_COMPLEXITY), 0) : DEFAULT_COMPLEXITY;
  }

  const api = {
    complexityOf,
    complexityOfIssues,
    DEFAULT_COMPLEXITY,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IssueComplexity = api;
})(typeof window !== 'undefined' ? window : globalThis);
