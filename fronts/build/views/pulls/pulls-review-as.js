// @ts-check
// #317 The PRs screen's review verdicts (pulls-preview.js draftHtml): "Review as" Comment / Approve / Request changes,
// knowing which ones the signed-in account may give (pulls:detail's reviewAs: GitHub refuses Approve and Request
// changes on one's own pull request; on GitLab the project's approval rules say whether it may approve). A verdict it
// may not give is drawn disabled (data-testid pr-review-kind-<value>), with one line saying why (pr-review-own) and
// the PR's Merge one click away (pr-review-own-merge: the screen's pull-action, when the engine offers the merge;
// else pr-review-own-details: the Details, where what the merge needs is said). A refused review (pulls:submitReview's
// code own_approve | own_request_changes | refused) is a sentence in the app's language, the raw answer behind
// Details (pr-review-error-details).
// Uses app.js globals (esc). Browser: window.PullsReviewAs = { errorHtml, kindsHtml, refusalText }.

(() => {
  const CODES = ['own_approve', 'own_request_changes', 'refused'];

  // the line under the verdicts: why some are off, and the merge (or where to see what it needs)
  function whyHtml(p, L) {
    const merge = p.state === 'open' && p.mergeOptions?.merge
      ? `<button type="button" class="link-btn" data-testid="pr-review-own-merge" data-pp-act="pull-action" data-pull-action="merge" data-url="${esc(p.url)}" data-number="${esc(p.number)}">${esc(L('own_pull_merge'))}</button>`
      : `<button type="button" class="link-btn" data-testid="pr-review-own-details" data-pp-act="details">${esc(L('own_pull_details'))}</button>`;
    return `<p class="muted small pulls-own" data-testid="pr-review-own">${esc(L('own_pull'))} ${merge}</p>`;
  }

  /**
   * The verdicts' radios (and the line when one is off) → { html, kind: the chosen verdict, Comment when the one
   * chosen is off }.
   * @param {any} p the listed PR @param {any} d its detail (pulls-preview.js detailOf)
   * @param {{ L: (key: string, params?: any) => string, kind: string, noChanges: boolean }} ctx
   */
  function kindsHtml(p, d, { L, kind, noChanges }) {
    const as = d.reviewAs || {};
    /** @type {Record<string, boolean>} */
    const allowed = { comment: true, approve: as.approve !== false, request_changes: !noChanges && as.requestChanges !== false };
    // #230: no "request changes" on GitLab (the engine refuses it too): not drawn at all
    const list = [['comment', 'comment_label'], ['approve', 'approve'], ...(noChanges ? [] : [['request_changes', 'request_changes']])];
    const chosen = allowed[kind] ? kind : 'comment';
    /** @param {string[]} pick [value, catalog key] */
    const radio = ([v, key]) => `<label class="pulls-kind-pick${allowed[v] ? '' : ' off'}"><input type="radio" name="pp-review-kind" value="${v}" data-pp-kind data-testid="pr-review-kind-${v}"${chosen === v ? ' checked' : ''}${allowed[v] ? '' : ' disabled'}> ${esc(L(key))}</label>`;
    return { kind: chosen, html: list.map(radio).join('') + (list.some(([v]) => !allowed[v]) ? whyHtml(p, L) : '') };
  }

  // a failed review's answer → its sentence: a known refusal worded in the app's language, else the engine's error
  const refusalText = (r, L) => (CODES.includes(r?.code) ? L(`review_refused.${r.code}`, { reason: r.reason || '' }) : r?.error || null);

  // the review's refusal (role alert) and, when the engine gave it, the raw answer behind Details
  function errorHtml(error, details, L) {
    if (!error) return '';
    const more = details ? `<details class="pulls-error-details" data-testid="pr-review-error-details"><summary>${esc(L('review_error_details'))}</summary><pre class="mono small">${esc(details)}</pre></details>` : '';
    return `<p class="pulls-error" role="alert" data-testid="pr-review-error">${esc(error)}</p>${more}`;
  }

  window.PullsReviewAs = { errorHtml, kindsHtml, refusalText };
})();
