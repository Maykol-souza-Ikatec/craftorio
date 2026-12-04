// Runs board (LAB, Workflows › Runs (new)): the redesigned Runs screen, drawn from mock data while its
// rules are written. Everything it shows comes from window.RunsBoardData (runsboard-data.js), whose
// load / detail / act are the only places to swap for real calls. The screen: a summary strip (now,
// waiting for you, last 24 h, spent today, average duration), the "Needs you" band, the status chips
// and filters, the runs in progress as a step table (the Roadmap's columns and pills), the finished
// runs by day (a parent's children folded under it) and the selected run's detail with its timeline.
// Clicks work (filters, selection, folding) but actions only toast: they have no rules yet.
// Registers itself with registerView (view-registry.js); uses app.js globals ($, esc, state,
// showToast), StatusPill and Select.
(() => {
  const D = () => window.RunsBoardData;
  const rb = { query: { status: 'all', workflow: 'all', origin: 'all', period: '24h', q: '', showSim: false }, data: null, detail: null, selected: '20261203-2150-run202', open: new Set(['20261203-2149-delivery']), view: 'list', seq: 0 };

  // ---- formats ---------------------------------------------------------------------------------
  const num = (n) => I18n.formatNumber(n);
  const usd = (n) => (n == null ? '—' : I18n.formatCost(n));
  const tok = (n) => (n == null ? '—' : I18n.formatTokens(n));
  const dur = (m) => (m == null ? '—' : m < 60 ? t('runsboard.minutes', { n: m }) : t('runsboard.hours_minutes', { h: Math.floor(m / 60), m: m % 60 }));
  const time = (iso) => new Date(iso).toLocaleTimeString(I18n.getLanguage(), { hour: '2-digit', minute: '2-digit' });
  const issue = (r) => (r.issue ? `<span class="rb-issue">#${r.issue}</span> ` : '');
  const workflowName = (id) => id.split('-').map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
  const pill = (status) => (status === 'waiting' ? StatusPill.statusPill('running', { waiting: true }) : StatusPill.statusPill(status));
  const ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>',
    caret: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>',
  };

  // ---- parts -----------------------------------------------------------------------------------
  function stepCell(state) {
    if (state === 'skipped') return `<span class="rb-step-skip" title="${t('runsboard.step_skipped')}">—</span>`;
    if (state === 'done') return `<span class="rb-dot ok" title="${t('runsboard.step_done')}">${ICON.check}</span>`;
    if (state === 'failed') return `<span class="rb-dot bad" title="${t('runsboard.step_failed')}">${ICON.cross}</span>`;
    if (state === 'running') return pill('running');
    if (state === 'waiting') return pill('waiting');
    return `<span class="rb-dot" title="${t('runsboard.step_pending')}"></span>`;
  }
  function miniSteps(r) {
    if (r.children) {
      const seg = r.children.map((c) => `<span class="rb-seg rb-seg-${esc(c.status)}"></span>`).join('');
      return `<span class="rb-segs" title="${esc(t('runsboard.children_bar', { n: r.children.length }))}">${seg}</span>`;
    }
    return `<span class="rb-mini">${Object.values(r.steps || {}).filter((s) => s !== 'skipped').map((s) => `<span class="rb-dot sm ${s === 'done' ? 'ok' : s === 'failed' ? 'bad' : ''}"></span>`).join('')}</span>`;
  }
  function originChip(r) {
    const o = r.origin || {};
    const label = o.kind === 'roadmap' ? t('runsboard.origin_roadmap_stage', { stage: o.stage }) : t(`runsboard.origin_${o.kind || 'manual'}`);
    return label;
  }
  function result(r) {
    const x = r.result || {};
    if (x.kind === 'pr_merged') return `<button type="button" class="link-btn" data-rb-act="open_pr" data-rb-id="${esc(r.id)}">${t('runsboard.pr_merged', { pr: x.pr })}</button>`;
    if (x.kind === 'pr_open') return `<button type="button" class="link-btn" data-rb-act="open_pr" data-rb-id="${esc(r.id)}">${t('runsboard.pr_open', { pr: x.pr })}</button>`;
    if (x.kind === 'children') return `<span class="${x.delivered < x.total ? 'rb-bad' : 'rb-ok'}">${t('runsboard.delivered_of', { n: x.delivered, total: x.total })}</span>`;
    return `<span class="muted">${t('runsboard.no_pr')}</span>`;
  }
  function roundsText(n) { return n == null ? '' : t('runsboard.rounds', { count: n }); }

  function summaryHtml(s) {
    const rate = Math.round((s.last24h.success / Math.max(1, s.last24h.success + s.last24h.failed)) * 100);
    const card = (cls, head, big, foot, extra = '') => `<div class="rb-kpi ${cls}"><div class="rb-kpi-head">${head}</div><div class="rb-kpi-big">${big}</div>${extra}<div class="rb-kpi-foot">${foot}</div></div>`;
    return `<section class="rb-summary" aria-label="${t('runsboard.summary')}" data-testid="runsboard-summary">
      ${card('', t('runsboard.now'), t('runsboard.n_running', { n: s.running }), t('runsboard.agents_and_queue', { agents: s.activeAgents, queued: s.queued }))}
      ${card('rb-kpi-warn', t('runsboard.waiting_for_you'), t('runsboard.n_runs', { count: s.waiting.count }), t('runsboard.waiting_since', { time: dur(s.waiting.sinceMin), step: t(`runsboard.step_${s.waiting.step}`) }))}
      ${card('', t('runsboard.last_24h'), `${s.last24h.success} <small class="rb-ok">${t('runsboard.word_success')}</small> · ${s.last24h.failed} <small class="rb-bad">${t('runsboard.word_failed')}</small>`,
        t('runsboard.success_rate', { rate, prev: s.last24h.prevRate }), `<div class="rb-bar" role="img" aria-label="${t('runsboard.success_rate_short', { rate })}"><span style="width:${rate}%"></span></div>`)}
      ${card('', t('runsboard.spent_today'), usd(s.spent.usd), t('runsboard.tokens_per_run', { tokens: tok(s.spent.tokens), usd: usd(s.spent.perRunUsd) }))}
      ${card('', t('runsboard.avg_duration'), dur(s.avgMinutes), t('runsboard.avg_rounds', { avg: num(s.avgRounds), target: num(s.targetRounds) }))}
    </section>`;
  }

  function attentionHtml(list) {
    if (!list.length) return '';
    const item = (a) => `<b>#${a.issue} ${esc(a.title)}</b> ${t(`runsboard.attention_${a.reason}`, { time: dur(a.sinceMin) })}`;
    const review = list.find((a) => a.reason === 'review');
    const failed = list.filter((a) => a.reason !== 'review').length;
    return `<section class="rb-attention" aria-label="${t('runsboard.needs_you')}" data-testid="runsboard-attention">
      <span class="rb-attention-badge">${t('runsboard.needs_you_n', { n: list.length })}</span>
      <span class="rb-attention-text text-cut">${list.map(item).join(' · ')}</span>
      ${review ? `<button type="button" class="btn primary sm" data-rb-act="review" data-rb-id="${esc(review.runId)}">${t('runsboard.review_n', { issue: review.issue })}</button>` : ''}
      ${failed ? `<button type="button" class="btn sm" data-rb-act="retry_failed">${t('runsboard.retry_failed', { count: failed })}</button>` : ''}
    </section>`;
  }

  function toolbarHtml(d) {
    const q = rb.query;
    const chips = ['all', 'running', 'waiting', 'success', 'failed'].map((s) => `<button type="button" class="chip rb-chip rb-chip-${s}${q.status === s ? ' active' : ''}" data-rb-status="${s}" aria-pressed="${q.status === s}">${t(`runsboard.status_${s}`)} <b>${d.counts[s] ?? 0}</b></button>`).join('');
    const views = ['list', 'workflow', 'timeline'].map((v) => `<button type="button" class="${rb.view === v ? 'active' : ''}" data-rb-view="${v}" aria-pressed="${rb.view === v}">${t(`runsboard.view_${v}`)}</button>`).join('');
    const wf = Select.markup('id="rb-workflow" data-testid="runsboard-workflow" aria-label="' + esc(t('runsboard.workflow')) + '"', [['all', t('runsboard.all_workflows')], ...d.workflows.map((w) => [w, workflowName(w)])], q.workflow);
    const origin = Select.markup('id="rb-origin" aria-label="' + esc(t('runsboard.origin')) + '"', [['all', t('runsboard.origin_all')], ...d.origins.map((o) => [o, t(`runsboard.origin_${o}`)])], q.origin);
    const period = Select.markup('id="rb-period" aria-label="' + esc(t('runsboard.period')) + '"', ['24h', '7d', '30d'].map((p) => [p, t(`runsboard.period_${p}`)]), q.period);
    return `<div class="rb-toolbar">
      <div class="rb-toolbar-row" role="group" aria-label="${t('runsboard.status')}">${chips}<span class="spacer"></span><div class="seg sm" role="group" aria-label="${t('runsboard.view')}">${views}</div></div>
      <div class="rb-toolbar-row">${wf}${origin}${period}
        <label class="check small"><input type="checkbox" id="rb-sim"${q.showSim ? ' checked' : ''} /><span>${t('runsboard.simulated')}</span></label>
        <span class="spacer"></span>
        <input type="text" id="rb-search" class="rb-search" value="${esc(q.q)}" placeholder="${t('runsboard.search')}" aria-label="${t('runsboard.search')}" spellcheck="false" />
      </div>
    </div>`;
  }

  function runningHtml(list) {
    const S = D().STEPS;
    const head = `<div class="rb-grid-run rb-head" role="row"><span>${t('runsboard.col_run')}</span>${S.map((s) => `<span class="rb-c">${t(`runsboard.step_${s}`)}</span>`).join('')}<span>${t('runsboard.col_progress')}</span><span></span></div>`;
    const row = (r) => `<div class="rb-grid-run rb-row${r.waiting ? ' rb-row-waiting' : ''}${rb.selected === r.id ? ' rb-row-selected' : ''}" role="row" data-rb-select="${esc(r.id)}" tabindex="0">
      <div class="fit-box"><div class="rb-title text-cut" title="${esc(r.title)}">${issue(r)}<b>${esc(r.title)}</b></div>
        <div class="rb-meta"><span class="rb-tag rb-tag-origin">${esc(workflowName(r.workflow).replace(/^Software development /, 'Dev '))} · ${esc(originChip(r))}</span>
        ${r.waiting ? `<button type="button" class="link-btn" data-rb-act="review" data-rb-id="${esc(r.id)}">${t('runsboard.open_review')}</button><span>·</span><button type="button" class="link-btn" data-rb-act="skip_review" data-rb-id="${esc(r.id)}">${t('runsboard.skip_review')}</button>`
    : `<span class="text-cut">${t(`runsboard.activity_${r.activity}`)} · ${roundsText(r.rounds)}</span>`}</div></div>
      ${S.map((s) => `<span class="rb-c">${stepCell(r.steps[s])}</span>`).join('')}
      <div class="rb-progress"><span class="rb-ring${r.waiting ? ' warn' : ''}" style="--p:${r.progress}" role="img" aria-label="${t('runsboard.progress_pct', { n: r.progress })}">${r.progress}%</span><span class="rb-progress-text">${dur(r.minutes)}<br>${usd(r.usd)} · ${tok(r.tokens)} tok</span></div>
      <span class="rb-caret">${ICON.caret}</span>
    </div>`;
    const eta = list.reduce((m, r) => Math.max(m, r.etaMinutes || 0), 0);
    return `<section class="rb-card" aria-label="${t('runsboard.in_progress')}" data-testid="runsboard-running">
      <div class="rb-card-head"><b>${t('runsboard.in_progress')}</b>${list.length ? `<span class="muted small">${t('runsboard.in_progress_line', { count: list.length, eta: dur(eta) })}</span>` : ''}</div>
      ${list.length ? `<div role="table">${head}${list.map(row).join('')}</div>` : `<p class="muted small rb-empty">${t('runsboard.nothing_running')}</p>`}
    </section>`;
  }

  function doneRow(r, child = false) {
    const parent = !!r.children;
    const open = parent && rb.open.has(r.id);
    const sub = r.error === 'tests' ? `<span class="rb-bad">${t('runsboard.failed_tests_line', { count: r.rounds })}</span>`
      : parent ? t('runsboard.children_line', { n: r.children.length, ok: r.children.filter((c) => c.status === 'success').length, failed: r.children.filter((c) => c.status === 'failed').length, time: time(r.startedAt) })
        : child ? roundsText(r.rounds) : `${esc(workflowName(r.workflow))} · ${esc(originChip(r))} · ${roundsText(r.rounds)} · ${time(r.startedAt)}`;
    const delta = r.estimateDeltaPct == null ? '' : `<br><span class="${r.estimateDeltaPct <= 0 ? 'rb-ok' : 'rb-warn'}">${t('runsboard.vs_estimate', { pct: `${r.estimateDeltaPct > 0 ? '+' : '−'}${Math.abs(r.estimateDeltaPct)}%` })}</span>`;
    const tokens = r.tokens && !child ? `<br><span class="muted">${tok(r.tokens)} tok</span>` : '';
    return `<div class="rb-grid-done rb-row${parent ? ' rb-row-parent' : ''}${rb.selected === r.id ? ' rb-row-selected' : ''}" role="row" data-rb-select="${esc(r.id)}" tabindex="0">
      <span>${pill(r.status)}</span>
      <div class="fit-box${child ? ' rb-child' : ''}"><div class="rb-title text-cut" title="${esc(r.title)}">${parent ? `<button type="button" class="rb-fold${open ? ' open' : ''}" data-rb-fold="${esc(r.id)}" aria-expanded="${open}" aria-label="${t(open ? 'runsboard.fold' : 'runsboard.unfold')}">${ICON.caret}</button>` : ''}${issue(r)}<b>${esc(r.title)}</b></div>
        <div class="rb-sub text-cut">${sub}</div></div>
      <span>${miniSteps(r)}</span>
      <span class="mono small">${dur(r.minutes)}${delta}</span>
      <span class="mono small">${usd(r.usd)}${tokens}</span>
      <span class="small rb-result">${result(r)}</span>
    </div>${open ? r.children.map((c) => doneRow(c, true)).join('') : ''}`;
  }

  function doneHtml(groups) {
    const today = groups[0];
    const rest = groups.slice(1);
    const head = `<div class="rb-grid-done rb-head" role="row"><span>${t('runsboard.col_status')}</span><span>${t('runsboard.col_run')}</span><span>${t('runsboard.col_steps')}</span><span>${t('runsboard.col_duration')}</span><span>${t('runsboard.col_cost')}</span><span>${t('runsboard.col_result')}</span></div>`;
    return `<section class="rb-card" aria-label="${t('runsboard.finished')}" data-testid="runsboard-done">
      <div class="rb-card-head"><b>${t('runsboard.finished')}</b><span class="muted small">${t('runsboard.day_line', { day: t(`runsboard.day_${today.day}`), count: today.totals.runs, usd: usd(today.totals.usd) })}</span></div>
      ${today.runs.length ? `<div role="table">${head}${today.runs.map((r) => doneRow(r)).join('')}</div>` : `<p class="muted small rb-empty">${t('runsboard.nothing_matches')}</p>`}
      ${rest.map((g) => `<div class="rb-day"><b>${t(`runsboard.day_${g.day}`)}</b><span>${t('runsboard.day_totals', { count: g.totals.runs, ok: g.totals.success, failed: g.totals.failed, usd: usd(g.totals.usd) })}</span><button type="button" class="link-btn" data-rb-act="show_day">${t('runsboard.show')}</button></div>`).join('')}
    </section>`;
  }

  function noteText(n) {
    if (!n) return '';
    return t(`runsboard.note_${n.key}`, n);
  }
  function detailHtml(d) {
    if (!d) return `<aside class="rb-detail" aria-label="${t('runsboard.detail')}"><p class="muted small">${t('runsboard.pick_a_run')}</p></aside>`;
    const kv = (k, v, cls = '') => `<div class="rb-kv"><span class="rb-lbl">${k}</span><span class="mono ${cls}">${v}</span></div>`;
    const icon = (s) => (s === 'done' ? `<span class="rb-dot ok">${ICON.check}</span>` : s === 'failed' ? `<span class="rb-dot bad">${ICON.cross}</span>` : s === 'running' || s === 'waiting' ? `<span class="rb-dot live"></span>` : '<span class="rb-dot"></span>');
    const step = (x) => `<li class="rb-tl${x.state === 'pending' ? ' muted' : ''}">${icon(x.state)}<div class="fit-box">
      <div><b>${t(`runsboard.step_${x.step}`)}</b>${x.agent ? ` · ${esc(x.agent)}${x.model ? ` (${esc(x.model)})` : ''}` : ''}</div>
      <div class="rb-tl-sub${x.state === 'failed' ? ' rb-bad' : ''}">${[x.minutes != null ? dur(x.minutes) : '', x.usd != null ? usd(x.usd) : '', noteText(x.note)].filter(Boolean).join(' · ')}</div>
      ${x.log?.length ? `<pre class="rb-log">${x.log.map(esc).join('\n')}</pre>` : ''}</div></li>`;
    return `<aside class="rb-detail" aria-label="${t('runsboard.detail')}" data-testid="runsboard-detail">
      <div class="rb-detail-top">${pill(d.status)}<span class="mono small muted text-cut" title="${esc(d.runId)}">${esc(d.runId)}</span></div>
      <h2 class="rb-detail-title">${issue(d)}${esc(d.title)}</h2>
      <div class="rb-kvs">${kv(t('runsboard.col_duration'), dur(d.minutes))}${kv(t('runsboard.col_cost'), usd(d.usd))}${kv(t('runsboard.col_rounds'), d.rounds == null ? '—' : `${d.rounds} / ${d.maxRounds}`, d.rounds >= d.maxRounds ? 'rb-warn' : '')}</div>
      <div class="rb-lbl">${t('runsboard.timeline')}</div>
      <ol class="rb-timeline">${d.timeline.map(step).join('')}</ol>
      <div class="rb-detail-actions">
        ${d.status === 'failed' ? `<button type="button" class="btn primary sm" data-rb-act="retry" data-rb-id="${esc(d.id)}">${t('runsboard.retry')}</button>` : ''}
        <button type="button" class="btn sm" data-rb-act="open" data-rb-id="${esc(d.id)}">${t('runsboard.open')}</button>
        <button type="button" class="btn sm" data-rb-act="diff" data-rb-id="${esc(d.id)}">${t('runsboard.view_diff')}</button>
      </div>
    </aside>`;
  }

  // ---- drawing and reading -----------------------------------------------------------------------
  function render() {
    const box = $('#runsboard-body');
    if (!box) return;
    const d = rb.data;
    if (!d) { box.innerHTML = `<p class="muted small">${t('runsboard.loading')}</p>`; return; }
    const focus = document.activeElement?.id;
    box.innerHTML = `${summaryHtml(d.summary)}${attentionHtml(d.attention)}${toolbarHtml(d)}${runningHtml(d.running)}
      <div class="rb-split">${doneHtml(d.done)}${detailHtml(rb.detail)}</div>`;
    if (focus === 'rb-search') { const s = $('#rb-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
  async function load() {
    const seq = ++rb.seq;
    const data = await D().load(rb.query);
    const detail = rb.selected ? await D().detail(rb.selected) : null;
    if (seq !== rb.seq) return; // a newer read won
    rb.data = data;
    rb.detail = detail;
    render();
  }
  async function select(id) {
    rb.selected = id;
    rb.detail = await D().detail(id);
    render();
  }
  async function act(action, id) {
    await D().act(action, id);
    showToast(t('runsboard.mock_action'), t(`runsboard.action_${action}`));
  }

  function wire() {
    const box = $('#runsboard-body');
    box.addEventListener('click', (e) => {
      const el = e.target.closest('[data-rb-status],[data-rb-view],[data-rb-fold],[data-rb-act],[data-rb-select]');
      if (!el) return;
      if (el.dataset.rbStatus) { rb.query.status = el.dataset.rbStatus; return load(); }
      if (el.dataset.rbView) {
        rb.view = el.dataset.rbView;
        if (rb.view !== 'list') showToast(t('runsboard.mock_action'), t('runsboard.view_not_ready'));
        return render();
      }
      if (el.dataset.rbFold) { const id = el.dataset.rbFold; rb.open.has(id) ? rb.open.delete(id) : rb.open.add(id); return render(); }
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
      else if (id === 'rb-period') rb.query.period = e.target.value;
      else if (id === 'rb-sim') rb.query.showSim = e.target.checked;
      else return;
      load();
    });
    let timer = null;
    box.addEventListener('input', (e) => {
      if (e.target.id !== 'rb-search') return;
      clearTimeout(timer);
      timer = setTimeout(() => { rb.query.q = e.target.value; load(); }, 200);
    });
  }

  registerView({
    id: 'runsboard',
    nav: {
      // lab (#215): in the menu only in Developer mode
      label: 'Runs v2', order: 61.5, group: 'workflows', lab: true, title: 'The redesigned Runs screen, on demo data',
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
            <span class="badge" data-testid="runsboard-source">${t('runsboard.demo_data')}</span>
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
    show: () => { render(); load(); },
  });
})();
