// @ts-check
// #161: the issues prioritized and waiting for the Product Owner (refactor:prioritizedQueue, channels/refactor.js),
// shared by a project's Quality and Security tabs and the Roadmap.
// - html(projectId, source): the tab's box (data-testid="po-queue"): the count of that tab's issues
//   (po-queue-count; `source` 'quality' | 'security'), "Plan with the Product Owner (n)" (po-queue-plan, the whole
//   queue) and, before the click, the turn's estimate next to it (po-queue-plan-estimate: tokens or US$ as Settings ›
//   Show costs in says, or "no estimate yet"). Nothing while no issue waits.
// - roadmapHtml(projectId, rerender): the Roadmap's head line (data-testid="roadmap-po-queue", po-queue-count), read
//   on demand; `rerender` runs when a later read changes what the line says.
// - load(projectId): reads the queue again; every read sends `po-queue:changed` ({ projectId }) and the screens
//   draw again. The plan button runs Actions planPrioritized (backlog-po.js: the drawer opens on the project and
//   shows the Product Owner's plan to apply; the turn is a real model call outside a simulation).
// Uses app.js globals (esc, t, state) and window.I18n.
/* global api */
(() => {
  const queues = new Map(); // project id → { count, issues, estimate, at }
  const loading = new Set(); // the project ids being read
  const planning = new Set(); // the project ids whose plan is being asked
  const FRESH_MS = 10e3; // the Roadmap reads the queue again past this age

  async function load(projectId) {
    if (!projectId || typeof api?.prioritizedQueue !== 'function') return null;
    loading.add(projectId);
    try {
      const out = await api.prioritizedQueue(projectId);
      queues.set(projectId, { ...out, at: Date.now() });
    } catch {
      queues.set(projectId, { count: 0, issues: [], at: Date.now() }); // an older engine, a closed workspace: no box (read again past FRESH_MS)
    }
    loading.delete(projectId);
    document.dispatchEvent(new CustomEvent('po-queue:changed', { detail: { projectId } }));
    return queues.get(projectId) || null;
  }

  // #143: tokens when Settings › Show costs in says so and the estimate has them, else US$
  function amount(e) {
    if (window.I18n.costsInTokens(typeof state !== 'undefined' ? state?.settings : null) && e?.tokens != null) return window.I18n.formatTokenCost(e.tokens);
    return e?.usd != null ? `US$ ${Number(e.usd).toFixed(2)}` : null;
  }
  const estimateText = (e) => (amount(e) ? `≈ ${amount(e)}` : t('po_queue.no_estimate_yet'));

  function html(projectId, source) {
    const q = queues.get(projectId);
    if (!q?.count) return '';
    const mine = (q.issues || []).filter((i) => i.source === source).length;
    const busy = planning.has(projectId);
    const all = mine !== q.count ? ` <span class="small muted">${esc(t('po_queue.in_all', { n: q.count }))}</span>` : '';
    return `<section class="card po-queue" data-testid="po-queue" data-po-queue="${esc(source)}">
      <div class="row"><span class="badge" data-testid="po-queue-count">${mine}</span> <span>${esc(t('po_queue.waiting'))}</span>${all}</div>
      <div class="row"><button type="button" class="btn sm" data-testid="po-queue-plan" data-po-queue-plan="${esc(projectId)}" title="${esc(t('po_queue.plan_title'))}"${busy ? ' disabled' : ''}>${esc(t(busy ? 'po_queue.planning' : 'po_queue.plan', { n: q.count }))}</button>
        <span class="small muted" data-testid="po-queue-plan-estimate">${esc(estimateText(q.estimate))}</span></div>
    </section>`;
  }

  function lineOf(projectId) {
    const q = queues.get(projectId);
    if (projectId && !loading.has(projectId) && (!q || Date.now() - q.at > FRESH_MS)) load(projectId);
    if (!q?.count) return '';
    return `<div class="small muted rm-head-line"><span class="small" data-testid="roadmap-po-queue" title="${esc(t('po_queue.roadmap_title'))}"><span class="badge" data-testid="po-queue-count">${q.count}</span> ${esc(t('po_queue.waiting'))}</span></div>`;
  }
  // the Roadmap's head line; `rerender` draws the Roadmap again when a read changes what the line says
  /** @type {{ project: string|null, drawn: string, rerender: (() => void)|null }} */
  const shown = { project: null, drawn: '', rerender: null };
  function roadmapHtml(projectId, rerender) {
    Object.assign(shown, { project: projectId || null, rerender, drawn: lineOf(projectId) });
    return shown.drawn;
  }
  document.addEventListener('po-queue:changed', (e) => {
    if (shown.project && /** @type {CustomEvent} */ (e).detail?.projectId === shown.project && lineOf(shown.project) !== shown.drawn) shown.rerender?.();
  });

  async function plan(projectId) {
    if (planning.has(projectId)) return;
    planning.add(projectId);
    document.dispatchEvent(new CustomEvent('po-queue:changed', { detail: { projectId } }));
    try {
      await window.Actions?.call('planPrioritized', projectId);
    } finally {
      planning.delete(projectId);
      await load(projectId);
    }
  }

  document.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target)?.closest?.('[data-po-queue-plan]'));
    if (b && !b.hasAttribute('disabled')) plan(b.dataset.poQueuePlan || '');
  });

  window.PoQueue = {
    html,
    load,
    roadmapHtml,
  };
})();
