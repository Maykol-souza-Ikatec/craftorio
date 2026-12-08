// The facts of a gate's text (#438), one rule for the engine and the screens:
// - plain(s) → a line without its Markdown marks: links kept as their text, bold / italic marks and code ticks
//   taken out, one leading heading, quote or list mark taken out (issue refs like #186 and names like
//   test_command are kept). The engine's gate summaries (packages/engine/engine/gate-summary.js) use it too.
// - factsOf(text) → its non-empty lines, one fact each: list marks, numbering, quote and heading marks, the ✖ / ✔
//   status symbols and the Markdown marks out; code fences and rules (---, ***) dropped. The engine builds a
//   gate's Details with it (packages/engine/engine/run/gate-shape.js); the card (packages/ui-kit/gate-panel.js
//   gateShapeOf) for an older record that has no shape.
// Browser: window.GateFacts; Node: module.exports.
(function (root) {
  const plain = (s) => String(s ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)/, '');

  function factsOf(text) {
    return String(text ?? '').split(/\r?\n/)
      .filter((l) => !/^\s*(```.*|---+|\*\*\*+)\s*$/.test(l))
      .map((l) => plain(l.replace(/^\s*(?:[-*+]\s+|\d+\.\s+|>\s*|#{1,6}\s+)/, '')).replace(/[✖✔✓✗]\s*/g, '').trim())
      .filter(Boolean);
  }

  const api = {
    factsOf,
    plain,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GateFacts = api;
})(typeof window !== 'undefined' ? window : globalThis);
