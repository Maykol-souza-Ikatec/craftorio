/* global api */
// Runs board (LAB, Workflows › Runs v2): the redesigned Runs screen, which replaces Workflows › Runs once
// it is complete. It reads window.RunsBoardData (runsboard-data.js: the engine's runs:board and
// runs:board-detail) and draws a summary strip (now, waiting for you, last 24 h, spent today, average
// duration), the "Needs you" band (open gates, failures nobody resumed), the status chips and filters,
// the runs in progress in one lane per workflow with the Roadmap's stations as columns, the finished
// runs by the owner's day (a parent's child runs folded under it; older days collapsed until Show)
// and the selected run's detail with its stations (who worked there, time, cost, why it failed).
// Actions reuse the app's own: Open (showRun), Review (openGateOf), Retry (openResumeDialog), New run
// (openDrawer), Open folder (api.openPath). Reads again every 10 s while it shows.
// Registers itself with registerView (view-registry.js); uses app.js globals ($, esc, state, showRun,
// openGateOf, openDrawer, showToast, errMsg), StatusPill, RunProgress, Select, I18n and canResume.
(() => {
  const D = () => window.RunsBoardData;
  const REFRESH_MS = 10000;
  const rb = { query: { status: 'all', workflow: 'all', origin: 'all', period: '24h', q: '', showSim: false, days: [] }, data: null, detail: null, selected: null, open: new Set(), view: 'list', seq: 0, timer: null, error: null };

  // ---- formats ---------------------------------------------------------------------------------
  const num = (n) => I18n.formatNumber(n);
  const usd = (n) => (n == null ? '—' : I18n.formatCost(n));
  const tok = (n) => (n == null ? '—' : I18n.formatTokens(n));
  const dur = (m) => (m == null ? '—' : m < 60 ? t('runsboard.minutes', { n: m }) : t('runsboard.hours_minutes', { h: Math.floor(m / 60), m: m % 60 }));
  const time = (iso) => (iso ? (window.TimeZone ? TimeZone.formatTime(iso, TimeZone.current()) : new Date(iso).toLocaleTimeString(I18n.getLanguage(), { hour: '2-digit', minute: '2-digit' })) : '');
  const pill = (status) => (status === 'waiting' ? StatusPill.statusPill('running', { waiting: true }) : StatusPill.statusPill(status));
  const readable = (id) => String(id || '').replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  const stationName = (st) => (st.gate ? t('backlog_roadmap.your_check') : st.grouped ? RunProgress.groupName(st.name, t) : readable(st.name));
  const ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>',
    caret: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>',
  };
  const originText = (o = {}) => (o.kind === 'roadmap' ? t('runsboard.origin_roadmap_stage', { stage: o.stage }) : t(`runsboard.origin_${o.kind || 'manual'}`));

  // ---- parts -----------------------------------------------------------------------------------
  function stepCell(st) {
    if (!st) return '';
    const tip = esc(`${stationName(st)}: ${t(`runsboard.state_${st.state}`)}${st.round > 1 ? ` · ${t('runsboard.round_n', { n: st.round })}` : ''}`);
    if (st.state === 'skipped') return `<span class="rb-step-skip" title="${tip}">—</span>`;
    if (st.state === 'done') return `<span class="rb-dot ok" title="${tip}">${ICON.check}</span>`;
    if (st.state === 'failed') return `<span class="rb-dot bad" title="${tip}">${ICON.cross}</span>`;
    if (st.state === 'running' || st.state === 'waiting') return `<span title="${tip}">${pill(st.state)}</span>`;
    if (st.state === 'stopped') return `<span class="rb-dot stop" title="${tip}"></span>`;
    return `<span class="rb-dot" title="${tip}"></span>`;
  }
  function miniSteps(r) {
    if (r.children?.length) {
      const seg = r.children.map((c) => `<span class="rb-seg rb-seg-${esc(c.chip)}"></span>`).join('');
      return `<span class="rb-segs" title="${esc(t('runsboard.children_bar', { n: r.children.length }))}">${seg}</span>`;
    }
    const list = (r.stations || []).filter((st) => st.state !== 'skipped');
    if (!list.some((st) => st.state !== 'pending')) return `<span class="muted" title="${esc(t('runsboard.no_steps'))}">—</span>`;
    return `<span class="rb-mini" title="${esc(list.map((st) => `${stationName(st)}: ${t(`runsboard.state_${st.state}`)}`).join(' · '))}">${list.map((st) => `<span class="rb-dot sm ${st.state === 'done' ? 'ok' : st.state === 'failed' ? 'bad' : st.state === 'stopped' ? 'stop' : ''}"></span>`).join('')}</span>`;
  }
  function result(r) {
    const x = r.result || {};
    const link = (key) => (x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="rb-link">${t(key, { pr: x.pr })}</a>` : `<span>${t(key, { pr: x.pr })}</span>`);
    if (x.kind === 'pr_merged') return link('runsboard.pr_merged');
    if (x.kind === 'pr_open') return link('runsboard.pr_open');
    if (x.kind === 'pr_closed') return link('runsboard.pr_closed');
    if (x.kind === 'merged_locally') return `<span class="rb-ok">${t('runsboard.merged_locally')}</span>`;
    if (x.kind === 'children') return `<span class="${x.delivered < x.total ? 'rb-bad' : 'rb-ok'}">${t('runsboard.delivered_of', { n: x.delivered, total: x.total })}</span>`;
    return `<span class="muted">${t('runsboard.no_pr')}</span>`;
  }
  const roundsText = (n) => (n ? t('runsboard.rounds', { count: n }) : '');
  const failureLine = (f) => (!f ? '' : f.testCount ? t('runsboard.tests_failed_line', { count: f.testCount }) : f.message || t('runsboard.failed_no_reason'));

  function summaryHtml(s) {
    const card = (cls, head, big, foot, extra = '') => `<div class="rb-kpi ${cls}"><div class="rb-kpi-head">${head}</div><div class="rb-kpi-big">${big}</div>${extra}<div class="rb-kpi-foot">${foot}</div></div>`;
    const rate = s.last24h.rate;
    const w = s.waiting;
    return `<section class="rb-summary" aria-label="${t('runsboard.summary')}" data-testid="runsboard-summary">
      ${card('', t('runsboard.now'), t('runsboard.n_running', { n: s.running }), t('runsboard.agents_active', { count: s.activeAgents }))}
      ${card(w.count ? 'rb-kpi-warn' : '', t('runsboard.waiting_for_you'), t('runsboard.n_runs', { count: w.count }), w.count ? t('runsboard.waiting_since', { time: dur(w.sinceMinutes) }) : t('runsboard.nothing_waits'))}
      ${card('', t('runsboard.last_24h'), `${s.last24h.success} <small class="rb-ok">${t('runsboard.word_success')}</small> · ${s.last24h.failed} <small class="rb-bad">${t('runsboard.word_failed')}</small>`,
    rate == null ? t('runsboard.no_finished_runs') : s.last24h.prevRate == null ? t('runsboard.success_rate', { rate }) : t('runsboard.success_rate_vs', { rate, prev: s.last24h.prevRate }),
    rate == null ? '' : `<div class="rb-bar" role="img" aria-label="${t('runsboard.success_rate', { rate })}"><span style="width:${rate}%"></span></div>`)}
      ${card('', t('runsboard.spent_today'), `${s.spent.approx ? '≈ ' : ''}${usd(s.spent.usd)}`, s.spent.perRunUsd == null ? t('runsboard.tokens_today', { tokens: tok(s.spent.tokens) }) : t('runsboard.tokens_per_run', { tokens: tok(s.spent.tokens), usd: usd(s.spent.perRunUsd) }))}
      ${card('', t('runsboard.avg_duration'), dur(s.avgMinutes), s.avgRounds == null ? t(`runsboard.in_period_${rb.query.period}`) : t('runsboard.avg_rounds', { avg: num(s.avgRounds), period: t(`runsboard.in_period_${rb.query.period}`) }))}
    </section>`;
  }

  function attentionHtml(list) {
    if (!list.length) return '';
    const item = (a) => `<b>${esc(a.title)}</b> ${t(`runsboard.attention_${a.reason}`, { time: dur(a.sinceMinutes) })}`;
    const review = list.find((a) => a.reason === 'review');
    const failed = list.filter((a) => a.reason !== 'review').length;
    return `<section class="rb-attention" aria-label="${t('runsboard.needs_you')}" data-testid="runsboard-attention">
      <span class="rb-attention-badge">${t('runsboard.needs_you_n', { n: list.length })}</span>
      <span class="rb-attention-text text-cut" title="${esc(list.map((a) => a.title).join(' · '))}">${list.map(item).join(' · ')}</span>
      ${review ? `<button type="button" class="btn primary sm" data-rb-act="review" data-rb-id="${esc(review.runId)}">${t('runsboard.review')}</button>` : ''}
      ${failed ? `<button type="button" class="btn sm" data-rb-status="failed">${t('runsboard.see_failures', { count: failed })}</button>` : ''}
    </section>`;
  }

  function toolbarHtml(d) {
    const q = rb.query;
    const chips = ['all', 'running', 'waiting', 'success', 'failed'].map((s) => `<button type="button" class="chip rb-chip rb-chip-${s}${q.status === s ? ' active' : ''}" data-rb-status="${s}" aria-pressed="${q.status === s}">${t(`runsboard.status_${s}`)} <b>${d.counts[s] ?? 0}</b></button>`).join('');
    const views = ['list', 'workflow', 'timeline'].map((v) => `<button type="button" class="${rb.view === v ? 'active' : ''}" data-rb-view="${v}" aria-pressed="${rb.view === v}">${t(`runsboard.view_${v}`)}</button>`).join('');
    const wf = Select.markup(`id="rb-workflow" data-testid="runsboard-workflow" aria-label="${esc(t('runsboard.workflow'))}"`, [['all', t('runsboard.all_workflows')], ...d.workflows.map((w) => [w.id, w.name])], q.workflow);
    const origin = Select.markup(`id="rb-origin" aria-label="${esc(t('runsboard.origin'))}"`, [['all', t('runsboard.origin_all')], ...d.origins.map((o) => [o, t(`runsboard.origin_${o}`)])], q.origin);
    const period = Select.markup(`id="rb-period" aria-label="${esc(t('runsboard.period'))}"`, ['24h', '7d', '30d'].map((p) => [p, t(`runsboard.period_${p}`)]), q.period);
    return `<div class="rb-toolbar">
      <div class="rb-toolbar-row" role="group" aria-label="${t('runsboard.status')}">${chips}<span class="spacer"></span><div class="seg sm" role="group" aria-label="${t('runsboard.view')}">${views}</div></div>
      <div class="rb-toolbar-row">${wf}${origin}${period}
        <label class="check small rb-nowrap"><input type="checkbox" id="rb-sim"${q.showSim ? ' checked' : ''} /><span>${t('runsboard.simulated')}${!q.showSim && d.hiddenSim ? ` (${d.hiddenSim})` : ''}</span></label>
        <span class="spacer"></span>
        <input type="text" id="rb-search" class="rb-search" value="${esc(q.q)}" placeholder="${t('runsboard.search')}" aria-label="${t('runsboard.search')}" spellcheck="false" />
      </div>
    </div>`;
  }

  function laneHtml(lane) {
    const cols = lane.columns;
    const grid = `grid-template-columns: minmax(0, 1fr) repeat(${cols.length}, 100px) 150px 20px`;
    const head = `<div class="rb-grid-run rb-head" role="row" style="${grid}"><span>${t('runsboard.col_run')}</span>${cols.map((c) => `<span class="rb-c text-cut" title="${esc(stationName(c))}">${esc(stationName(c))}</span>`).join('')}<span>${t('runsboard.col_progress')}</span><span></span></div>`;
    const row = (r) => {
      const by = new Map(r.stations.map((st) => [st.key, st]));
      const activity = r.chip === 'waiting'
        ? `<button type="button" class="link-btn" data-rb-act="review" data-rb-id="${esc(r.id)}">${t('runsboard.open_review')}</button>`
        : r.at ? `<span class="text-cut">${esc(stationName(r.at))}${r.at.agents?.length ? ` · ${esc(r.at.agents.join(', '))}` : ''}${r.rounds > 1 ? ` · ${t('runsboard.round_n', { n: r.rounds })}` : ''}</span>` : '';
      return `<div class="rb-grid-run rb-row${r.chip === 'waiting' ? ' rb-row-waiting' : ''}${rb.selected === r.id ? ' rb-row-selected' : ''}" role="row" style="${grid}" data-rb-select="${esc(r.id)}" tabindex="0">
        <div class="fit-box"><div class="rb-title text-cut" title="${esc(r.title)}"><b>${esc(r.title)}</b></div>
          <div class="rb-meta"><span class="rb-tag rb-tag-origin">${esc(originText(r.origin))}</span>${activity}</div></div>
        ${cols.map((c) => `<span class="rb-c">${stepCell(by.get(c.key))}</span>`).join('')}
        <div class="rb-progress"><span class="rb-ring${r.chip === 'waiting' ? ' warn' : ''}" style="--p:${r.progress || 0}" role="img" aria-label="${t('runsboard.progress_pct', { n: r.progress || 0 })}">${r.progress || 0}%</span><span class="rb-progress-text">${dur(r.minutes)}<br>${usd(r.usd)}${r.tokens ? ` · ${tok(r.tokens)} tok` : ''}</span></div>
        <span class="rb-caret">${ICON.caret}</span>
      </div>`;
    };
    return `<div class="rb-lane" role="table" aria-label="${esc(lane.name)}"><div class="rb-lane-head"><b>${esc(lane.name)}</b><span class="muted small">${t('runsboard.n_runs', { count: lane.runs.length })}</span></div>${head}${lane.runs.map(row).join('')}</div>`;
  }
  function runningHtml(lanes) {
    const all = lanes.flatMap((l) => l.runs);
    const left = all.reduce((m, r) => Math.max(m, r.leftMinutes || 0), 0);
    return `<section class="rb-card" aria-label="${t('runsboard.in_progress')}" data-testid="runsboard-running">
      <div class="rb-card-head"><b>${t('runsboard.in_progress')}</b>${all.length ? `<span class="muted small">${left ? t('runsboard.in_progress_line', { count: all.length, eta: dur(left) }) : t('runsboard.n_runs', { count: all.length })}</span>` : ''}</div>
      ${all.length ? lanes.map(laneHtml).join('') : `<p class="muted small rb-empty">${t('runsboard.nothing_running')}</p>`}
    </section>`;
  }

  function doneRow(r, child = false) {
    const parent = !!r.children?.length;
    const open = parent && rb.open.has(r.id);
    const sub = r.failure ? `<span class="rb-bad">${esc(failureLine(r.failure))}${r.rounds > 1 ? ` · ${roundsText(r.rounds)}` : ''}</span>`
      : parent ? t('runsboard.children_line', { n: r.children.length, ok: r.children.filter((c) => c.chip === 'success').length, failed: r.children.filter((c) => c.chip === 'failed').length, time: time(r.startedAt) })
        : [child ? '' : esc(r.workflowName || ''), child ? '' : esc(originText(r.origin)), roundsText(r.rounds), child ? '' : time(r.startedAt)].filter(Boolean).join(' · ');
    const delta = r.estimateDeltaPct == null ? '' : `<br><span class="${r.estimateDeltaPct <= 0 ? 'rb-ok' : 'rb-warn'}" title="${t('runsboard.vs_median')}">${t('runsboard.vs_estimate', { pct: `${r.estimateDeltaPct > 0 ? '+' : '−'}${Math.abs(r.estimateDeltaPct)}%` })}</span>`;
    const tokens = r.tokens && !child ? `<br><span class="muted">${tok(r.tokens)} tok</span>` : '';
    return `<div class="rb-grid-done rb-row${parent ? ' rb-row-parent' : ''}${rb.selected === r.id ? ' rb-row-selected' : ''}" role="row" data-rb-select="${esc(r.id)}" tabindex="0">
      <span>${pill(r.status)}</span>
      <div class="fit-box${child ? ' rb-child' : ''}"><div class="rb-title text-cut" title="${esc(r.title)}">${parent ? `<button type="button" class="rb-fold${open ? ' open' : ''}" data-rb-fold="${esc(r.id)}" aria-expanded="${open}" aria-label="${t(open ? 'runsboard.fold' : 'runsboard.unfold')}">${ICON.caret}</button>` : ''}<b>${esc(r.title)}</b></div>
        <div class="rb-sub text-cut">${sub}</div></div>
      <span>${miniSteps(r)}</span>
      <span class="mono small">${dur(r.minutes)}${delta}</span>
      <span class="mono small">${r.usdApprox ? '≈ ' : ''}${usd(r.usd)}${tokens}</span>
      <span class="small rb-result">${result(r)}</span>
    </div>${open ? r.children.map((c) => doneRow(c, true)).join('') : ''}`;
  }

  function doneHtml(groups) {
    const head = `<div class="rb-grid-done rb-head" role="row"><span>${t('runsboard.col_status')}</span><span>${t('runsboard.col_run')}</span><span>${t('runsboard.col_steps')}</span><span>${t('runsboard.col_duration')}</span><span>${t('runsboard.col_cost')}</span><span>${t('runsboard.col_result')}</span></div>`;
    const dayName = (g) => (g.day === 'today' || g.day === 'yesterday' ? t(`runsboard.day_${g.day}`) : window.TimeZone ? TimeZone.formatLocale(TimeZone.startOfDayKey(g.key, TimeZone.current()) + 12 * 36e5, { weekday: 'short', day: '2-digit', month: '2-digit' }, TimeZone.current()) : g.key);
    const totals = (g) => t('runsboard.day_totals', { count: g.totals.runs, ok: g.totals.success, failed: g.totals.failed, usd: usd(g.totals.usd) });
    const group = (g, i) => (g.collapsed
      ? `<div class="rb-day"><b>${esc(dayName(g))}</b><span>${totals(g)}</span><button type="button" class="link-btn" data-rb-day="${esc(g.key)}">${t('runsboard.show')}</button></div>`
      : `${i ? `<div class="rb-day rb-day-open"><b>${esc(dayName(g))}</b><span>${totals(g)}</span></div>` : ''}${head}${g.runs.map((r) => doneRow(r)).join('')}`);
    const first = groups[0];
    return `<section class="rb-card" aria-label="${t('runsboard.finished')}" data-testid="runsboard-done">
      <div class="rb-card-head"><b>${t('runsboard.finished')}</b>${first ? `<span class="muted small">${esc(dayName(first))} · ${totals(first)}</span>` : ''}</div>
      ${groups.length ? `<div role="table">${groups.map(group).join('')}</div>` : `<p class="muted small rb-empty">${t('runsboard.nothing_matches')}</p>`}
    </section>`;
  }

  function detailHtml(d) {
    if (!d) return `<aside class="rb-detail" aria-label="${t('runsboard.detail')}" data-testid="runsboard-detail"><p class="muted small">${t('runsboard.pick_a_run')}</p></aside>`;
    const kv = (k, v) => `<div class="rb-kv"><span class="rb-lbl">${k}</span><span class="mono">${v}</span></div>`;
    const icon = (s) => (s === 'done' ? `<span class="rb-dot ok">${ICON.check}</span>` : s === 'failed' ? `<span class="rb-dot bad">${ICON.cross}</span>` : s === 'running' || s === 'waiting' ? '<span class="rb-dot live"></span>' : s === 'stopped' ? '<span class="rb-dot stop"></span>' : '<span class="rb-dot"></span>');
    const who = (x) => x.agents.filter((a) => !a.human).map((a) => `${esc(a.name)}${a.model ? ` (${esc(a.model)})` : ''}`).join(', ');
    const step = (x) => `<li class="rb-tl${x.state === 'pending' ? ' muted' : ''}">${icon(x.state)}<div class="fit-box">
      <div><b>${esc(stationName(x))}</b>${who(x) ? ` · ${who(x)}` : ''}</div>
      <div class="rb-tl-sub${x.state === 'failed' ? ' rb-bad' : ''}">${[x.state === 'pending' ? t('runsboard.state_pending') : '', x.minutes != null ? dur(x.minutes) : '', x.usd ? usd(x.usd) : '', x.round > 1 ? t('runsboard.round_n', { n: x.round }) : '', x.failure ? esc(failureLine(x.failure)) : ''].filter(Boolean).join(' · ')}</div>
      ${x.failure?.tests?.length ? `<pre class="rb-log">${x.failure.tests.map((s) => `✕ ${esc(s)}`).join('\n')}</pre>` : ''}</div></li>`;
    const pr = d.pr?.url ? `<a href="${esc(d.pr.url)}" target="_blank" rel="noopener" class="btn sm">${t('runsboard.open_pr', { pr: d.pr.number })}</a>` : '';
    return `<aside class="rb-detail" aria-label="${t('runsboard.detail')}" data-testid="runsboard-detail">
      <div class="rb-detail-top">${pill(d.status)}<span class="mono small muted text-cut" title="${esc(d.id)}">${esc(d.id)}</span></div>
      <h2 class="rb-detail-title">${esc(d.title)}</h2>
      <div class="rb-detail-sub muted small">${esc(d.workflowName || '')} · ${esc(originText(d.origin))}</div>
      <div class="rb-kvs">${kv(t('runsboard.col_duration'), dur(d.minutes))}${kv(t('runsboard.col_cost'), usd(d.usd))}${kv(t('runsboard.col_rounds'), d.rounds || '—')}</div>
      <div class="rb-lbl">${t('runsboard.timeline')}</div>
      ${d.timeline.length ? `<ol class="rb-timeline">${d.timeline.map(step).join('')}</ol>` : `<p class="muted small">${t('runsboard.no_steps')}</p>`}
      ${!d.timeline.some((x) => x.failure) && d.failure ? `<p class="small rb-bad">${esc(failureLine(d.failure))}</p>` : ''}
      <div class="rb-detail-actions">
        ${d.status === 'waiting' ? `<button type="button" class="btn primary sm" data-rb-act="review" data-rb-id="${esc(d.id)}">${t('runsboard.review')}</button>` : ''}
        ${d.resumable ? `<button type="button" class="btn primary sm" data-rb-act="retry" data-rb-id="${esc(d.id)}">${t('runsboard.retry')}</button>` : ''}
        <button type="button" class="btn sm" data-rb-act="open" data-rb-id="${esc(d.id)}">${t('runsboard.open')}</button>
        ${pr}
      </div>
    </aside>`;
  }

  // ---- drawing and reading -----------------------------------------------------------------------
  function render() {
    const box = $('#runsboard-body');
    if (!box) return;
    const d = rb.data;
    if (!d) { box.innerHTML = rb.error ? `<p class="error small">${esc(rb.error)}</p>` : `<p class="muted small">${t('runsboard.loading')}</p>`; return; }
    const focus = document.activeElement?.id;
    box.innerHTML = `${rb.error ? `<p class="error small">${esc(rb.error)}</p>` : ''}${summaryHtml(d.summary)}${attentionHtml(d.attention)}${toolbarHtml(d)}${runningHtml(d.running)}
      <div class="rb-split">${doneHtml(d.done)}${detailHtml(rb.detail)}</div>`;
    if (focus === 'rb-search') { const s = $('#rb-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
  const firstRun = (d) => d.running[0]?.runs[0]?.id || d.done.find((g) => g.runs.length)?.runs[0]?.id || null;
  async function load() {
    const seq = ++rb.seq;
    try {
      const data = await D().load(rb.query);
      if (seq !== rb.seq) return; // a newer read won
      if (!rb.selected) rb.selected = firstRun(data);
      const detail = rb.selected ? await D().detail(rb.selected) : null;
      if (seq !== rb.seq) return;
      rb.data = data;
      rb.detail = detail;
      rb.error = null;
    } catch (e) {
      if (seq !== rb.seq) return;
      rb.error = t('runsboard.could_not_read', { error: errMsg(e) });
    }
    render();
  }
  async function select(id) {
    rb.selected = id;
    try { rb.detail = await D().detail(id); } catch (e) { rb.detail = null; showToast(t('runsboard.could_not_read', { error: errMsg(e) })); }
    render();
  }
  async function act(action, id) {
    try {
      if (action === 'open') return showRun(id);
      if (action === 'review') return state.runs.has(id) ? openGateOf(id) : showRun(id);
      if (action === 'retry') return window.openResumeDialog ? window.openResumeDialog(id) : showRun(id);
      if (action === 'new_run') return openDrawer();
      if (action === 'open_folder') return await api.openPath(state.ws.workflows);
    } catch (e) { showToast(t('runsboard.action_failed'), errMsg(e)); }
    return null;
  }

  function wire() {
    const box = $('#runsboard-body');
    box.addEventListener('click', (e) => {
      if (e.target.closest('a[href]')) return; // a PR link opens outside
      const el = e.target.closest('[data-rb-status],[data-rb-view],[data-rb-fold],[data-rb-day],[data-rb-act],[data-rb-select]');
      if (!el) return;
      if (el.dataset.rbStatus) { rb.query.status = el.dataset.rbStatus; return load(); }
      if (el.dataset.rbView) {
        rb.view = el.dataset.rbView;
        if (rb.view !== 'list') showToast(t('runsboard.view_not_ready'));
        return render();
      }
      if (el.dataset.rbFold) { const id = el.dataset.rbFold; rb.open.has(id) ? rb.open.delete(id) : rb.open.add(id); return render(); }
      if (el.dataset.rbDay) { rb.query.days = [...new Set([...rb.query.days, el.dataset.rbDay])]; return load(); }
      if (el.dataset.rbAct) return act(el.dataset.rbAct, el.dataset.rbId || null);
      return select(el.dataset.rbSelect);
    });
    box.addEventListener('keydown', (e) => {
      const row = e.target.closest('[data-rb-select]');
      if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(row.dataset.rbSelect); }
    });
    box.addEventListener('change', (e) => {
      const id = e.target.id;
      if (id === 'rb-workflow') rb.query.workflow = e.target.value;
      else if (id === 'rb-origin') rb.query.origin = e.target.value;
      else if (id === 'rb-period') { rb.query.period = e.target.value; rb.query.days = []; }
      else if (id === 'rb-sim') rb.query.showSim = e.target.checked;
      else return;
      load();
    });
    let timer = null;
    box.addEventListener('input', (e) => {
      if (e.target.id !== 'rb-search') return;
      clearTimeout(timer);
      timer = setTimeout(() => { rb.query.q = e.target.value; load(); }, 250);
    });
  }
  // reads again every REFRESH_MS while the screen shows (a read is local: the run index and the live runs)
  function startRefresh() {
    clearInterval(rb.timer);
    rb.timer = setInterval(() => {
      if (state.view !== 'runsboard') { clearInterval(rb.timer); rb.timer = null; return; }
      if (!document.hidden) load();
    }, REFRESH_MS);
  }

  registerView({
    id: 'runsboard',
    nav: {
      // lab (#215): in the menu only in Developer mode
      label: 'Runs v2', order: 61.5, group: 'workflows', lab: true, title: 'The redesigned Runs screen',
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 14h3M8 17h6" /></svg>',
    },
    markup: () => `
      <section id="view-runsboard" class="view hidden">
        <div class="page-head">
          <div>
            <h1>${t('runsboard.title')}</h1>
            <p class="muted small">${t('runsboard.hint')}</p>
          </div>
          <div class="row rb-head-actions">
            <button type="button" class="btn ghost" data-rb-act="open_folder">${t('runsboard.open_folder')}</button>
            <button type="button" class="btn primary" data-rb-act="new_run">${t('runsboard.new_run')}</button>
          </div>
        </div>
        <div id="runsboard-body" class="rb-body" data-testid="runsboard"></div>
      </section>`,
    mount() {
      wire();
      $('#view-runsboard .rb-head-actions').addEventListener('click', (e) => {
        const b = e.target.closest('[data-rb-act]');
        if (b) act(b.dataset.rbAct);
      });
    },
    show: () => { render(); load(); startRefresh(); },
  });
})();
