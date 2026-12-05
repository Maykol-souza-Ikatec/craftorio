// @ts-check
// #282: the format-only proof of the Style workflow (run/format-check-step.js runs it on the run's diff). A
// style run must change formatting only: a diff that alters what the code does is a refactor, and the run
// stops with the reason. A pure rule: no git, no model.
//   formatOnly(changes) → { status: 'pass'|'fail', reason, files }
//     changes: [{ file, before, after }], the text at the base and after the formatter (`before: null` an
//     added file, `after: null` a deleted one: both fail, a formatter neither adds nor deletes files)
//     JavaScript and TypeScript (code-complexity's `measures`): both texts parsed (code-complexity's `parse`)
//     and the trees compared without positions and raw text (quotes, semicolons, trailing commas and line
//     breaks never reach the tree); `after` that no longer parses fails; `before` that never parsed falls
//     back to the text rule. Any other file: the same text once line endings, repeated blanks, blanks at
//     the line ends and empty lines are ignored.
//     fail: `files` the files whose change is more than formatting (in input order), `reason` names them
'use strict';

const { measures, parse } = require('@craftorio/shared/code-complexity');

// what a formatter may change in a parsed tree: positions and the raw text of literals
const POSITION_KEYS = new Set(['end', 'loc', 'range', 'raw', 'start']);

// the parsed tree, as JSON without the keys a formatter may change; null when the text does not parse
function tree(code, file) {
  try {
    return JSON.stringify(parse(code, file), (key, value) => {
      if (POSITION_KEYS.has(key)) return undefined;
      return typeof value === 'bigint' ? `${value}n` : value;
    });
  } catch {
    return null;
  }
}

// the text without what a formatter may change in a file that is not code
const normalized = (text) => String(text).replace(/\r\n?/g, '\n').split('\n')
  .map((line) => line.replace(/[ \t]+/g, ' ').trim())
  .filter(Boolean)
  .join('\n');

// whether one file's change is formatting only
function sameCode({ file, before, after }) {
  if (before == null || after == null) return false;
  if (measures(file)) {
    const next = tree(after, file);
    if (next == null) return false;
    const prev = tree(before, file);
    if (prev != null) return prev === next;
  }
  return normalized(before) === normalized(after);
}

/**
 * @param {{ file: string, before: string|null, after: string|null }[]} changes
 * @returns {{ status: 'pass'|'fail', reason: string, files: string[] }}
 */
function formatOnly(changes) {
  const files = (changes || []).filter((change) => !sameCode(change)).map((change) => change.file);
  if (!files.length) return { status: 'pass', reason: '', files };
  return {
    status: 'fail',
    reason: `${files.join(', ')} ${files.length === 1 ? 'changes' : 'change'} more than formatting: a logic change is a refactor, not a style change`,
    files,
  };
}

module.exports = {
  formatOnly,
};
