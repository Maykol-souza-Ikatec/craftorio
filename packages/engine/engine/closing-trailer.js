// @ts-check
// #467: the engine, not an agent, makes sure a run's commits close its issues before they land. GitHub/GitLab close
// an issue on the push of the base only when a pushed commit carries a closing keyword; the agent was asked for the
// line and the history cleanup (#425) may squash it away. worktree.js mergeLocally calls ensureClosingTrailer after
// its rebase, right before the base moves.
//   closingIssues(message)                 the issues a commit message or a PR/MR description closes (the keywords every
//       platform honours, shared/issue-refs.js closedIssues: "Implements #n" closes nothing on GitHub)
//   withClosingLines(message, issues)      the message with one `Closes #<n>` line per issue: in its footer paragraph
//       (before the `*-by:` signatures, so Co-Authored-By stays last), else in a new paragraph
//   ensureClosingTrailer({ dir, base, issues, root? })  → the numbers added: when no commit of base..HEAD closes one of
//       `issues`, the last commit's message gets their lines (an amend, never an empty commit); [] when every issue
//       is closed already, when there are none, or when nothing is ahead of the base. Idempotent.

'use strict';

const { closedIssues } = require('@craftorio/shared/issue-refs');
const { git, identityArgs } = require('./git-exec');

/** @param {string} message @returns {number[]} */
const closingIssues = (message) => closedIssues(message);

/** @param {any} issues @returns {number[]} positive integers, once each, sorted */
const issueList = (issues) => [...new Set([].concat(issues ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);

// a footer line: a git trailer ("Co-Authored-By: x"), BREAKING CHANGE, or a reference ("Closes #3", "Refs #4")
const FOOTER = /^(?:[A-Za-z][\w-]*: \S|BREAKING CHANGE: |[A-Za-z][\w-]* #\d)/;
const SIGNATURE = /^[A-Za-z][\w-]*-by: /i;

/** @param {string} message @param {number[]} issues @returns {string} */
function withClosingLines(message, issues) {
  const lines = issueList(issues).map((n) => `Closes #${n}`);
  const text = String(message || '').replace(/\r\n/g, '\n').trimEnd();
  if (!lines.length) return `${text}\n`;
  const cut = text.lastIndexOf('\n\n');
  const footer = cut < 0 ? null : text.slice(cut + 2).split('\n');
  if (!footer || !footer.every((l) => FOOTER.test(l))) return `${text}\n\n${lines.join('\n')}\n`;
  const at = footer.findIndex((l) => SIGNATURE.test(l));
  footer.splice(at < 0 ? footer.length : at, 0, ...lines);
  return `${text.slice(0, cut)}\n\n${footer.join('\n')}\n`;
}

/**
 * @param {{ dir: string, base: string, issues?: any, root?: string }} o
 * @returns {Promise<number[]>}
 */
async function ensureClosingTrailer({ dir, base, issues, root = dir }) {
  const wanted = issueList(issues);
  if (!wanted.length) return [];
  const log = await git(['log', '--format=%B%x1e', `${base}..HEAD`], dir);
  const messages = String(log).split('\x1e').map((m) => m.trim()).filter(Boolean);
  if (!messages.length) return [];
  const closed = new Set(messages.flatMap(closingIssues));
  const missing = wanted.filter((n) => !closed.has(n));
  if (!missing.length) return [];
  const last = await git(['log', '-1', '--format=%B', 'HEAD'], dir);
  // only the message changes (author and tree kept); no hook runs again, '#' lines are kept as written
  await git([...(await identityArgs(root)), 'commit', '--amend', '--no-verify', '--allow-empty', '--cleanup=whitespace', '-m', withClosingLines(last, missing)], dir);
  return missing;
}

module.exports = {
  closingIssues,
  ensureClosingTrailer,
  issueList,
  withClosingLines,
};
