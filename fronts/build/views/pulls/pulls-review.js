// @ts-check
// #421: Craftorio's review of a pull request a person opened (engine/pr-review.js, service/areas/pr-review.js), on the
// PRs screen: the selected PR's pane and its Details (pulls-preview.js) draw html(p) from the list item's
// `craftorioReview` ({ status: approved | changes_requested | commented (the platform took it only as a comment) |
// running | failed, score, threshold, costUsd, budgetUsd });
// nothing for a PR Craftorio did not review (a run's PR has none). The status is a badge, the score against the owner's
// threshold and the cost against the review's budget are short mono figures.
// Uses app.js globals (esc, t) and usage-widget.js fmtUsd.
// Browser: window.PullsCraftorioReview = { html }.

(() => {
  const TONE = { approved: 'ok', changes_requested: 'warn', commented: 'idle', running: 'run', failed: 'bad' };
  const L = (key, params) => t(`pulls_preview.craftorio_review.${key}`, params);
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? String(Number(v)) : '—');

  function html(p) {
    const r = p?.craftorioReview;
    if (!r || typeof r !== 'object') return '';
    const status = TONE[r.status] ? r.status : 'running';
    const score = r.score == null ? '' : `<span class="mono">${esc(L('score', { score: num(r.score), threshold: num(r.threshold) }))}</span>`;
    const cost = r.budgetUsd == null && r.costUsd == null ? '' : `<span class="mono muted">${esc(L('cost', { cost: fmtUsd(r.costUsd), budget: fmtUsd(r.budgetUsd) }))}</span>`;
    return `<section class="pulls-craftorio-review" data-testid="pull-craftorio-review" aria-label="${esc(L('label'))}" title="${esc(L('title'))}">
      <span class="pulls-label">${esc(L('label'))}</span>
      <div class="pulls-btns"><span class="pulls-pill pulls-tone-${TONE[status]}" data-status="${esc(status)}">${esc(L(`status.${status}`))}</span>${score}${cost}</div>
    </section>`;
  }

  window.PullsCraftorioReview = { html };
})();
