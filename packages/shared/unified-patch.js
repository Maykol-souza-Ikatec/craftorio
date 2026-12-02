// @ts-check
// One file's unified patch → its hunks, each line numbered on the old and new side (#118, shared since #228):
// the diff viewer's model (packages/ui-kit/diff-viewer-model.js) draws them and the engine's PR files reader
// (packages/engine/domains/run/pull-files.js) maps them to the PRs screen's contract.
// parsePatch(patch) → { hunks: [{ header, section, oldStart, oldLines, newStart, newLines, lines: [{ type: ' ' | '-' | '+', text, oldNo, newNo }] }], binary }.
// CRLF lines lose their '\r'; "\ No newline at end of file" and the patch's trailing newline add no line.
// Browser: window.UnifiedPatch; Node: module.exports.
(function (root) {
  /** @typedef {{ type: string, text: string, oldNo: number | null, newNo: number | null }} PatchLine */
  /** @typedef {{ header: string, section: string, oldStart: number, oldLines: number, newStart: number, newLines: number, lines: PatchLine[] }} Hunk */

  /** @param {unknown} patch @returns {{ hunks: Hunk[], binary: boolean }} */
  function parsePatch(patch) {
    /** @type {Hunk[]} */
    const hunks = [];
    /** @type {Hunk | null} */
    let h = null;
    let o = 0;
    let n = 0;
    const text = String(patch || '');
    const binary = /^Binary files .* differ$/m.test(text) || /^GIT binary patch$/m.test(text);
    for (const raw of text.split('\n')) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
      if (m) {
        h = { header: line, section: m[5].trim(), oldStart: +m[1], oldLines: m[2] == null ? 1 : +m[2], newStart: +m[3], newLines: m[4] == null ? 1 : +m[4], lines: [] };
        hunks.push(h);
        o = h.oldStart;
        n = h.newStart;
        continue;
      }
      if (!h || line.startsWith('\\')) continue; // file header lines, "\ No newline at end of file"
      const t = line[0];
      if (t === ' ' || (t === undefined && raw === '')) {
        if (t === undefined && (o >= h.oldStart + h.oldLines && n >= h.newStart + h.newLines)) continue; // the patch's trailing newline
        h.lines.push({ type: ' ', text: line.slice(1), oldNo: o++, newNo: n++ });
      } else if (t === '-') h.lines.push({ type: '-', text: line.slice(1), oldNo: o++, newNo: null });
      else if (t === '+') h.lines.push({ type: '+', text: line.slice(1), oldNo: null, newNo: n++ });
    }
    return { hunks, binary };
  }

  const api = { parsePatch };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else /** @type {any} */ (root).UnifiedPatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
