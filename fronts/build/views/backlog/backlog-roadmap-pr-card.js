// Backlog › Roadmap: the PR monitor's card of an item whose run waits for its PR's merge (#809), used by
// backlog-roadmap.js (statusHtml, next to the PR's link). The item's `pr` is the service's (roadmap.js
// mergeGateOf: the monitor's last read, run-pr.js fetchPrMonitor's shape plus checkedAt / error); its five
// lines come from packages/shared/pr-card.js (CI, Review, Conflicts, Comments, Result): since the card redesign
// (2026-11-28) the Result as a band in the state's colour and the others as tiles, and the time of the last read.
// Nothing when the PR was never read by the monitor.
// Test ids: roadmap-item-pr-card, pr-card-line (data-line ci | review | conflicts | comments | result); #810:
// pr-merge, pr-merge-admin, pr-close, pr-merge-blocked, pr-merge-error (the item's `pr.mergeOptions`, `pr.mergeError`);
// pr-open-link ("Open on GitHub / GitLab").
// Uses app.js globals (esc, t), PrCard and TimeZone.
(() => {
  const timeOf = (iso) => (iso && window.TimeZone ? TimeZone.formatTime(iso, TimeZone.current()) : iso || '');

  function html(x) {
    const pr = x?.pr;
    const fork = x?.effectiveMode === 'fork' || x?.inputs?.mode === 'fork' || !!pr?.fork;
    const lines = pr && window.PrCard ? PrCard.lines(pr, { fork }) : [];
    if (!lines.length) return '';
    const at = pr.checkedAt ? t('pr_card.checked_at', { time: timeOf(pr.checkedAt) }) : '';
    const error = pr.error ? `<div class="small warn-text" role="status">${esc(t('pr_card.read_failed', { error: pr.error, time: timeOf(pr.checkedAt) || '—' }))}</div>` : '';
    // #810: Merge / Merge ignoring protection / Close (pr-monitor-card.js handles the click: the merge happens in this
    // card, the Roadmap stays), what blocks the merge (in the band) and the last failed merge's or close's message
    const v = PrCard.verdict(pr, { fork, state: pr.state });
    const body = PrCard.bodyHtml(lines, v, { testid: () => 'pr-card-line', blocked: PrCard.blocked(pr), url: pr.url });
    const actions = v.ended ? '' : PrCard.actionsHtml({ buttons: PrCard.buttons(pr.mergeOptions, { fork, state: pr.state }), mergeError: pr.mergeError || null, closeError: pr.closeError || null, url: pr.url }, { runId: x.runId || '' });
    const head = at ? `<div class="pr-monitor-head"><span class="pr-monitor-at muted small">${esc(at)}</span></div>` : '';
    return `<div class="pr-monitor rm-pr-card small" data-testid="roadmap-item-pr-card" title="${esc(at)}">${head}${body}${error}${actions}</div>`;
  }

  window.RoadmapPrCard = { html };
})();
