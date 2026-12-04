// @ts-check
// Releases LAB (proto/2, behind Developer mode): the redesign of the Releases screen drawn on mocked
// data, ready for the rules to come. Everything it shows comes from window.ReleasesSource
// (releases-source.js: the engine's releases:overview, or the mock of releases-mock.js, whose shapes
// the engine keeps; the "Data" switch picks the mock); this file only draws them and answers the
// clicks that change what is shown (the flow, the issue filter, the notes' tabs, the comparison, a
// release's issues / notes / summary). On the engine's data the actions are the Releases screen's own
// channels (ACTIONS): run the checks (releases:start), the notes (releases:notes, saved when the field
// is left; Regenerate empties them), Hold and Promote of a candidate (releases:hold / releases:promote,
// in this view's dialog), a run, the map, the roadmap. What the engine does not keep yet (the train,
// a release per merge) says so in a toast; on the mock every action only says it is a prototype.
//
// Sections, top to bottom: the indicators; the steps of the release; what comes next, drawn by the
// project's release flow (milestone: the roadmap's release; per_merge: the release going out and the
// merges queued; train: the next departure; rc_stable: the candidates and the promotion); the shipped
// releases as a timeline. "Compare" opens a second page: any two releases, or a release and the next.
// The design: the Claude Design canvas "Craftorio — Releases (proposta)".
// Registers itself with registerView (view-registry.js); uses app.js globals ($, esc, t, dateOf,
// uiLocale, showToast, markdownHtml) and window.CurrentProject.

(() => {
  const FLOWS = ['milestone', 'per_merge', 'train', 'rc_stable'];
  const NEXT = '__next__';
  /** @type {{ data: any, flow: string | null, flowPicked?: string, filter: string, notesTab: string, page: string, base: string | null, target: string | null, useMock: boolean, open: Record<string, string>, summaries: Record<string, string>, summaryErrors: Record<string, string>, promote: any, busy: boolean, version: string | null, loadedKey: string }} */
  const lab = { data: null, flow: null, filter: 'all', notesTab: 'preview', page: 'main', base: null, target: null, useMock: false, open: {}, summaries: {}, summaryErrors: {}, promote: null, busy: false, version: null, loadedKey: '' };
  const source = () => (lab.useMock ? window.ReleasesMock : window.ReleasesSource);
  const dash = '—';
  const BUMPS = ['patch', 'minor', 'major'];
  // a version as shown: one leading "v" (a recorded "v1.6.0" never becomes "vv1.6.0")
  const vname = (s) => `v${String(s || '').replace(/^v/i, '')}`;
  // the version the release checks start with: the owner's (typed or picked), else the roadmap's name, else the suggestion
  const versionField = (v) => (lab.version != null ? lab.version : v.named || v.suggested || '');

  const money = (n) => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
  const num = (n) => new Intl.NumberFormat(uiLocale()).format(Number(n) || 0);
  const pct = (part, whole) => (whole ? Math.max(2, Math.round((part / whole) * 100)) : 0);
  const issueById = (n) => (lab.data?.next?.issues || []).find((i) => i.number === n);
  const KIND_TONE = { bug: 'red', enhancement: 'info', breaking: 'orange', security: 'orange' };
  const AREA_TONE = ['accent', 'purple', 'green', 'amber', 'info'];

  const chip = (text, tone = '') => `<span class="rl-chip${tone ? ` rl-${tone}` : ''}">${text}</span>`;
  const exampleChip = (on) => (on ? chip(t('releases_lab.example'), 'muted') : '');
  const mockBtn = (label, name, cls = '', arg = '') => `<button type="button" class="btn sm ${cls}" data-rl-action="${esc(name)}"${arg ? ` data-rl-arg="${esc(arg)}"` : ''}>${label}</button>`;
  const bar = (value, tone) => `<div class="rl-bar"><div class="rl-bar-fill rl-bg-${tone}" style="width:${value}%"></div></div>`;

  // ---- header, indicators, steps ------------------------------------------------------------------

  function headHtml(d) {
    const flows = FLOWS.map((f) => `<button type="button" class="rl-seg${f === lab.flow ? ' on' : ''}" data-rl-flow="${f}" aria-pressed="${f === lab.flow}">${esc(t(`releases_lab.flow_${f}`))}</button>`).join('');
    return `
      <div class="page-head rl-head">
        <div>
          <div class="rl-row"><h1>${t('releases_lab.title')}</h1>${chip(esc(d.projectId))}</div>
          <p class="muted small">${t('releases_lab.subtitle')}</p>
        </div>
        <span class="spacer"></span>
        ${d.stable ? `<span class="rl-chip rl-green rl-lg" data-testid="rl-stable">${t('releases_lab.stable_latest', { version: esc(d.stable.version) })}</span>` : ''}
        ${mockBtn(t('releases_lab.project_map'), 'map', '', d.releases[0]?.tag || '')}
      </div>
      <div class="rl-flowbar" role="group" aria-label="${t('releases_lab.flow_mock_label')}">
        <span class="muted small">${t('releases_lab.flow_mock_label')}</span>
        <div class="rl-segs" data-testid="rl-flows">${flows}</div>
        <span class="muted small">${t('releases_lab.flow_mock_hint')}</span>
        <span class="spacer"></span>
        ${dataSwitchHtml()}
      </div>`;
  }

  // the prototype's Engine / Mock switch
  function dataSwitchHtml() {
    return `<span class="muted small">${t('releases_lab.data_label')}</span>
        <div class="rl-segs" data-testid="rl-data">
          <button type="button" class="rl-seg${lab.useMock ? '' : ' on'}" data-rl-mock="0" aria-pressed="${!lab.useMock}">${t('releases_lab.data_real')}</button>
          <button type="button" class="rl-seg${lab.useMock ? ' on' : ''}" data-rl-mock="1" aria-pressed="${lab.useMock}">${t('releases_lab.data_mock')}</button>
        </div>`;
  }

  function kpisHtml(d) {
    const value = (k) => (k.value == null ? dash : k.unit === 'usd' ? money(k.value) : k.unit === 'issues' ? t('releases_lab.issues_count', { count: k.value }) : k.unit === 'tests' ? `${num(k.value)} ✔` : esc(k.value));
    const hint = (k) => {
      const p = { ...(k.hintParams || {}) };
      if (p.perIssue != null) p.perIssue = money(p.perIssue);
      for (const n of ['unit', 'e2e', 'delta']) if (p[n] != null) p[n] = num(p[n]);
      return esc(t(`releases_lab.kpi_${k.hint}`, p));
    };
    return `<section class="rl-kpis" aria-label="${t('releases_lab.indicators')}" data-testid="rl-kpis">${d.kpis.map((k) => `
      <div class="rl-card rl-kpi"><div class="rl-lbl">${esc(t(`releases_lab.kpi_${k.id}`))}</div>
        <div class="rl-kpi-value${k.tone === 'ok' ? ' rl-text-green' : ''}">${value(k)}</div><div class="muted small">${hint(k)}</div></div>`).join('')}</section>`;
  }

  // the steps of the release in this flow; `at`: the index of the current one
  const STEPS = {
    milestone: { steps: ['merges', 'version_notes', 'checks', 'ship', 'stable'], at: 1 },
    per_merge: { steps: ['merge', 'checks', 'tag_notes', 'push'], at: 1 },
    train: { steps: ['boarding', 'boarding_closes', 'checks', 'departure'], at: 0 },
    rc_stable: { steps: ['merge', 'rc_built', 'night_train', 'promote'], at: 2 },
  };

  function stepsHtml() {
    const { steps, at } = STEPS[lab.flow];
    return `<section class="rl-card rl-steps" aria-label="${t('releases_lab.steps')}" data-testid="rl-steps">${steps.map((s, k) => {
      const st = k < at ? 'done' : k === at ? 'now' : 'todo';
      return `${k ? `<span class="rl-step-line rl-${st}"></span>` : ''}<div class="rl-step rl-${st}">
        <span class="rl-dot">${st === 'done' ? '✓' : k + 1}</span>
        <div><b>${esc(t(`releases_lab.step_${s}`))}</b><div class="small ${st === 'now' ? 'rl-text-accent' : 'muted'}">${esc(st === 'now' ? t('releases_lab.you_are_here') : t(`releases_lab.step_${s}_hint`))}</div></div></div>`;
    }).join('')}</section>`;
  }

  // ---- the next release (the roadmap's milestone) ---------------------------------------------------

  function versionHtml(v, { compact = false } = {}) {
    if (!BUMPS.includes(v.bump)) {
      return `<div class="rl-why" data-testid="rl-version-reason"><div class="rl-why-text"><b>${t('releases_lab.why_version', { version: esc(v.suggested || dash) })}</b>
        <span>${esc(v.bump === 'first' ? t('releases_lab.reason_first') : t('releases_lab.reason_not_version', { last: v.last || '' }))}</span></div></div>`;
    }
    const counts = [
      chip(`${t('releases_lab.label_breaking')} · ${v.counts.breaking}`, 'red'),
      chip(`${t('releases_lab.label_enhancement')} · ${v.counts.enhancement}`, 'info'),
      chip(`${t('releases_lab.label_bug')} · ${v.counts.bug}`, 'red'),
    ].join('');
    const path = v.alternatives.map((a) => `<span class="rl-ver${a.version === v.suggested ? ' on' : ''}">${esc(a.version)} ${esc(t(`releases_lab.bump_${a.bump}`))}</span>`).join('');
    const other = v.alternatives.find((a) => a.bump === 'patch' && a.version !== v.suggested);
    return `
      <div class="rl-why" data-testid="rl-version-reason">
        <div class="rl-why-text"><b>${t('releases_lab.why_version', { version: esc(v.suggested) })}</b>
          <span>${esc(v.reason && window.ReleaseVersion ? ReleaseVersion.reasonText(v.reason) : t(`releases_lab.reason_${v.bump}`, { enhancement: v.counts.enhancement, bug: v.counts.bug, last: v.last }))}</span>
          ${compact ? '' : `<div class="muted small">${v.decidedBy.length ? t('releases_lab.reason_rule', { issues: esc(v.decidedBy.map((n) => `#${n}`).join(', ')) }) : t('releases_lab.reason_rule_plain')}</div>`}
          ${!compact && v.named && v.named !== v.suggested ? `<div class="small rl-text-yellow" data-testid="rl-roadmap-name">${t('releases_lab.roadmap_named', { named: esc(v.named), suggested: esc(v.suggested) })}</div>` : ''}</div>
        ${compact ? '' : `<div class="rl-path mono"><span class="rl-ver">${esc(v.last)}</span><span class="muted">→</span>${path}</div>
        <div class="rl-row rl-wrap rl-full">${counts}<span class="spacer"></span>${v.named && v.named !== v.suggested ? `<button type="button" class="btn sm ghost" data-rl-use-version="${esc(v.suggested)}">${t('releases_lab.use_anyway', { version: esc(v.suggested) })}</button>` : ''}${other ? `<button type="button" class="btn sm ghost" data-rl-use-version="${esc(other.version)}">${t('releases_lab.use_anyway', { version: esc(other.version) })}</button>` : ''}</div>`}
      </div>`;
  }

  function issuesTableHtml(n) {
    const kinds = ['bug', 'enhancement'].map((k) => ({ k, count: n.issues.filter((i) => i.kind === k).length })).filter((x) => x.count);
    const shown = n.issues.filter((i) => lab.filter === 'all' || i.kind === lab.filter);
    const filterBtn = (id, label) => `<button type="button" class="btn sm${lab.filter === id ? ' rl-on' : ' ghost'}" data-rl-filter="${id}" aria-pressed="${lab.filter === id}">${label}</button>`;
    return `
      <div class="rl-row rl-wrap">${filterBtn('all', t('releases_lab.filter_all', { count: n.issues.length }))}
        ${kinds.map(({ k, count }) => filterBtn(k, `<span class="rl-swatch rl-bg-${KIND_TONE[k]}"></span>${esc(t(`releases_lab.filter_${k}`, { count }))}`)).join('')}</div>
      <div class="rl-table" data-testid="rl-next-issues">
        <div class="rl-tr rl-th"><span>${t('releases_lab.col_issue')}</span><span>${t('releases_lab.col_title')}</span><span>${t('releases_lab.col_area')}</span><span class="rl-num">${t('releases_lab.col_cost')}</span></div>
        ${shown.map((i) => `<div class="rl-tr"><span class="mono muted">#${esc(i.number)}</span>
          <span class="rl-ellipsis" title="${esc(i.title)}">${chip(esc(t(`releases_lab.kind_${i.kind}`)), KIND_TONE[i.kind])} ${esc(i.title)}</span>
          <span class="rl-row">${i.area ? chip(esc(i.area)) : ''}${i.complexity != null && i.impact != null ? chip(esc(t('releases_lab.weight', { complexity: i.complexity, impact: i.impact }))) : ''}</span>
          <span class="mono rl-num">${i.cost == null ? dash : money(i.cost)}</span></div>`).join('')}
        ${shown.length ? '' : `<div class="rl-tr"><span></span><span class="muted">${t('releases_lab.no_issue_yet')}</span><span></span><span></span></div>`}
      </div>`;
  }

  function notesHtml(n) {
    const tab = (id, label) => `<button type="button" class="btn sm${lab.notesTab === id ? ' rl-on' : ' ghost'}" data-rl-notes-tab="${id}" aria-pressed="${lab.notesTab === id}">${label}</button>`;
    return `
      <div class="rl-notes">
        <div class="rl-row"><b>${t('releases_lab.release_notes')}</b><span class="spacer"></span>
          ${tab('preview', t('releases_lab.preview'))}${tab('edit', t('releases_lab.edit'))}${mockBtn(t('releases_lab.regenerate'), 'regenerate-notes', 'ghost')}</div>
        ${lab.notesTab === 'edit'
          ? `<textarea id="rl-notes" class="rl-notes-edit" rows="9" spellcheck="true" aria-label="${t('releases_lab.release_notes')}">${esc(n.notes.markdown)}</textarea>`
          : `<div class="rl-notes-preview md md-compact" data-testid="rl-notes-preview">${markdownHtml(n.notes.markdown)}</div>`}
        <div class="muted small">${t('releases_lab.notes_hint')}</div>
      </div>`;
  }

  function readinessHtml(n) {
    const max = Math.max(...n.runs.map((r) => r.cost), 0.01);
    return `
      <aside class="rl-ready" aria-label="${t('releases_lab.ready_title')}">
        <div class="rl-lbl">${t('releases_lab.ready_title')}</div>
        <ul class="rl-checks">${n.readiness.map((r) => `<li><span class="${r.ok ? 'rl-text-green' : 'rl-text-yellow'}" aria-hidden="true">${r.ok ? '✔' : '●'}</span>
          <div>${esc(t(`releases_lab.ready_${r.id}`, r.params || {}))}<div class="muted small">${esc(t(`releases_lab.ready_${r.id}_hint`, r.params || {}))}</div></div></li>`).join('')}</ul>
        <div class="rl-sep"></div>
        <div class="rl-lbl">${t('releases_lab.cost_per_run')}</div>
        <div class="rl-costs">${n.runs.map((r) => `<div class="rl-cost"><span class="mono muted" title="${esc(r.runId || '')}">${r.issue != null ? `#${esc(r.issue)}` : dash}</span>${bar(pct(r.cost, max), 'accent')}<span class="mono rl-num">${money(r.cost)}</span></div>`).join('')}</div>
        <span class="spacer-v"></span>
        ${lab.data?.run ? `<span class="rl-chip rl-info rl-lg rl-center" data-testid="rl-release-run">${lab.data.run.waiting ? t('releases_lab.waiting_ship') : t('releases_lab.release_run_live')}</span>
        ${mockBtn(t('releases_lab.open_run'), 'open-run', 'primary rl-block', lab.data.run.runId)}`
        : `<label class="check small sim-only"><input type="checkbox" id="rl-simulate"${state.simulationOnly ? ' checked' : ''} /><span>${t('releases_lab.simulated')}</span></label>
        ${mockBtn(t('releases_lab.run_checks'), 'run-checks', 'primary rl-block')}`}
        <div class="muted small rl-center">${t('releases_lab.run_checks_hint')}</div>
      </aside>`;
  }

  function milestoneHtml(d) {
    const n = d.next;
    const m = d.flows.milestone;
    const total = m ? m.done + m.running + m.waiting : 0;
    return `
      <section class="rl-card rl-next" aria-label="${t('releases_lab.next_release')}" data-testid="rl-flow-milestone">
        <div class="rl-next-main">
          <div class="rl-row rl-wrap"><h2>${m ? t('releases_lab.roadmap_release', { name: esc(m.name) }) : t('releases_lab.next_release')}</h2>${exampleChip(m?.example)}
            ${n.since ? chip(t('releases_lab.since', { date: esc(dateOf(n.since)) })) : ''}<span class="spacer"></span>
            <label class="muted small" for="rl-version">${t('releases_lab.version')}</label>
            <input id="rl-version" class="mono rl-version" value="${esc(versionField(n.version))}" autocomplete="off" />
            ${n.version.named && lab.version == null ? chip(t('releases_lab.named_by_roadmap'), 'info') : chip(esc(t(`releases_lab.bump_suggested_${BUMPS.includes(n.version.bump) ? n.version.bump : 'first'}`)), 'info')}</div>
          ${m ? `<div class="rl-progress"><div class="rl-stack">
            <div class="rl-bg-green" style="width:${pct(m.done, total)}%"></div><div class="rl-bg-accent" style="width:${pct(m.running, total)}%"></div></div>
            <b>${t('releases_lab.ready_of', { done: m.done, total })}</b></div>
          <div class="rl-row rl-wrap muted small"><span><span class="rl-swatch rl-bg-green"></span> ${t('releases_lab.legend_done', { count: m.done })}</span><span><span class="rl-swatch rl-bg-accent"></span> ${t('releases_lab.legend_running', { count: m.running })}</span><span><span class="rl-swatch rl-dim"></span> ${t('releases_lab.legend_waiting', { count: m.waiting })}</span>
            <span class="spacer"></span>${mockBtn(t('releases_lab.open_roadmap'), 'open-roadmap', 'ghost')}</div>` : `<div class="muted small">${t('releases_lab.no_roadmap_release')}</div>`}
          ${versionHtml(n.version)}
          ${issuesTableHtml(n)}
          ${notesHtml(n)}
        </div>
        ${readinessHtml(n)}
      </section>`;
  }

  // ---- the other flows ---------------------------------------------------------------------------

  function perMergeHtml(d) {
    const f = d.flows.per_merge;
    const cur = f.current ? issueById(f.current.issue) : null;
    const steps = ['merge', 'checks', 'tag_notes', 'push'];
    return `
      <div class="rl-split" data-testid="rl-flow-per_merge">
        <section class="rl-card rl-pad rl-grow2 rl-accent-border">
          <div class="rl-row"><h2>${t('releases_lab.release_going_out')}</h2>${chip(t('releases_lab.automatic'), 'info')}<span class="spacer"></span>${exampleChip(f.example)}</div>
          ${f.current ? `<div class="rl-going"><span class="mono rl-big">${esc(vname(f.current.version))}</span>
            <div class="rl-min0"><div class="rl-ellipsis">${t('releases_lab.merge_of', { issue: `#${esc(f.current.issue)}` })} ${esc(cur?.title || '')}</div>
            <div class="muted small">${esc(t(`releases_lab.merge_bump_${f.current.bump}`))}</div></div></div>
          <div class="rl-row rl-wrap">${steps.map((s, k) => `<span class="rl-mini ${k < 1 ? 'done' : k === 1 ? 'now' : ''}">${k < 1 ? '✔' : ''} ${esc(t(`releases_lab.step_${s}`))}${k === 1 ? ` <span class="muted small">${t('releases_lab.unit_progress', { pct: f.current.unitProgress })}</span>` : ''}</span>`).join('')}</div>
          ${bar(38, 'accent')}` : `<div class="rl-empty-time"><b>${t('releases_lab.nothing_going_out')}</b><div class="muted small">${t('releases_lab.nothing_going_out_hint')}</div></div>`}
          <div class="rl-row rl-wrap">${mockBtn(t('releases_lab.open_run'), 'open-run')}${mockBtn(t('releases_lab.edit_notes_before_tag'), 'edit-notes')}<span class="spacer"></span><span class="muted small">${t('releases_lab.failure_waits')}</span></div>
        </section>
        <aside class="rl-card rl-pad rl-grow1">
          <div class="rl-lbl">${t('releases_lab.queue_title')}</div>
          <div class="rl-table">${f.queue.map((q) => `<div class="rl-tr rl-tr3"><span class="mono muted">#${esc(q.issue)}</span><span class="rl-ellipsis">${esc(issueById(q.issue)?.title || '')}</span>${q.version ? chip(esc(vname(q.version))) : ''}</div>`).join('') || `<div class="rl-tr rl-tr3"><span></span><span class="muted">${t('releases_lab.no_issue_yet')}</span><span></span></div>`}</div>
          <span class="spacer-v"></span>
          <label class="check rl-box"><input type="checkbox" data-rl-action="toggle-auto"${f.auto ? ' checked' : ''} /><span>${t('releases_lab.auto_on')}</span></label>
          <div class="muted small">${t('releases_lab.auto_hint')}</div>
        </aside>
      </div>
      <section class="rl-card rl-pad rl-row rl-wrap rl-gap-lg">
        <div><div class="rl-lbl">${t('releases_lab.today')}</div><div class="rl-kpi-value">${f.stats.today == null ? dash : num(f.stats.today)}</div></div>
        <div><div class="rl-lbl">${t('releases_lab.merge_to_tag')}</div><div class="rl-kpi-value">${esc(f.stats.mergeToTag ?? dash)}</div></div>
        <div><div class="rl-lbl">${t('releases_lab.blocked_checks')}</div><div class="rl-kpi-value">${esc(f.stats.blocked ?? dash)}</div></div>
        <span class="spacer"></span><span class="muted small rl-narrow">${t('releases_lab.per_merge_note')}</span>
      </section>`;
  }

  function trainHtml(d) {
    const f = d.flows.train;
    const n = d.next;
    return `
      <section class="rl-card rl-next" data-testid="rl-flow-train">
        <div class="rl-train-side">
          <div class="rl-lbl">${t('releases_lab.next_train')}</div>
          ${f.departure ? `<div class="rl-big">${esc(dateOf(f.departure))}</div>` : `<div class="rl-empty-time"><b>${t('releases_lab.no_departure')}</b><div class="muted small">${t('releases_lab.no_departure_hint')}</div></div>`}
          <div class="muted small">${f.closesBeforeHours == null ? t('releases_lab.boarding_not_set') : t('releases_lab.boarding_closes', { hours: f.closesBeforeHours })}</div>
          <div class="rl-row"><span class="mono rl-big2">${esc(vname(n.version.named || n.version.suggested))}</span>${chip(esc(t(`releases_lab.bump_suggested_${BUMPS.includes(n.version.bump) ? n.version.bump : 'first'}`)), 'info')}</div>
          <span class="spacer-v"></span>
          <label class="check small"><input type="checkbox" data-rl-action="toggle-depart" disabled /><span>${t('releases_lab.depart_on_time')}</span></label>
          ${mockBtn(t('releases_lab.depart_now'), 'depart-now', 'rl-block')}
          ${mockBtn(t('releases_lab.cancel_train'), 'cancel-train', 'rl-block')}
        </div>
        <div class="rl-next-main">
          <div class="rl-row"><h2>${t('releases_lab.boarded')}</h2>${chip(`${t('releases_lab.issues_count', { count: n.issues.length })} · ${money(n.cost)}`)}</div>
          <div class="rl-table">${n.issues.map((i) => `<div class="rl-tr rl-tr3"><span class="mono muted">#${esc(i.number)}</span><span class="rl-ellipsis">${esc(i.title)}</span>${mockBtn(t('releases_lab.unboard'), 'unboard')}</div>`).join('')}</div>
          <div class="rl-row"><h3 class="rl-text-yellow">${t('releases_lab.may_miss')}</h3>${exampleChip(f.example)}</div>
          ${f.atRisk.length ? `<div class="rl-table rl-warn-border">${f.atRisk.map((r) => `<div class="rl-tr rl-tr3"><span class="mono muted">#${esc(r.number ?? dash)}</span><span class="rl-ellipsis muted">${esc(t(`releases_lab.at_risk_${r.state}`))}</span><span class="small rl-text-yellow">${esc(t(`releases_lab.at_risk_${r.state}_hint`))}</span></div>`).join('')}</div>` : `<div class="muted small">${t('releases_lab.none_at_risk')}</div>`}
          <div class="muted small">${t('releases_lab.next_train_after')}</div>
        </div>
      </section>`;
  }

  function rcHtml(d) {
    const f = d.flows.rc_stable;
    const v = d.next.version;
    const newest = f.candidates.find((c) => c.newest) || f.candidates[0];
    const mark = (ok, failed) => (ok == null ? dash : ok ? '✔' : `✖${failed ? ` ${t('releases_lab.failures', { count: failed })}` : ''}`);
    const tests = (c) => `${t('releases_lab.unit')} ${mark(c.unit)} · ${t('releases_lab.e2e')} ${mark(c.e2e, c.e2eFailed)}`;
    if (!newest) {
      return `<section class="rl-card rl-pad rl-accent-border" data-testid="rl-flow-rc_stable">
        <div class="rl-row rl-wrap"><h2>${t('releases_lab.candidates_since', { version: esc(d.stable?.version || dash) })}</h2></div>
        <div class="rl-empty-time"><b>${t('releases_lab.no_candidates')}</b><div class="muted small">${t('releases_lab.no_candidates_hint')}</div></div></section>`;
    }
    return `
      <section class="rl-card rl-pad rl-accent-border" data-testid="rl-flow-rc_stable">
        <div class="rl-row rl-wrap"><h2>${t('releases_lab.candidates_since', { version: esc(d.stable?.version || dash) })}</h2>${exampleChip(f.example)}<span class="spacer"></span><span class="muted small">${t('releases_lab.night_train_promotes')}</span></div>
        <div class="rl-rcs">${f.candidates.map((c) => `<div class="rl-rc${c.newest ? ' newest' : ''}${c.held ? ' held' : ''}">
          <div class="rl-row"><b class="mono">${esc(c.tag)}</b>${c.newest ? chip(t('releases_lab.newest'), 'green') : ''}${c.held ? chip(t('releases_lab.held'), 'yellow') : ''}</div>
          <div class="muted small">${esc(c.issues.map((n) => `#${n}`).join(' '))} · ${tests(c)}</div></div>`).join('')}</div>
        <div class="rl-split">
          <div class="rl-box rl-grow2">
            <div class="rl-row"><b class="mono">${esc(newest.tag)}</b><span class="spacer"></span>${newest.runId || lab.data?.mock ? mockBtn(t('releases_lab.open_run'), 'open-run', '', newest.runId || '') : ''}</div>
            <div class="muted small">${t('releases_lab.rc_carries', { version: esc(d.stable?.version || dash), count: newest.issues.length })}</div>
            <div class="rl-row rl-wrap">${newest.issues.map((n) => chip(`#${esc(n)}`)).join('')}</div>
            <div class="rl-row">${mockBtn(newest.held ? t('releases_lab.take_off_hold') : t('releases_lab.hold'), 'hold', '', newest.tag)}<span class="spacer"></span>${mockBtn(t('releases_lab.promote'), 'promote', 'primary', newest.tag)}</div>
          </div>
          <div class="rl-box rl-grow1 rl-soft">
            <div class="rl-lbl">${t('releases_lab.on_promote')}</div>
            <div class="rl-row mono"><span class="muted">${esc(newest.tag)}</span><span class="muted">→</span><b class="rl-big2">${esc(vname(newest.stable || v.suggested))}</b></div>
            ${!newest.stable || vname(newest.stable) === vname(v.suggested) ? versionHtml(v, { compact: true }) : `<div class="muted small">${t('releases_lab.stable_from_candidates')}</div>`}
            <div class="muted small">${t('releases_lab.promote_tag_only')}</div>
          </div>
        </div>
      </section>`;
  }

  const FLOW_HTML = { milestone: milestoneHtml, per_merge: perMergeHtml, train: trainHtml, rc_stable: rcHtml };

  // ---- shipped releases --------------------------------------------------------------------------

  // a suite's result: its counts when recorded; only 'pass' is green, a suite that did not run is neutral
  const suiteFailed = (x) => !!x && (x.failed > 0 || ['fail', 'broken', 'blocked'].includes(x.status));
  const suiteMark = (x) => (x.status === 'not_run' ? dash : x.status && x.status !== 'pass' && !x.failed ? '✖' : '✔');
  const suiteText = (x) => `${x.passed != null ? `${num(x.passed)} ` : ''}${suiteMark(x)}${x.failed ? ` · ${t('releases_lab.failures', { count: x.failed })}` : ''}`;

  function testsChips(r) {
    const s = (name, x) => (x ? chip(`${name} ${suiteText(x)}`, suiteFailed(x) ? 'yellow' : x.status === 'not_run' ? '' : 'green') : '');
    return `${s(t('releases_lab.unit'), r.tests?.unit)}${s(t('releases_lab.e2e'), r.tests?.e2e)}`;
  }

  function stackHtml(parts) {
    const total = parts.reduce((a, p) => a + p.count, 0);
    return `<div class="rl-stack">${parts.filter((p) => p.count).map((p) => `<div class="rl-bg-${p.tone}" style="width:${pct(p.count, total)}%"></div>`).join('')}</div>`;
  }

  // a shipped release's panel (its issues, notes or run summary), one open at a time per release
  const panelBtn = (r, panel, label) => `<button type="button" class="btn sm${lab.open[r.id] === panel ? ' rl-on' : ''}" data-rl-panel="${esc(panel)}" data-rl-arg="${esc(r.id)}" aria-expanded="${lab.open[r.id] === panel}">${label}</button>`;
  function panelHtml(r) {
    const panel = lab.open[r.id];
    if (panel === 'issues') {
      return `<div class="rl-table" data-testid="rl-release-issues">${(r.issueList || []).map((i) => `<div class="rl-tr rl-tr3"><span class="mono muted">#${esc(i.number)}</span><span class="rl-ellipsis" title="${esc(i.title)}">${esc(i.title)}</span>${chip(esc(t(`releases_lab.kind_${i.kind}`)), KIND_TONE[i.kind])}</div>`).join('')}</div>`;
    }
    if (panel === 'notes') return `<div class="rl-notes-preview md md-compact" data-testid="rl-release-notes">${markdownHtml(r.notes || '')}</div>`;
    if (panel === 'summary') {
      const text = lab.summaries[r.id];
      const error = lab.summaryErrors[r.id];
      return `<div class="rl-notes-preview md md-compact" data-testid="rl-release-summary">${error ? `<p class="error small">${esc(error)}</p>` : text == null ? `<p class="muted small">${t('releases.loading')}</p>` : markdownHtml(text || t('releases_lab.no_summary'))}</div>`;
    }
    return '';
  }

  const labelled = (r) => r.kinds.bug + r.kinds.enhancement + r.kinds.security > 0;

  function releaseHtml(r) {
    const kinds = [{ count: r.kinds.bug, tone: 'red' }, { count: r.kinds.enhancement, tone: 'info' }, { count: r.kinds.security, tone: 'orange' }];
    const areas = r.areas.map((a, k) => ({ count: a.count, tone: AREA_TONE[k % AREA_TONE.length] }));
    const head = `<div class="rl-row rl-wrap"><b class="rl-big2">v${esc(r.version)}</b>${r.latest ? chip(t('releases_lab.latest'), 'green') : ''}
      <span class="muted">${r.date ? esc(dateOf(r.date)) : ''}${r.commit ? ` · ${t('releases_lab.commit')} <span class="mono">${esc(String(r.commit).slice(0, 8))}</span>` : ''}</span><span class="spacer"></span>
      ${testsChips(r)}${chip(`${t('releases_lab.runs_count', { count: r.runs })} · ${money(r.cost)}`)}</div>`;
    const body = r.issues
      ? `<div class="rl-grid3">
          <div><div class="rl-lbl">${t('releases_lab.issues_by_kind', { count: r.issues })}</div>${labelled(r) ? `${stackHtml(kinds)}<div class="muted small">${esc(t('releases_lab.kinds_line', { bug: r.kinds.bug, enhancement: r.kinds.enhancement, security: r.kinds.security }))}</div>` : `<div class="muted small">${t('releases_lab.no_labels')}</div>`}</div>
          <div><div class="rl-lbl">${t('releases_lab.by_area')}</div>${r.areas.length ? `${stackHtml(areas)}<div class="muted small">${esc(r.areas.map((a) => `${a.name} ${a.count}`).join(' · '))}</div>` : `<div class="muted small">${t('releases_lab.no_area_labels')}</div>`}</div>
          <div><div class="rl-lbl">${t('releases_lab.efficiency')}</div><div>${t('releases_lab.per_issue', { cost: money(r.cost / r.issues) })}</div></div>
        </div>`
      : `<div class="muted">${t('releases_lab.technical_release')}</div>`;
    return `
      <div class="rl-tl-item">
        <div class="rl-tl-rail"><span class="rl-tl-dot${r.latest ? ' on' : ''}"></span><span class="rl-tl-line"></span></div>
        <article class="rl-card rl-pad rl-grow2" data-testid="rl-release">${head}${body}
          <div class="rl-row rl-wrap">${r.issues ? panelBtn(r, 'issues', t('releases_lab.issues_count', { count: r.issues })) : ''}${r.notes ? panelBtn(r, 'notes', t('releases_lab.notes')) : ''}${r.summary || lab.data?.mock ? panelBtn(r, 'summary', t('releases_lab.run_summary')) : ''}${r.tag ? mockBtn(t('releases_lab.show_on_map'), 'map', '', r.tag) : ''}</div>
          ${panelHtml(r)}
        </article>
      </div>`;
  }

  function shippedHtml(d) {
    const [a, b] = d.releases;
    return `
      <section class="rl-shipped" aria-label="${t('releases_lab.shipped')}">
        <div class="rl-row rl-wrap"><h2>${t('releases_lab.shipped')}</h2><span class="muted">${t('releases_lab.releases_count', { count: d.releases.length })}</span><span class="spacer"></span>
          ${b ? `<button type="button" class="btn sm" data-rl-compare="${esc(b.id)}|${esc(a.id)}" data-testid="rl-open-compare">${t('releases_lab.compare_pair', { base: esc(b.version), target: esc(a.version) })}</button>`
            : a ? `<button type="button" class="btn sm" data-rl-compare="${esc(a.id)}|${NEXT}" data-testid="rl-open-compare">${t('releases_lab.compare_next', { base: esc(a.version) })}</button>` : ''}</div>
        ${d.releases.map(releaseHtml).join('') || `<div class="empty-state"><b>${t('releases_lab.no_release_yet')}</b></div>`}
      </section>`;
  }

  // ---- compare -----------------------------------------------------------------------------------

  // a release, or the next one, as the comparison's columns read them
  function sideOf(id) {
    const d = lab.data;
    if (id === NEXT) {
      const n = d.next || { issues: [], runs: [], cost: 0, notes: { markdown: '' } };
      const kinds = { bug: n.issues.filter((i) => i.kind === 'bug').length, enhancement: n.issues.filter((i) => i.kind === 'enhancement').length, security: 0 };
      return { id, label: t('releases_lab.next_unreleased'), issues: n.issues.length, runs: n.runs.length, cost: n.cost, kinds, areas: [], tests: null, commit: null, code: null, notes: n.notes.markdown };
    }
    const r = d.releases.find((x) => x.id === id);
    return { ...r, label: `v${r.version}` };
  }

  function compareHtml() {
    const d = lab.data;
    const options = (sel) => [...d.releases.map((r) => [r.id, `v${r.version} · ${dateOf(r.date)}`]), [NEXT, t('releases_lab.next_unreleased')]]
      .map(([id, label]) => `<option value="${esc(id)}"${id === sel ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const a = sideOf(lab.base);
    const b = sideOf(lab.target);
    const delta = (x, y, fmt = num) => (x == null || y == null ? '—' : `${y - x >= 0 ? '+' : '−'}${fmt(Math.abs(y - x))}`);
    const testCell = (s) => (s ? suiteText(s) : dash);
    const rows = [
      ['issues', num(a.issues), num(b.issues), delta(a.issues, b.issues)],
      ['runs', num(a.runs), num(b.runs), delta(a.runs, b.runs)],
      ['cost', money(a.cost), money(b.cost), delta(a.cost, b.cost, money)],
      ['cost_per_issue', a.issues ? money(a.cost / a.issues) : '—', b.issues ? money(b.cost / b.issues) : '—', '—'],
      ['unit', testCell(a.tests?.unit), testCell(b.tests?.unit), delta(a.tests?.unit?.passed, b.tests?.unit?.passed)],
      ['e2e', testCell(a.tests?.e2e), testCell(b.tests?.e2e), delta(a.tests?.e2e?.passed, b.tests?.e2e?.passed)],
      ['commit', a.commit ? String(a.commit).slice(0, 8) : '—', b.commit ? String(b.commit).slice(0, 8) : '—', ''],
    ];
    // a release's code is against the release before it: shown only when the base is that one
    const at = (id) => d.releases.findIndex((r) => r.id === id);
    const code = b.id !== NEXT && a.id !== NEXT && at(a.id) === at(b.id) + 1 ? b.code : null;
    const kindsStack = (s) => stackHtml([{ count: s.kinds.bug, tone: 'red' }, { count: s.kinds.enhancement, tone: 'info' }, { count: s.kinds.security, tone: 'orange' }]);
    return `
      <div class="rl-compare" data-testid="rl-compare">
        <button type="button" class="btn sm ghost rl-back" data-rl-back>${t('releases_lab.back')}</button>
        <div class="rl-row rl-wrap rl-end">
          <div class="rl-grow1"><h1>${t('releases_lab.compare_title')}</h1><p class="muted small">${t('releases_lab.compare_subtitle')}</p></div>
          <div class="field"><label for="rl-base">${t('releases_lab.base')}</label><select id="rl-base" data-rl-side="base">${options(lab.base)}</select></div>
          <button type="button" class="btn sm" data-rl-swap aria-label="${t('releases_lab.swap')}" title="${t('releases_lab.swap')}">⇄</button>
          <div class="field"><label for="rl-target">${t('releases_lab.target')}</label><select id="rl-target" data-rl-side="target">${options(lab.target)}</select></div>
        </div>
        <section class="rl-card rl-table rl-cmp" data-testid="rl-compare-table">
          <div class="rl-tr rl-th"><span>${t('releases_lab.indicator')}</span><span>${esc(a.label)}</span><span>${esc(b.label)}</span><span class="rl-num">${t('releases_lab.difference')}</span></div>
          ${rows.map(([k, x, y, z]) => `<div class="rl-tr"><span class="muted">${esc(t(`releases_lab.cmp_${k}`))}</span><span>${esc(x)}</span><span>${esc(y)}</span><span class="rl-num muted">${esc(z)}</span></div>`).join('')}
        </section>
        <div class="rl-split">
          <section class="rl-card rl-pad rl-grow1"><h3>${t('releases_lab.scope')}</h3>
            ${[a, b].map((s) => `<div><div class="rl-row small"><span class="mono">${esc(s.label)}</span><span class="spacer"></span><span class="muted">${!s.issues ? t('releases_lab.no_issues') : labelled(s) ? esc(t('releases_lab.kinds_line', s.kinds)) : t('releases_lab.no_labels')}</span></div>${s.issues && labelled(s) ? kindsStack(s) : '<div class="rl-stack rl-empty-stack"></div>'}</div>`).join('')}
          </section>
          <section class="rl-card rl-pad rl-grow1"><h3>${t('releases_lab.code_between', { base: esc(a.label), target: esc(b.label) })}</h3>
            ${code ? `<div class="rl-grid3">
              <div class="rl-soft rl-box"><div class="rl-lbl">${t('releases_lab.commits')}</div><div class="rl-kpi-value">${num(code.commits)}</div></div>
              <div class="rl-soft rl-box"><div class="rl-lbl">${t('releases_lab.files')}</div><div class="rl-kpi-value">${num(code.files)}</div></div>
              <div class="rl-soft rl-box"><div class="rl-lbl">${t('releases_lab.lines')}</div><div class="rl-kpi-value"><span class="rl-text-green">+${num(code.added)}</span> <span class="rl-text-red">−${num(code.removed)}</span></div></div></div>
              <div class="rl-lbl">${t('releases_lab.files_by_folder')}</div>
              <div class="rl-costs">${code.folders.map((f) => `<div class="rl-cost rl-cost-wide"><span class="mono muted rl-ellipsis">${esc(f.path)}</span>${bar(pct(f.share, code.folders[0].share), 'accent')}<span class="mono rl-num">${esc(String(f.share))}%</span></div>`).join('')}</div>`
              : `<div class="muted">${t('releases_lab.code_unknown')}</div>`}
            ${b.tag ? mockBtn(t('releases_lab.open_on_map'), 'map', '', `${b.tag}|${a.tag || ''}`) : ''}
          </section>
        </div>
        <section class="rl-split">${[a, b].map((s) => `<div class="rl-card rl-pad rl-grow1"><div class="rl-row"><b class="mono">${esc(s.label)}</b><span class="muted">${t('releases_lab.notes')}</span></div><div class="md md-compact">${markdownHtml(s.notes || '')}</div></div>`).join('')}</section>
      </div>`;
  }

  // ---- drawing and clicks ------------------------------------------------------------------------

  function render() {
    const box = $('#rl-body');
    const d = lab.data;
    if (!d) { box.innerHTML = `<div class="rl-flowbar">${dataSwitchHtml()}</div><div class="empty-state"><b>${t('releases_lab.no_data')}</b></div>`; return; }
    const known = (id) => id === NEXT || d.releases.some((r) => r.id === id);
    if (lab.page === 'compare' && known(lab.base) && known(lab.target)) { box.innerHTML = compareHtml(); return; }
    lab.page = 'main';
    box.innerHTML = `${headHtml(d)}${kpisHtml(d)}${stepsHtml()}${d.next ? FLOW_HTML[lab.flow](d) : `<div class="empty-state"><b>${t('releases_lab.no_project')}</b></div>`}${shippedHtml(d)}`;
  }

  // what the screen keeps per project and source: dropped when either changes
  function resetFor(key) {
    if (lab.loadedKey === key) return;
    Object.assign(lab, { loadedKey: key, open: {}, summaries: {}, summaryErrors: {}, version: null, base: null, target: null, page: 'main', filter: 'all' });
  }

  async function load() {
    const projectId = window.CurrentProject?.get() || null;
    const data = await source().load(projectId);
    resetFor(`${lab.useMock ? 'mock' : 'engine'}:${data?.projectId || projectId || ''}:${data?.next?.since || ''}`);
    return data;
  }

  async function refresh() {
    try {
      lab.data = await load();
      lab.flow = lab.flowPicked || lab.data.flow;
    } catch (e) {
      lab.data = null;
      showToast(t('releases_lab.no_data'), errMsg(e));
    }
    render();
  }

  const projectOf = () => lab.data?.projectId || null;
  const candidateOf = (tag) => (lab.data?.flows?.rc_stable?.candidates || []).find((c) => c.tag === tag) || null;

  // run the release checks: the Releases screen's start (the whole unit and E2E suites, then the Ship gate)
  async function startChecks() {
    const simulated = !!(/** @type {HTMLInputElement | null} */ ($('#rl-simulate')))?.checked && simulationMode();
    const field = /** @type {HTMLInputElement | null} */ ($('#rl-version'));
    const version = String(field ? field.value : versionField(lab.data?.next?.version || {})).trim();
    if (!simulated && !await confirmDialog(t('releases.run_the_release_checks'), t('releases.the_whole_unit_suite_and_the'), t('releases.run'), { tone: 'primary' })) return;
    const { runId } = await api.startRelease(projectOf(), version, simulated);
    window.showRun(runId);
  }

  // the next release's notes as the owner edited them: saved, and the data read again without a redraw
  // (the field stays as typed; a redraw here could swallow the click that left the field)
  async function saveNotes(text) {
    await api.saveReleaseNotes(projectOf(), text);
    lab.data = await load();
  }

  // Regenerate: empty notes are generated again; edited ones are asked about first (no way back)
  async function regenerateNotes() {
    if (!lab.data?.next?.notes?.generated && !await confirmDialog(t('releases_lab.regenerate_title'), t('releases_lab.regenerate_text'), t('releases_lab.regenerate'))) return;
    await api.saveReleaseNotes(projectOf(), '');
    await refresh();
  }

  // Hold on the candidate, or off when it is held (the night's train never promotes a held one)
  async function holdCandidate(tag) {
    const c = candidateOf(tag);
    await api.holdCandidate(projectOf(), tag, !c?.held);
    await refresh();
  }

  // the promotion's dialog: the stable version suggested for the candidate, editable; a refusal stays in it
  function openPromote(tag) {
    const c = candidateOf(tag);
    if (!c) return;
    lab.promote = { tag, commit: c.commit || '' };
    $('#rl-promote-title').textContent = t('releases.promote_title', { rc: tag });
    $('#rl-promote-text').textContent = t('releases.promote_dialog_text', { commit: String(c.commit || '').slice(0, 8) });
    /** @type {HTMLInputElement} */ ($('#rl-promote-version')).value = c.stable || lab.data?.next?.version?.suggested || '';
    $('#rl-promote-error').textContent = '';
    $('#rl-promote-modal').classList.remove('hidden');
    $('#rl-promote-version').focus({ preventScroll: true });
  }
  const closePromote = () => { $('#rl-promote-modal').classList.add('hidden'); lab.promote = null; };
  async function confirmPromote() {
    const version = /** @type {HTMLInputElement} */ ($('#rl-promote-version')).value.trim();
    if (!version) { $('#rl-promote-error').textContent = t('releases.version_needed'); return; }
    if (!lab.promote || lab.busy) return;
    lab.busy = true;
    try {
      await api.promoteRelease(projectOf(), lab.promote.commit, version);
      closePromote();
      await refresh();
    } catch (e) {
      $('#rl-promote-error').textContent = errMsg(e);
    } finally {
      lab.busy = false;
    }
  }

  // the project city at a release (in colour what it changed since the tag before it, or since `from`)
  function showMap(arg) {
    const [to, from] = String(arg || '').split('|');
    if (to) window.ProjectCityRelease?.showRelease(projectOf(), { to, ...(from ? { from } : {}) });
  }

  // the engine's channels behind the buttons; one not here is something the engine does not keep yet
  const ACTIONS = {
    'run-checks': () => startChecks(),
    'open-run': (arg) => { if (arg) window.showRun(arg); },
    'regenerate-notes': () => regenerateNotes(),
    hold: (arg) => holdCandidate(arg),
    promote: (arg) => openPromote(arg),
    map: (arg) => showMap(arg),
    'open-roadmap': () => showView('roadmap'),
  };

  async function runAction(name, arg) {
    if (!lab.data || lab.data.mock) {
      await source().action(name, { projectId: projectOf(), flow: lab.flow, arg });
      showToast(t('releases_lab.mock_action_title'), t('releases_lab.mock_action_text'));
      return;
    }
    const act = ACTIONS[name];
    if (!act) { showToast(t('releases_lab.not_in_engine_title'), t('releases_lab.not_in_engine_text')); return; }
    try { await act(arg); } catch (e) { showToast(t('releases_lab.action_failed'), errMsg(e)); }
  }

  // a release's panel: open, switch or close; the run summary is read when first opened (again after an error)
  async function togglePanel(id, panel) {
    lab.open[id] = lab.open[id] === panel ? '' : panel;
    render();
    const r = (lab.data?.releases || []).find((x) => x.id === id);
    if (panel !== 'summary' || lab.open[id] !== 'summary' || lab.summaries[id] != null || !r) return;
    delete lab.summaryErrors[id];
    try {
      lab.summaries[id] = lab.data.mock ? '' : (await api.readReleaseSummary(projectOf(), r.name || r.version)).text || '';
    } catch (e) {
      lab.summaryErrors[id] = errMsg(e);
    }
    render();
  }

  registerView({
    id: 'releases-lab',
    nav: { label: 'Releases (LAB)', order: 48, group: 'build', lab: true, title: 'The redesigned Releases screen: the engine\'s releases:overview, or its mock', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>' },
    markup: () => `
      <section id="view-releases-lab" class="view hidden">
        <div id="rl-body" class="rl-body"></div>
        <div id="rl-promote-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="rl-promote-title" data-testid="rl-promote-dialog">
          <form id="rl-promote-form" class="modal-card">
            <h3 id="rl-promote-title">${t('releases.promote_to_stable')}</h3>
            <p id="rl-promote-text" class="muted small"></p>
            <div class="field">
              <label for="rl-promote-version">${t('releases.stable_version')}</label>
              <input type="text" id="rl-promote-version" autocomplete="off" placeholder="${t('releases.version_placeholder')}" />
              <div class="hint">${t('releases.stable_version_hint')}</div>
            </div>
            <p id="rl-promote-error" class="error small" role="alert"></p>
            <div class="modal-actions">
              <button type="button" id="rl-promote-cancel" class="btn ghost">${t('common.cancel')}</button>
              <button type="submit" class="btn primary" data-testid="rl-confirm-promote">${t('releases.promote')}</button>
            </div>
          </form>
        </div>
      </section>`,
    mount() {
      const box = $('#rl-body');
      $('#rl-promote-form').addEventListener('submit', (e) => { e.preventDefault(); confirmPromote(); });
      $('#rl-promote-cancel').addEventListener('click', closePromote);
      box.addEventListener('click', (e) => {
        const el = (sel) => e.target.closest(sel);
        if (el('[data-rl-flow]')) { lab.flow = lab.flowPicked = el('[data-rl-flow]').dataset.rlFlow; lab.filter = 'all'; render(); return; }
        if (el('[data-rl-mock]')) { lab.useMock = el('[data-rl-mock]').dataset.rlMock === '1'; lab.page = 'main'; refresh(); return; }
        if (el('[data-rl-filter]')) { lab.filter = el('[data-rl-filter]').dataset.rlFilter; render(); return; }
        if (el('[data-rl-notes-tab]')) { lab.notesTab = el('[data-rl-notes-tab]').dataset.rlNotesTab; render(); return; }
        if (el('[data-rl-use-version]')) { lab.version = el('[data-rl-use-version]').dataset.rlUseVersion; render(); return; }
        if (el('[data-rl-compare]')) { [lab.base, lab.target] = el('[data-rl-compare]').dataset.rlCompare.split('|'); lab.page = 'compare'; render(); box.scrollIntoView?.({ block: 'start' }); return; }
        if (el('[data-rl-back]')) { lab.page = 'main'; render(); return; }
        if (el('[data-rl-swap]')) { [lab.base, lab.target] = [lab.target, lab.base]; render(); return; }
        if (el('[data-rl-panel]')) { togglePanel(el('[data-rl-panel]').dataset.rlArg, el('[data-rl-panel]').dataset.rlPanel); return; }
        const action = el('button[data-rl-action]');
        if (action) runAction(action.dataset.rlAction, action.dataset.rlArg || '');
      });
      box.addEventListener('input', (e) => { if (e.target.id === 'rl-version') lab.version = e.target.value; });
      box.addEventListener('change', (e) => {
        const side = e.target.closest('[data-rl-side]');
        if (side) { lab[side.dataset.rlSide] = side.value; render(); return; }
        if (e.target.matches('input[type=checkbox][data-rl-action]')) runAction(e.target.dataset.rlAction, '');
        // the notes: saved by the engine when the field is left (the mock keeps them in the page)
        if (e.target.id === 'rl-notes' && lab.data) {
          // edited by the owner from now on: Regenerate asks first even before the save comes back
          Object.assign(lab.data.next.notes, { markdown: e.target.value, generated: false });
          if (!lab.data.mock) saveNotes(e.target.value).catch((err) => showToast(t('releases_lab.action_failed'), errMsg(err)));
        }
      });
    },
    show: refresh,
  });
})();
