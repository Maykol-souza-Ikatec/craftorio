// @ts-check
// The security module's template filters (moved out of engine/run/templates.js, #177): the run's templates get them
// from the composition (packages/engine/domains/run/run-filters.js), never by requiring this module.
// - `version_major` (#167): the major of a version, to compare two versions of a package: security-parsers' majorOf,
//   the rule that decides a finding's `major` ("5.0.2" → "5", "0.7.0" → "0.7"). Only an empty value takes the
//   fallback's major; a value that does not start with a version gives '', so a `when:` comparing majors never
//   matches it.
//     when: "vars.major_taken and (steps.try_major.output.version | version_major(inputs.fixed_version)) == vars.major_taken"
// - `dependency_findings`, `dependency_review`, `dependency_lines`, `dependency_advice` (#166, dependency-guard.js):
//   a `type: dependency_check` step's output: the malicious packages for the developer, the new and changed
//   packages with the checks' results for the code review and the gate (one line per package); '' when the step did
//   not run. Never a value. dependency_advice: the gate's recommendation, 'warnings' | 'no_reason' | 'clean' (#438).
//     {{ steps.dependency_check.output | dependency_findings }}   {{ steps.dependency_check.output | dependency_review }}
// - `security_blockers`, `security_notes`, `review_security_findings`, `review_security_notes`, `security_notes_review`,
//   `security_notes_pr`, `security_notes_summary` (#203): the review's security findings split by the gate rule
//   (review-gate.js): the blockers send the run back like a changes-requested review, the notes never block (the
//   next review round, the PR body, the run summary); `review_security_findings` reads the last round of the run's
//   review step (its blockers), `review_security_notes` the notes of every round. [] for none. The
//   `security_notes_*` filters give the texts ('' without a note): the next review round's, the PR/MR body's and
//   the run summary's.
//     when: "(output.security_findings or []) | security_blockers | length"
//     {% set blockers = steps | review_security_findings | security_blockers %}   {{ steps | security_notes_pr }}

'use strict';

const dependencyGuard = require('./dependency-guard');
const { majorOf } = require('./security-parsers');
const reviewGate = require('./review-gate');

/** @type {Record<string, (...args: any[]) => any>} */
const filters = {
  version_major: (v, fallback = '') => majorOf(String(v ?? '').trim() ? v : fallback),
  dependency_advice: (output) => dependencyGuard.gateAdvice(output),
  dependency_findings: (output) => dependencyGuard.findingsPrompt(output),
  dependency_review: (output) => dependencyGuard.reviewPrompt(output),
  dependency_lines: (output) => dependencyGuard.gateLines(output),
  security_blockers: (findings) => reviewGate.blockers(findings),
  security_notes: (findings) => reviewGate.notes(findings),
  review_security_findings: (steps) => reviewGate.reviewFindings(steps),
  review_security_notes: (steps) => reviewGate.reviewNotes(steps),
  security_notes_review: (steps) => reviewGate.reviewPrompt(steps),
  security_notes_pr: (steps) => reviewGate.prBody(steps),
  security_notes_summary: (steps) => reviewGate.summary(steps),
};

module.exports = {
  filters,
};
