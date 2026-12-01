// @ts-check
// #197 A fork's line, for the Projects screen's card (fronts/build/views/projects/projects.js) and the project
// page (fronts/analyser/views/project/project.js): how far its base is behind (and ahead of) the original, from
// the upstream facts the service adds to a fork's record (packages/engine/service/upstream-facts.js:
// upstreamBehind, upstreamAhead, upstreamBase, runInProgress; the page's record also syncEstimate), with Sync with
// the original (data-testid="project-sync-fork").
// - blockReason(p): why Sync with the original cannot start ('' when it can): nothing to bring in, or a run of
//   the project in progress (running, waiting at a gate or paused: the record's runInProgress).
// - statusLine(p, { button, estimate }): the line's markup (data-testid="project-upstream-status"), '' for a
//   project that is not a fork or whose facts are unknown; `button` the button's extra attributes (an id or a
//   data-act), disabled with the reason in its title; `estimate` adds the sync's estimate from the project's
//   past syncs (data-testid="project-sync-fork-estimate").
// Browser: window.ForkSync; Node: module.exports.
(function (root) {
  const t = (...a) => (typeof module === 'object' && module.exports ? require('@craftorio/shared/i18n') : root.I18n)?.t(...a) ?? a[0];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const hasFacts = (p) => !!p?.fork && typeof p.upstreamBehind === 'number';

  function blockReason(p) {
    if (!p?.upstreamBehind) return t('project.sync_fork_not_behind');
    if (p.runInProgress) return t('project.sync_fork_run_in_progress');
    return '';
  }

  function estimateText(est) {
    if (!est?.basis) return t('project.sync_fork_no_estimate');
    return t('project.sync_fork_estimate', { count: est.basis, cost: Number(est.costUsd || 0).toFixed(2), minutes: est.minutes ?? '?' });
  }

  function statusLine(p, { button = '', estimate = false } = {}) {
    if (!hasFacts(p)) return '';
    const behind = p.upstreamBehind;
    const parts = [behind ? t('project.upstream_behind', { count: behind }) : t('project.sync_fork_not_behind')];
    if (p.upstreamAhead) parts.push(t('project.upstream_ahead', { count: p.upstreamAhead }));
    const reason = blockReason(p);
    const disabled = reason ? ` disabled aria-disabled="true" title="${esc(reason)}"` : '';
    return `<div class="row fork-sync">
        <span class="badge ${behind ? 'warn' : ''}" data-testid="project-upstream-status">${esc(parts.join(' · '))}</span>
        <button type="button" class="btn sm" ${button} data-testid="project-sync-fork"${disabled}>${esc(t('project.sync_fork'))}</button>
        ${reason ? `<span class="muted small" data-testid="project-sync-fork-reason">${esc(reason)}</span>`
    : estimate ? `<span class="muted small" data-testid="project-sync-fork-estimate">${esc(estimateText(p.syncEstimate))}</span>` : ''}
      </div>`;
  }

  // the roadmap's planned items of the project start from the synced base: the owner confirms first (app.js
  // confirmDialog) → false when they cancel; true without a roadmap or a planned item
  async function confirmRoadmap(p) {
    let planned = 0;
    try {
      const roadmap = await root.api.getRoadmap(p.id);
      planned = (roadmap?.stages || []).flatMap((s) => s.items || []).filter((x) => x.status === 'planned').length;
    } catch { /* no roadmap: nothing to warn about */ }
    return !planned || !!(await root.confirmDialog(t('project.sync_fork'), t('project.sync_fork_roadmap_warning', { count: planned }), t('project.sync_fork'), { tone: 'primary' }));
  }

  const api = {
    blockReason,
    confirmRoadmap,
    statusLine,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ForkSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
