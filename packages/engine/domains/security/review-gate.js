// @ts-check
// The code review's security gate (#203, skills/security-review): which of the reviewer's `security_findings`
// send the run back and which are only "Security notes". One rule, used by the template filters
// (`security_blockers`, `security_notes`, `review_security_findings` in engine/run/templates.js, read by the
// workflows' review transitions, prompts and PR body) and by the Security tab (security-findings.js applyReview):
// a finding blocks only when its severity is critical or high, its confidence is high and it carries a concrete
// exploit scenario; everything else never blocks.

'use strict';

const BLOCKING_SEVERITIES = [
  'critical',
  'high',
];

// The review steps that may carry `security_findings`: `code_review` (feature, fix, security, the heroes) and
// `review` (refactor.yaml), the first one a run has.
const REVIEW_STEPS = [
  'code_review',
  'review',
];

const list = (findings) => (Array.isArray(findings) ? findings.filter((f) => f && typeof f === 'object') : []);

/** @param {any} f */
function isBlocker(f) {
  return !!f && BLOCKING_SEVERITIES.includes(String(f.severity || '').toLowerCase())
    && String(f.confidence || '').toLowerCase() === 'high'
    && String(f.exploit ?? '').trim() !== '';
}

/** The findings that send the run back ([] for a missing list). */
const blockers = (findings) => list(findings).filter(isBlocker);
/** Every other finding: the non-blocking Security notes ([] for a missing list). */
const notes = (findings) => list(findings).filter((f) => !isBlocker(f));

/** A review output's security findings: multi-agent (`results.reviewer`) or flat (code_review, refactor's review). */
function outputFindings(output) {
  if (!output || typeof output !== 'object') return [];
  return list(output.results?.reviewer?.security_findings ?? output.security_findings);
}

/** The run's review step's security findings, from its `steps` ([] before a review answered). */
function reviewFindings(steps) {
  for (const id of REVIEW_STEPS) {
    const output = steps?.[id]?.output;
    if (output && typeof output === 'object') return outputFindings(output);
  }
  return [];
}

module.exports = {
  blockers,
  isBlocker,
  notes,
  outputFindings,
  reviewFindings,
};
