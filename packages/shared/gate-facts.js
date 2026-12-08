// The facts of a gate's text (#438), one rule for the engine and the screens:
// - plain(s) → a line without its Markdown marks: links kept as their text, bold / italic marks and code ticks
//   taken out, one leading heading, quote or list mark taken out (issue refs like #186 and names like
//   test_command are kept). The engine's gate summaries (packages/engine/engine/gate-summary.js) use it too.
// - factsOf(text) → its non-empty lines, one fact each: list marks, numbering, quote and heading marks, the ✖ / ✔
//   status symbols and the Markdown marks out; code fences and rules (---, ***) dropped. The engine builds a
//   gate's Details with it (packages/engine/engine/run/gate-shape.js); the card (packages/ui-kit/gate-panel.js
//   gateShapeOf) for an older record that has no shape.
// Browser: window.GateFacts; Node: module.exports.
// - gateStatusOf({ id, kind, by, dependencies, raw, diagnosed }) → the gate's status, its card's border colour:
//   attention (a decision only the owner takes: an agent's question, new dependencies, `kind: decision`), failed
//   (an escalation, an engine gate, a supervisor diagnosis), else from the step's id: failed, attention, ready
//   (a change to approve) or waiting. The engine records it (run/gates.js gateStatus); the card guesses an older
//   record's with it (packages/ui-kit/gate-panel.js gateStatusClass).
(function (root) {
  // bold marks only as a pair around text (start/space/punctuation on both sides): `__init__.py` and
  // `src/__tests__/a.js` keep theirs
  const EMPHASIS = /(^|[\s([{"',;:!?])(\*\*|__)(?=\S)(.+?)(?<=\S)\2(?=$|[\s)\]}"',;:!?]|[.](?:\s|$))/g;
  const plain = (s) => String(s ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(EMPHASIS, '$1$3').replace(/`/g, '').replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)/, '');

  function gateStatusOf({ id, kind, by, dependencies, raw, diagnosed } = {}) {
    if (by === 'agent' || kind === 'decision' || dependencies) return 'attention';
    if (raw || kind === 'escalation' || diagnosed) return 'failed';
    const step = String(id || '');
    if (/fail|blocked|error|conflict|stuck|limit|closed/.test(step)) return 'failed';
    if (/secret|major|unproven|rotation|history|left_out|not_done|breaking/.test(step)) return 'attention';
    if (/check|review|approv|validate|ship|accept|soak|sync|merge|release|fixes|scope/.test(step)) return 'ready';
    return 'waiting';
  }

  function factsOf(text) {
    return String(text ?? '').split(/\r?\n/)
      .filter((l) => !/^\s*(```.*|---+|\*\*\*+)\s*$/.test(l))
      .map((l) => plain(l.replace(/^\s*(?:[-*+]\s+|\d+\.\s+|>\s*|#{1,6}\s+)/, '')).replace(/[✖✔✓✗]\s*/g, '').trim())
      .filter(Boolean);
  }

  const api = {
    factsOf,
    gateStatusOf,
    plain,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GateFacts = api;
})(typeof window !== 'undefined' ? window : globalThis);
