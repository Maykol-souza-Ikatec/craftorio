// @ts-check
// The issues a pull/merge request refers to: one rule for the backlog (domains/backlog/backlog.js, the issues with work
// in flight) and the PR review's template check (engine/pr-review.js, #421). Pure, dual-load (Node + <script>).
//   CLOSING                                  a closing keyword and the "#n" it names ("Fixes #12", "Closes #3 and #4")
//   referencedIssues({ title, body, closing }, issuesUrl)  the issue numbers, sorted: GitHub's closing references,
//       a closing keyword or a link to the issue in the body, a "#12" in the title
(function (root) {
  const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|implement(?:s|ed)?)\b[:\s]+((?:[^\s#]*#\d+[,\s]*(?:and\s+)?)+)/gi;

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
    for (const m of String(body).matchAll(CLOSING)) {
      for (const r of m[1].matchAll(/(?:^|[\s,])#(\d+)(?!\d)/g)) found.add(Number(r[1]));
    }
    if (issuesUrl) {
      const esc = issuesUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const m of `${title}\n${body}`.matchAll(new RegExp(`${esc}(\\d+)(?!\\d)`, 'gi'))) found.add(Number(m[1]));
    }
    return [...found].sort((a, b) => a - b);
  }

  const api = {
    CLOSING,
    referencedIssues,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IssueRefs = api;
})(/** @type {{ IssueRefs?: object }} */ (typeof window !== 'undefined' ? window : globalThis));
