// @ts-check
// The code review's security gate (#203, skills/security-review): which of the reviewers' `security_findings`
// send the run back and which are only "Security notes". One rule for both sides: the engine (review-gate.js, the
// template filters of engine/run/templates.js, the Security tab's applyReview) and the Run screen's summary
// (fronts/build/views/run/run-security-notes.js).
// - a finding blocks only when its severity is critical or high, its confidence is high and it carries a concrete
//   exploit scenario; everything else never blocks;
// - a review output's findings: the fan-out's `results.reviewer` and `results.second_reviewer` (review multi_model,
//   #630), or a flat step's `security_findings` (fix, security, refactor's `review`);
// - the blockers come from the last review round only (a blocker the fix round resolved is gone); the notes add up
//   over every round, one per CWE + file + line, so a note the next round does not raise again (no repeated rounds)
//   still reaches the PR body and the run summary; a note that is a blocker of the last round is not a note.
// Browser: window.SecurityReview; Node: module.exports.
(function (root) {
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

  // the fan-out's reviewers that may carry `security_findings`
  const REVIEWERS = [
    'reviewer',
    'second_reviewer',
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

  /** The same finding across rounds: its CWE, file and line. */
  const findingKey = (f) => [String(f?.cwe || '').trim(), String(f?.file || '').trim(), f?.line ?? ''].join('\n');

  /** A review output's security findings: every reviewer of a fan-out, or a flat step's ([] for none). */
  function outputFindings(output) {
    if (!output || typeof output !== 'object') return [];
    const results = output.results && typeof output.results === 'object' ? output.results : null;
    if (results && REVIEWERS.some((r) => results[r])) return REVIEWERS.flatMap((r) => list(results[r]?.security_findings));
    return list(output.security_findings);
  }

  /** The review outputs of a run, oldest first, from the engine's `steps` (`outputs`, or `output` alone). */
  function reviewOutputs(steps) {
    for (const id of REVIEW_STEPS) {
      const s = steps?.[id];
      if (!s?.output || typeof s.output !== 'object') continue;
      const all = Array.isArray(s.outputs) && s.outputs.length ? s.outputs : [s.output];
      return all.filter((o) => o && typeof o === 'object');
    }
    return [];
  }

  /** The last review round's security findings ([] before a review answered): its blockers send the run back. */
  function reviewFindings(steps) {
    const all = reviewOutputs(steps);
    return all.length ? outputFindings(all[all.length - 1]) : [];
  }

  /**
   * The Security notes of every review round (`outputs`: the review outputs, oldest first), one per CWE + file +
   * line (the latest wording wins), without the last round's blockers.
   */
  function roundsNotes(outputs) {
    const rounds = list(outputs);
    const last = rounds.length ? outputFindings(rounds[rounds.length - 1]) : [];
    const blocking = new Set(blockers(last).map(findingKey));
    const byKey = new Map();
    for (const o of rounds) {
      for (const n of notes(outputFindings(o))) {
        const key = findingKey(n);
        if (blocking.has(key)) continue;
        byKey.delete(key);
        byKey.set(key, n);
      }
    }
    return [...byKey.values()];
  }

  /** The run's Security notes from the engine's `steps` (every round of its review step). */
  const reviewNotes = (steps) => roundsNotes(reviewOutputs(steps));

  const api = {
    REVIEW_STEPS,
    blockers,
    findingKey,
    isBlocker,
    notes,
    outputFindings,
    reviewFindings,
    reviewNotes,
    roundsNotes,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SecurityReview = api;
})(typeof window !== 'undefined' ? window : globalThis);
