// @ts-check
// The code review's security gate (#203, skills/security-review) on the engine side. The rule (which findings block,
// which are notes, which reviewers and rounds carry them) lives in packages/shared/security-review.js, shared with the
// Run screen; this file adds the texts the workflows render through the template filters of engine/run/templates.js
// (`security_notes_review` for the next review round, `security_notes_pr` for the PR/MR body, `security_notes_summary`
// for the run's `security_notes` output), so the six review prompts and the two PR prompts say it in one place.
// Never a secret's value: a note carries its CWE, file:line and fix, never what the reviewer quoted.

'use strict';

const rule = require('@craftorio/shared/security-review');

const where = (n) => `${n.file || ''}${n.line ? `:${n.line}` : ''}`;

/** The next review round's text: the notes of the earlier rounds, not raised again; '' before any note. */
function reviewPrompt(steps) {
  const notes = rule.reviewNotes(steps);
  if (!notes.length) return '';
  return ['Security notes of the earlier review rounds (non-blocking, already carried to the run summary',
    'and the PR body): do not raise them again in `security_findings`. A blocking security finding',
    'the last round did not resolve is raised again.',
    ...notes.map((n) => `- ${n.cwe || ''} (${n.severity || ''}) ${where(n)}`)].join('\n');
}

/** The PR/MR body's "Security notes" instruction, with one line per note; '' without a note. */
function prBody(steps) {
  const notes = rule.reviewNotes(steps);
  if (!notes.length) return '';
  return ['Add a "Security notes" section to the PR/MR body: the code review\'s non-blocking security findings, one line each (they do not block the merge; never a secret\'s value). In a public repository (`gh repo view --json visibility`, `glab repo view`) write only how many there are per severity: the details stay private (#158).',
    ...notes.map((n) => `- ${n.cwe || ''} (${n.severity || ''}, ${n.confidence || ''} confidence) ${where(n)}: ${n.fix || ''}`)].join('\n');
}

/** The run's `security_notes` output: "Security notes:" and one line per note; '' without a note. */
function summary(steps) {
  const notes = rule.reviewNotes(steps);
  if (!notes.length) return '';
  return ['Security notes:', ...notes.map((n) => `- ${n.cwe || ''} (${n.severity || ''}, ${n.confidence || ''} confidence) ${where(n)}: ${n.fix || ''}`)].join('\n');
}

module.exports = {
  blockers: rule.blockers,
  isBlocker: rule.isBlocker,
  notes: rule.notes,
  outputFindings: rule.outputFindings,
  prBody,
  reviewFindings: rule.reviewFindings,
  reviewNotes: rule.reviewNotes,
  reviewPrompt,
  summary,
};
