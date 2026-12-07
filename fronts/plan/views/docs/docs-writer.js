// @ts-check
// Documents screen (#328, views/docs/docs.js): the writer drawer and its queue in context (frames C3 / C3b). A
// request: { id, text, section, passage, selection, attachments? }. Pure part (Node and page): requestFor({ text,
// selection, markdown }) → the request with the `##` section holding the selection (DocsSections.split) and the
// passage; add / edit / remove → a NEW queue (ids unique strings; a blank text changes nothing); sendState({ moment,
// gate }) → { ok, why }: the queue is sent only at the open edit gate with no moment running (DocsRun.current), held
// while the reviewer reads; modes(run) → "Apply now" paused while the reviewer reads, "Queue" always usable;
// toggleQueue / close / closesOn: the drawer's state { panel, back }, collapsing the queue returns to the panel it
// was opened from, Esc closes. Page part: headerHtml (title · selection · queue toggle · the close × last, tooltip
// "Close (Esc)"), queueHtml (each request with its section and passage, edit / remove, apply), selectionActionsHtml
// (the "Apply now" / "Queue" chip over a selected passage). Uses app.js globals (esc, t).
// Browser: window.DocsWriter; Node: module.exports (add, close, closesOn, edit, modes, remove, requestFor, sendState,
// toggleQueue).
(function (root) {
  'use strict';

  /** @type {Record<string, any>} */
  const g = /** @type {Record<string, any>} */ (/** @type {unknown} */ (root)); // the page's window or Node's globalThis
  const sections = () => (typeof module === 'object' && module.exports ? require('./docs-sections.js') : g.DocsSections);

  /**
   * @typedef {{ start: number, end: number }} Lines
   * @typedef {{ file?: string, anchor?: string, lines?: Lines, passage?: string, context?: any, version?: string }} Selection
   * @typedef {{ id?: string, text: string, section?: string, passage?: string, selection?: Selection, attachments?: any[] }} Request
   * @typedef {{ moment?: string | null, gate?: { edit?: any } | null }} RunState
   * @typedef {{ panel?: string, back?: string | null }} DrawerState
   */

  /** @param {{ text?: string, selection?: Selection, markdown?: string }} args */
  function requestFor({ text, selection, markdown }) {
    const at = Number(selection?.lines?.start);
    const hit = (sections().split(markdown || '') || []).find((/** @type {any} */ s) => s.start <= at && at <= s.end);
    return { text: String(text || '').trim(), section: hit ? hit.title : '', passage: String(selection?.passage || '').trim(), selection };
  }

  /** @param {Request[]} queue */
  function nextId(queue) {
    const used = new Set((queue || []).map((q) => q.id));
    let n = (queue || []).length + 1;
    while (used.has(`q${n}`)) n += 1;
    return `q${n}`;
  }

  /** @param {Request[]} queue @param {Request} request */
  function add(queue, request) {
    const list = [...(queue || [])];
    const text = String(request?.text || '').trim();
    if (!text) return list;
    return [...list, { ...request, text, id: nextId(list) }];
  }

  /** @param {Request[]} queue @param {string} id @param {string} text */
  function edit(queue, id, text) {
    const clean = String(text || '').trim();
    return (queue || []).map((q) => (q.id === id && clean ? { ...q, text: clean } : q));
  }

  /** @param {Request[]} queue @param {string} id */
  const remove = (queue, id) => (queue || []).filter((q) => q.id !== id);

  /** @param {RunState} run */
  function sendState(run) {
    if (run?.gate?.edit && !run?.moment) return { ok: true, why: '' };
    return { ok: false, why: run?.moment === 'reviewing' ? 'docs.queue_wait_review' : 'docs.queue_wait' };
  }

  /** @param {RunState} run */
  function modes(run) {
    const reading = run?.moment === 'reviewing';
    return { now: { disabled: reading, why: reading ? 'docs.apply_now_wait_review' : '' }, queue: { disabled: false, why: '' } };
  }

  /** @param {DrawerState} state */
  function toggleQueue(state) {
    if (state?.panel === 'queue') return { panel: state.back || 'closed', back: null };
    return { panel: 'queue', back: state?.panel || 'closed' };
  }

  /** @param {DrawerState} [_state] */
  const close = (_state) => ({ panel: 'closed', back: null });

  /** @param {{ key?: string }} e */
  const closesOn = (e) => e?.key === 'Escape';

  const api = { add, close, closesOn, edit, modes, remove, requestFor, sendState, toggleQueue };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }

  /** @param {string} key */
  const t = (key, /** @type {any} */ params) => g.t(key, params);
  /** @param {any} s */
  const esc = (s) => g.esc(s);

  // the queue toggle (C3: "Fila · N"); aria-expanded tells whether the queue is open
  /** @param {number} count @param {boolean} open */
  const toggleHtml = (count, open) => `<button type="button" class="ghost docs-queue-toggle" data-docs-queue-toggle aria-expanded="${open ? 'true' : 'false'}" data-testid="docs-queue-toggle">` + // i18n-ignore
    `${esc(t('docs.queue'))}${count > 0 ? ` <span class="badge">${count}</span>` : ''}</button>`; // i18n-ignore

  // the drawer's header row: "Ask the writer" · the selection · Queue · ×
  /** @param {{ request?: { section?: string, passage?: string } | null, queueCount?: number, queueOpen?: boolean }} args */
  function headerHtml({ request, queueCount = 0, queueOpen = false }) {
    const section = request?.section ? `<span class="docs-writer-sel-section">${esc(request.section)}</span>` : ''; // i18n-ignore
    const passage = request?.passage ? `<span class="docs-writer-sel-passage" title="${esc(request.passage)}">“${esc(request.passage)}”</span>` : ''; // i18n-ignore
    const sep = section && passage ? '<span class="muted" aria-hidden="true">·</span>' : ''; // i18n-ignore
    const tip = esc(t('docs.writer_close_tooltip'));
    return '<div class="docs-writer-head-row">' + // i18n-ignore
      `<h3 class="docs-writer-title">${esc(t('docs.writer_open'))}</h3>` + // i18n-ignore
      `<span class="docs-writer-sel" data-testid="docs-writer-selection">${section}${sep}${passage}</span>` + // i18n-ignore
      toggleHtml(queueCount, queueOpen) +
      `<button type="button" class="icon-btn docs-writer-close" data-testid="docs-writer-close" data-docs-writer-close title="${tip}" aria-label="${tip}">×</button>` + // i18n-ignore
      '</div>';
  }

  // the queue: each request with its section and its passage, edit / remove, and the apply control
  /** @param {Request[]} queue @param {{ send?: { ok: boolean, why: string }, editing?: string | null }} [opts] */
  function queueHtml(queue, opts = {}) {
    const send = opts.send || { ok: true, why: '' };
    const list = queue || [];
    const items = list.map((q) => {
      const id = esc(q.id);
      const body = opts.editing === q.id
        ? `<input type="text" class="docs-queue-input" data-docs-queue-input="${id}" value="${esc(q.text)}" aria-label="${esc(t('docs.queue_edit'))}">` // i18n-ignore
        : `<span class="docs-queue-text">${esc(q.text)}</span>`; // i18n-ignore
      return `<li class="docs-queue-item" data-testid="docs-queue-item" data-docs-queue-id="${id}">` + // i18n-ignore
        '<div class="docs-queue-where">' + // i18n-ignore
        `<span class="docs-queue-section" data-testid="docs-queue-item-section">${esc(q.section || '')}</span>` + // i18n-ignore
        `<span class="docs-queue-passage" data-testid="docs-queue-item-passage" title="${esc(q.passage || '')}">${esc(q.passage || '')}</span>` + // i18n-ignore
        '</div>' + body + // i18n-ignore
        '<span class="docs-queue-actions">' + // i18n-ignore
        `<button type="button" class="ghost small" data-docs-queue-edit="${id}">${esc(t('docs.queue_edit'))}</button>` + // i18n-ignore
        `<button type="button" class="icon-btn" data-docs-queue-remove="${id}" aria-label="${esc(t('docs.remove_from_queue'))}" title="${esc(t('docs.remove_from_queue'))}">×</button>` + // i18n-ignore
        '</span></li>'; // i18n-ignore
    }).join('');
    const why = send.ok ? '' : ` disabled title="${esc(t(send.why))}"`; // i18n-ignore
    return `<div class="docs-writer-queue" data-testid="docs-writer-queue">` + // i18n-ignore
      `<div class="docs-queue-head"><span class="section-label">${esc(t('docs.queue'))}${list.length ? ` · ${list.length}` : ''}</span>${toggleHtml(list.length, true)}</div>` + // i18n-ignore
      (list.length ? `<ol class="docs-queue-list">${items}</ol>` : `<p class="muted small">${esc(t('docs.queue_empty'))}</p>`) + // i18n-ignore
      (list.length ? `<button type="button" class="primary docs-queue-apply" data-docs-queue-apply${why}>${esc(t('docs.apply_queued'))}</button>` : '') + // i18n-ignore
      (list.length && !send.ok ? `<p class="muted small docs-queue-why">${esc(t(send.why))}</p>` : '') + // i18n-ignore
      '</div>';
  }

  // the chip over a selected passage: "Apply now" or "Queue"
  /** @param {{ now?: { disabled: boolean, why: string }, queue?: { disabled: boolean, why: string } }} [m] */
  function selectionActionsHtml(m = {}) {
    const btn = (/** @type {string} */ id, /** @type {string} */ key, /** @type {any} */ mode, /** @type {string} */ cls) => {
      const off = mode?.disabled ? ` disabled title="${esc(t(mode.why))}"` : ''; // i18n-ignore
      return `<button type="button" class="${cls}" data-docs-selection-action="${id}"${off}>${esc(t(key))}</button>`; // i18n-ignore
    };
    return '<div class="docs-selection-actions" data-testid="docs-selection-actions" role="toolbar">' + // i18n-ignore
      btn('now', 'docs.apply_now', m.now, 'primary small') + btn('queue', 'docs.queue', m.queue, 'ghost small') + '</div>'; // i18n-ignore
  }

  g.DocsWriter = { ...api, headerHtml, queueHtml, selectionActionsHtml };
})(typeof window !== 'undefined' ? window : globalThis);
