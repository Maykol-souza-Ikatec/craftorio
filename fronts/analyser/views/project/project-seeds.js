/* global api */
// The Reports tab of a project's page (#360 Seeds; a tab of its own since the project screen's new tabs, no
// longer the end of the Health tab): a head with "Update the stale ones (n)" (never run, failed, or commits
// since the last run) and "Run all" (both add the estimates up, ask once when a real model is called, then run
// the seeds one after the other), then a card per analysis seed (seeds:list) in a grid,
// led by its name and status (Never run, Running with the Oracle's progress, Stale with the commits
// since its last run, Up to date, Tool available (runs free), or the last run's error), its last
// run's date and cost, and the actions Run (after the cost estimate; a real model cost asks first),
// Open result, History, Tool command (record the deterministic tool once it exists) and "Make it a
// tool" (seeds:makeTool: the Product Owner's issue, a preview in simulation). Open result and a History
// entry's Open show the result page in a full-screen modal (#139, seed-result-modal on document.body:
// role="dialog" labelled by the report's name, its date and Close; its loading and read error inside it),
// in a sandboxed frame (no script, no same-origin, no top navigation) whose srcdoc starts with a CSP
// that blocks the network. Close, Esc and the backdrop close it and give the focus back to the button that
// opened it; Tab stays inside (the rest of document.body is inert while it is open; Esc pressed with the focus
// inside the sandboxed frame never reaches the app: Tab out of it or click first); the tab under it is never re-rendered by it. Mounted by project.js in the Reports tab (#project-seeds); the Summary's Reports card
// reads statusOf / isStale. Uses
// app.js globals (api, state, esc, errMsg, fmtUsd, showToast).

(function () {
  const RESULT_CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">';
  const POLL_MS = 3000;
  let cur = null; // { id, box, rows, error, running: Set, history: Map, notes: Map, editing, timer }
  let modal = null; // the open result (#139): { el, c, seedId, date, name, html, error, opener, selector }

  const shortDate = (d) => {
    const iso = String(d || '').replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z.*$/, '$1T$2:$3:$4.$5Z');
    const t = Date.parse(iso);
    return Number.isFinite(t) ? new Date(t).toLocaleString() : String(d || '');
  };
  // the page in standards mode with the CSP first (the page's own doctype dropped: one after content is ignored)
  const framed = (html) => `<!doctype html>${RESULT_CSP}${String(html).replace(/^\s*<!doctype[^>]*>/i, '')}`;
  // #23: a seed's summary / cost outside English from project_seeds.<field>_<id> (seed.md is English); in English, or
  // with no key (t() answers the key itself), the seed.md text
  const seedText = (row, field) => window.I18n.translated(`project_seeds.${field}_${String(row.id).replace(/-/g, '_')}`, row[field]);
  // #143 Show costs in (state.settings.costUnit): tokens (input + output, the cache left out) unless the
  // user chose dollars; a run recorded before #143 has no tokens and keeps its US$
  // (the shared rules: I18n.costsInTokens / formatTokenCost, SessionCost.tokenFigure where the page loads it)
  const inTokens = () => window.I18n.costsInTokens(typeof state !== 'undefined' ? state?.settings : null);
  const tokensText = (n) => window.I18n.formatTokenCost(n);
  const runTokens = (r) => (!r.tokens ? null : window.SessionCost ? window.SessionCost.tokenFigure(r.tokens).total : (Number(r.tokens.input) || 0) + (Number(r.tokens.output) || 0));
  const amountText = (r) => (inTokens() && runTokens(r) != null ? tokensText(runTokens(r)) : r.costUsd == null ? t('project_seeds.cost_unknown') : fmtUsd(r.costUsd));
  const costText = (r) => (r.simulated ? t('project_seeds.cost_simulated') : r.source === 'tool' || r.costUsd === 0 ? t('project_seeds.cost_free') : amountText(r));
  // an estimate ({ costUsd, tokens }): its amount as the setting says, or null when unknown
  const estimateText = (e) => (inTokens() && e?.tokens != null ? tokensText(e.tokens) : e?.costUsd != null ? fmtUsd(e.costUsd) : null);

  // the row's status: [text, badge class]
  function statusOf(row, running = !!cur?.running?.has(row.id)) {
    if (running || row.running) {
      const last = row.running?.last;
      return [`${t(row.tool ? 'project_seeds.status_running_tool' : 'project_seeds.status_running_oracle')}${last ? ` · ${last}` : '…'}`, 'live'];
    }
    if (row.error) return [t('project_seeds.status_failed', { error: row.error }), 'warn'];
    if (row.tool) return [t('project_seeds.status_tool_available'), 'cat-monitor'];
    if (!row.lastRun) return [t('project_seeds.status_never_run'), ''];
    if (row.commitsSince > 0) return [t('project_seeds.status_stale_commits', { count: row.commitsSince }), 'warn'];
    return [t('project_seeds.status_up_to_date'), 'cat-monitor'];
  }

  // a seed to update: never run, failed, or commits since its last run (a tool is free and stays out)
  const isStale = (row) => !row.tool && (!row.lastRun || !!row.error || row.commitsSince > 0);

  function rowHtml(row) {
    const [status, cls] = statusOf(row);
    const id = esc(row.id);
    const busy = cur.running.has(row.id) || !!row.running;
    const history = cur.history.get(row.id);
    const note = cur.notes.get(row.id);
    const editing = cur.editing === row.id;
    return `<li class="seed-row seed-card" data-testid="seed-${id}">
      <div class="row seed-head">
        <b class="seed-name">${esc(row.name)}</b>
        <span class="badge ${cls}" data-testid="seed-status-${id}">${esc(status)}</span>
      </div>
      <div class="small muted seed-summary" title="${esc(seedText(row, 'summary'))}">${esc(seedText(row, 'summary'))}</div>
      <div class="small muted">${row.lastRun ? t('project_seeds.last_run_date_lastrun', { date: esc(shortDate(row.lastRun.date)), lastRun: esc(costText(row.lastRun)) }) : t('project_seeds.cost_amount', { cost: row.cost ? esc(seedText(row, 'cost')) : t('project_seeds.one_oracle_turn') })}
        · <button type="button" class="link-btn" data-seed-tool-edit="${id}" data-testid="seed-tool-edit-${id}">${row.tool ? `${t('project_seeds.tool_label')} <span class="mono">${esc(row.tool)}</span>` : t('project_seeds.tool_command')}</button></div>
      ${editing ? `<div class="seed-tool-edit" data-testid="seed-tool-form-${id}">
        <label class="small" for="seed-tool-input-${id}">${t('project_seeds.the_command_that_prints_the_seed')}</label>
        <input type="text" id="seed-tool-input-${id}" class="mono" data-seed-tool-input="${id}" value="${esc(row.tool || '')}" spellcheck="false" placeholder="${t('project_seeds.node_tools_id_js_json', { id })}" />
        <div class="row"><button type="button" class="btn sm primary" data-seed-tool-save="${id}">${t('common.save')}</button><button type="button" class="btn sm ghost" data-seed-tool-cancel="${id}">${t('common.cancel')}</button></div>
      </div>` : ''}
      ${note ? `<div class="small" role="status" data-testid="seed-note-${id}">${note}</div>` : ''}
      ${history ? `<ul class="seed-history" data-testid="seed-history-list-${id}">${history.length ? history.map((h) => `<li class="row small"><span>${esc(shortDate(h.date))}</span><span class="badge">${esc(h.source)}</span><span class="muted">${esc(costText(h))}</span><button type="button" class="link-btn" data-seed-open="${id}" data-seed-date="${esc(h.date)}">${t('project_seeds.open')}</button></li>`).join('') : `<li class="small muted">${t('project_seeds.no_run_yet')}</li>`}</ul>` : ''}
      <div class="row seed-actions">
        <button type="button" class="btn sm ${isStale(row) ? 'primary' : ''}" data-seed-run="${id}" data-testid="seed-run-${id}" ${busy || cur.batch ? 'disabled' : ''}>${t('project_seeds.run')}</button>
        <button type="button" class="btn sm" data-seed-open="${id}" data-testid="seed-open-${id}" ${row.lastRun ? '' : 'disabled'}>${t('project_seeds.open_result')}</button>
        <button type="button" class="btn sm ghost" data-seed-history="${id}" data-testid="seed-history-${id}" aria-expanded="${!!history}">${t('project_seeds.history')}</button>
        <button type="button" class="btn sm ghost" data-seed-make-tool="${id}" data-testid="seed-make-tool-${id}">${t('project_seeds.make_it_a_tool')}</button>
      </div>
    </li>`;
  }

  // the tab's head: what the reports are, "Update the stale ones (n)" and "Run all"
  function toolbarHtml() {
    const rows = cur.rows || [];
    const busy = cur.batch || rows.some((r) => cur.running.has(r.id) || r.running);
    const stale = rows.filter(isStale).length;
    return `<div class="row seed-toolbar">
      <p class="muted small seed-lead" data-testid="seed-lead">${t('project_seeds.reports_lead')}</p>
      <span class="spacer"></span>
      <button type="button" class="btn" data-seed-run-stale data-testid="seed-run-stale" ${busy || !stale ? 'disabled' : ''}>${t('project_seeds.run_stale', { count: stale })}</button>
      <button type="button" class="btn primary" data-seed-run-all data-testid="seed-run-all" ${busy || !rows.length ? 'disabled' : ''}>${t(cur.batch ? 'project_seeds.running_all' : 'project_seeds.run_all')}</button>
    </div>`;
  }

  // the modal's body: the read error, the loading line, or the sandboxed frame
  function frameHtml(o) {
    if (o.error) return `<div class="usage-unavailable seed-modal-note" role="alert">${t('project_seeds.could_not_open_the_result')} ${esc(o.error)}</div>`;
    if (o.html == null) return `<p class="small muted seed-modal-note" role="status">${t('project_seeds.opening_the_result')}</p>`;
    return `<iframe class="seed-frame" data-testid="seed-frame" title="${t('project_seeds.name_result', { name: esc(o.name) })}" sandbox="" referrerpolicy="no-referrer" srcdoc="${esc(framed(o.html))}"></iframe>`;
  }

  // Tab and Shift+Tab stay inside the modal (as image-viewer.js; the frame is a stop too)
  function trapFocus(e) {
    const list = [...modal.el.querySelectorAll('button:not([disabled]), iframe')];
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i + 1) % list.length;
    e.preventDefault();
    list[next].focus({ preventScroll: true });
  }

  // Esc closes the modal before the screen under it sees the key
  function onModalKey(e) {
    if (!modal) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeResultModal();
    } else if (e.key === 'Tab') trapFocus(e);
  }

  // The rest of the window is inert while the modal is open: the keys pressed inside the sandboxed frame go to
  // its own document (another origin, so onModalKey never sees them), and a Tab leaving the frame can then only
  // land back on Close, not on a control of the app hidden under the modal. Esc pressed with the focus inside
  // the frame cannot be caught with sandbox="" (kept as it is): Tab out of it, or a click, then Esc.
  function inertOthers(el) {
    const marked = [...document.body.children].filter((n) => n !== el && !n.hasAttribute('inert'));
    for (const n of marked) n.setAttribute('inert', '');
    return marked;
  }

  /** Closes the result modal; the focus goes back to the button that opened it (or the same one, drawn again). */
  function closeResultModal() {
    if (!modal) return;
    const { el, c, opener, selector, inert } = modal;
    modal = null;
    el.remove();
    for (const n of inert || []) n.removeAttribute('inert');
    document.removeEventListener('keydown', onModalKey, true);
    const back = opener?.isConnected ? opener : c.box?.querySelector(selector);
    if (back && typeof back.focus === 'function') back.focus({ preventScroll: true });
  }

  // the modal over the whole window: a head with the name, the date and Close, then the body
  function openResultModal(o) {
    const el = document.createElement('div');
    el.className = 'seed-modal';
    el.setAttribute('data-testid', 'seed-result-modal');
    const labelId = `seed-result-title-${String(o.seedId).replace(/[^\w-]/g, '_')}`;
    el.innerHTML = `<div class="seed-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="${esc(labelId)}">
      <div class="seed-modal-bar">
        <b class="seed-modal-title" id="${esc(labelId)}" title="${esc(o.name)}">${esc(o.name)}</b>
        <span class="muted small mono">${esc(shortDate(o.date))}</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm" data-seed-modal-close data-testid="seed-result-close">${t('common.close')}</button>
      </div>
      <div class="seed-modal-body" data-seed-modal-body>${frameHtml(o)}</div>
    </div>`;
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-seed-modal-close]')) closeResultModal();
    });
    document.body.appendChild(el);
    document.addEventListener('keydown', onModalKey, true);
    modal = { ...o, el, inert: inertOthers(el) };
    el.querySelector('[data-seed-modal-close]').focus({ preventScroll: true });
  }

  function render() {
    if (!cur?.box) return;
    const body = cur.error
      ? `<div class="usage-unavailable" role="alert">${t('project_seeds.could_not_read_the_seeds')} ${esc(cur.error)}</div>`
      : !cur.rows ? `<p class="small muted" role="status">${t('project_seeds.loading_the_seeds')}</p>`
        : !cur.rows.length ? `<div class="empty-state"><b>${t('project_seeds.no_analysis_seed')}</b><p class="muted">${t('project_seeds.add_one_under_the_workspace_s')}</p></div>`
          : `<ul class="seed-grid" data-testid="seed-grid">${cur.rows.map(rowHtml).join('')}</ul>`;
    // the tool command being typed survives a re-render
    const draft = cur.editing ? cur.box.querySelector(`[data-seed-tool-input="${cur.editing}"]`)?.value : undefined;
    cur.box.innerHTML = `<section class="seeds" data-testid="seeds-section" aria-label="${t('project_seeds.seeds')}">
      ${toolbarHtml()}
      ${body}
    </section>`;
    const input = draft != null && cur.box.querySelector(`[data-seed-tool-input="${cur.editing}"]`);
    if (input) input.value = draft;
  }

  // a poll's update: only the status badges and Run buttons (a typed command stays);
  // the whole section when a row is missing
  function patchRows() {
    for (const row of cur.rows || []) {
      const badge = cur.box.querySelector(`[data-testid="seed-status-${row.id}"]`);
      const btn = cur.box.querySelector(`[data-seed-run="${row.id}"]`);
      if (!badge || !btn || cur.batch) { render(); return; }
      const [status, cls] = statusOf(row);
      badge.textContent = status;
      badge.className = `badge ${cls}`.trim();
      btn.disabled = cur.running.has(row.id) || !!row.running;
    }
  }

  async function load({ patch = false } = {}) {
    const c = cur;
    try {
      const rows = await api.listSeeds({ projectId: c.id });
      if (cur !== c) return;
      c.rows = rows || [];
      c.error = null;
    } catch (e) {
      if (cur !== c) return;
      c.error = errMsg(e);
    }
    if (patch && !c.error) patchRows();
    else render();
  }

  // while a seed runs, the list is read again for the Oracle's progress
  function poll() {
    if (cur.timer || !cur.running.size) return;
    const c = cur;
    c.timer = setTimeout(async () => {
      c.timer = null;
      if (cur !== c || !c.running.size) return;
      await load({ patch: true });
      poll();
    }, POLL_MS);
  }

  const rowOf = (seedId) => (cur.rows || []).find((r) => r.id === seedId) || null;

  async function run(seedId) {
    const c = cur;
    if (c.running.has(seedId)) return;
    let estimate = null;
    try { estimate = await api.seedEstimate({ projectId: c.id, seedId }); } catch (e) { showToast(t('project_seeds.could_not_estimate_the_seed_s', { e: errMsg(e) })); return; }
    // a real model call costs money: say how much first (a tool or a simulated run is free)
    if (!estimate?.free && !state.simulationOnly) {
      const cost = estimateText(estimate);
      if (!confirm(t(cost != null ? 'project_seeds.confirm_run_cost' : 'project_seeds.confirm_run_cost_unknown', { seedId, cost: cost ?? '' }))) return;
    }
    await start(seedId);
  }

  // Run all / Update the stale ones: the estimates added up and asked once (one with no earlier run makes the
  // total unknown), then the seeds one after the other
  async function runMany(ids) {
    const c = cur;
    const todo = ids.filter((id) => !c.running.has(id));
    if (!todo.length || c.batch) return;
    let estimates;
    try { estimates = await Promise.all(todo.map((seedId) => api.seedEstimate({ projectId: c.id, seedId }))); } catch (e) { showToast(t('project_seeds.could_not_estimate_the_seed_s', { e: errMsg(e) })); return; }
    const paid = estimates.filter((e) => !e?.free);
    if (paid.length && !state.simulationOnly) {
      // in tokens when the setting says so and the estimates have them (runs recorded before #143 have none)
      const tokens = inTokens() && paid.some((e) => e?.tokens != null);
      const key = tokens ? 'tokens' : 'costUsd';
      const sum = paid.reduce((s, e) => s + (Number(e?.[key]) || 0), 0);
      const unknown = paid.some((e) => e?.[key] == null);
      if (!confirm(t(unknown ? 'project_seeds.confirm_run_many_unknown' : 'project_seeds.confirm_run_many', { count: todo.length, paid: paid.length, cost: tokens ? tokensText(sum) : fmtUsd(sum) }))) return;
    }
    c.batch = true;
    render();
    for (const seedId of todo) {
      if (cur !== c) return;
      await start(seedId);
    }
    c.batch = false;
    if (cur === c) render();
  }

  async function start(seedId) {
    const c = cur;
    c.running.add(seedId);
    c.notes.delete(seedId);
    render();
    poll();
    try {
      const out = await api.runSeed({ projectId: c.id, seedId });
      if (out?.refused) c.notes.set(seedId, esc(out.refused.text || t('project_seeds.refused_reason', { reason: out.refused.reason })));
    } catch (e) {
      const row = rowOf(seedId);
      if (row) row.error = errMsg(e);
    } finally {
      c.running.delete(seedId);
    }
    if (cur !== c) return;
    if (c.history.has(seedId)) c.history.set(seedId, await api.seedHistory({ projectId: c.id, seedId }).catch(() => []));
    await load();
  }

  // the result of `seedId` (its last run, or the History entry's `date`) in the modal: loading at once, then
  // the frame or the error in its body; the tab is not re-rendered
  async function open(seedId, date) {
    const c = cur;
    const row = rowOf(seedId);
    const at = date || row?.lastRun?.date;
    if (!at) return;
    const opener = document.activeElement;
    const selector = date
      ? `[data-seed-open="${seedId}"][data-seed-date="${date}"]`
      : `[data-testid="seed-open-${seedId}"]`;
    closeResultModal();
    openResultModal({ c, seedId, date: at, name: row?.name || seedId, html: null, error: null, opener, selector });
    const mine = modal;
    try {
      const out = await api.seedResult({ projectId: c.id, seedId, date: at });
      if (modal !== mine) return;
      mine.html = String(out?.html || '');
    } catch (e) {
      if (modal !== mine) return;
      mine.error = errMsg(e);
    }
    mine.el.querySelector('[data-seed-modal-body]').innerHTML = frameHtml(mine);
  }

  async function toggleHistory(seedId) {
    const c = cur;
    if (c.history.has(seedId)) { c.history.delete(seedId); render(); return; }
    try {
      c.history.set(seedId, (await api.seedHistory({ projectId: c.id, seedId })) || []);
    } catch (e) {
      c.notes.set(seedId, t('project_seeds.could_not_read_the_history', { error: esc(errMsg(e)) }));
    }
    if (cur === c) render();
  }

  async function makeTool(seedId) {
    const c = cur;
    c.notes.set(seedId, t('project_seeds.filing_the_tool_issue'));
    render();
    try {
      const out = await api.makeSeedTool({ projectId: c.id, seedId });
      c.notes.set(seedId, out?.preview
        ? t('project_seeds.tool_issue_preview', { title: esc(out.title) })
        : out?.url ? `${t('project_seeds.filed')} <a href="${esc(out.url)}" target="_blank" rel="noopener">${esc(out.title)}</a>${t('project_seeds.the_product_owner_plans_it_like')}` : t('project_seeds.filed_title', { title: esc(out?.title || '') }));
    } catch (e) {
      c.notes.set(seedId, t('project_seeds.could_not_file_the_tool_issue', { error: esc(errMsg(e)) }));
    }
    if (cur === c) render();
  }

  async function saveTool(seedId) {
    const c = cur;
    const input = c.box.querySelector(`[data-seed-tool-input="${seedId}"]`);
    try {
      const out = await api.setSeedTool({ projectId: c.id, seedId, command: String(input?.value || '').trim() || null });
      c.editing = null;
      showToast(out?.tool ? t('project_seeds.the_seed_seedid_now_runs_tool', { seedId, tool: out.tool }) : t('project_seeds.the_seed_seedid_runs_the_oracle', { seedId }));
      await load();
    } catch (e) {
      c.notes.set(seedId, t('project_seeds.could_not_save_the_tool_command', { error: esc(errMsg(e)) }));
      render();
    }
  }

  /** The Seeds section of project `id` in `box`. */
  async function show(id, box) {
    if (cur?.id !== id) {
      if (cur?.timer) clearTimeout(cur.timer);
      closeResultModal();
      cur = { id, box, rows: null, error: null, running: new Set(), history: new Map(), notes: new Map(), editing: null, timer: null, batch: false };
    }
    cur.box = box;
    render();
    await load();
  }

  // a click → its action, or null
  function clickAction(e) {
    const t = e.target;
    const pick = (attr) => t.closest(`[${attr}]`)?.getAttribute(attr);
    let id;
    if ((id = pick('data-seed-run'))) return () => run(id);
    if (t.closest('[data-seed-run-all]')) return () => runMany((cur.rows || []).map((r) => r.id));
    if (t.closest('[data-seed-run-stale]')) return () => runMany((cur.rows || []).filter(isStale).map((r) => r.id));
    if ((id = pick('data-seed-open'))) {
      const date = t.closest('[data-seed-date]')?.getAttribute('data-seed-date') || null;
      return () => open(id, date);
    }
    if ((id = pick('data-seed-history'))) return () => toggleHistory(id);
    if ((id = pick('data-seed-make-tool'))) return () => makeTool(id);
    if ((id = pick('data-seed-tool-edit'))) return () => { cur.editing = id; render(); };
    if ((id = pick('data-seed-tool-save'))) return () => saveTool(id);
    if (pick('data-seed-tool-cancel') != null) return () => { cur.editing = null; render(); };
    return null;
  }

  /** A click inside the section; true when it was the section's. */
  function onClick(e) {
    if (!cur?.box?.contains(e.target)) return false;
    const action = clickAction(e);
    if (!action) return false;
    action();
    return true;
  }

  window.ProjectSeeds = {
    isStale,
    onClick,
    show,
    statusOf: (row) => statusOf(row, false),
  };
})();
