// @ts-check
// The issues a pull/merge request refers to: one rule for the backlog (domains/backlog/backlog.js, the issues with work
// in flight) and the PR review's template check (engine/pr-review.js, #421). Pure, dual-load (Node + <script>).
//   CLOSING                                  a closing keyword and the "#n" it names ("Fixes #12", "Closes #3 and #4")
//   CLOSES                                   the same with only the keywords every platform closes an issue with
//       (close, fix, resolve: GitHub has no "implements", #467)
//   referencedIssues({ title, body, closing }, issuesUrl)  the issue numbers, sorted: GitHub's closing references,
//       a closing keyword or a link to the issue in the body, a "#12" in the title
//   closedIssues(text)                       the issue numbers, sorted, a text closes on every platform (CLOSES)
(function (root) {
  const KEYWORDS = 'close[sd]?|fix(?:e[sd])?|resolve[sd]?';
  const closingRe = (/** @type {string} */ keywords) => new RegExp(`\\b(?:${keywords})\\b[:\\s]+((?:[^\\s#]*#\\d+[,\\s]*(?:and\\s+)?)+)`, 'gi');
  const CLOSING = closingRe(`${KEYWORDS}|implement(?:s|ed)?`);
  const CLOSES = closingRe(KEYWORDS);

  /** @param {string} text @param {RegExp} re @param {Set<number>} found */
  function addClosing(text, re, found) {
    for (const m of String(text).matchAll(re)) {
      for (const r of m[1].matchAll(/(?:^|[\s,])#(\d+)(?!\d)/g)) found.add(Number(r[1]));
    }
    return found;
  }

  /**
   * The issue numbers a PR/MR refers to. `issuesUrl` is the repository's issue URL prefix
   * (https://github.com/o/r/issues/ or https://gitlab.com/g/r/-/issues/).
   * @param {{ title?: string, body?: string, closing?: number[] }} pr
   * @param {string} [issuesUrl]
   * @returns {number[]}
   */
  function referencedIssues({ title = '', body = '', closing = [] }, issuesUrl) {
    const found = new Set(closing);
    for (const m of String(title).matchAll(/(?:^|[^\w/&!])#(\d+)(?!\d)/g)) found.add(Number(m[1]));
    addClosing(body, CLOSING, found);
    if (issuesUrl) {
      const esc = issuesUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const m of `${title}\n${body}`.matchAll(new RegExp(`${esc}(\\d+)(?!\\d)`, 'gi'))) found.add(Number(m[1]));
    }
    return [...found].sort((a, b) => a - b);
  }

  /** @param {string} text @returns {number[]} */
  const closedIssues = (text) => [...addClosing(String(text || ''), CLOSES, new Set())].sort((a, b) => a - b);

  const api = {
    CLOSES,
    CLOSING,
    closedIssues,
    referencedIssues,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IssueRefs = api;
})(/** @type {{ IssueRefs?: object }} */ (typeof window !== 'undefined' ? window : globalThis));
