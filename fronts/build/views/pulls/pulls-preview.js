// @ts-check
// PRs screen's Preview tab (lab; the proposal B of 2026-12-01): the GitHub-like PR experience. #225: the list is the
// platform's (pulls:list, window.api.listPullRequests: a state, filters and a page cursor → counts per state and the
// PRs); the details and the review still draw the sample data of mock-data.js (window.PullsMockData) until their
// issues deliver them. Shown only in Simulation mode (enabled(): the one check; #215 kept it there); every action
// that would reach GitHub or start agents shows a "preview" toast. Three parts, drawn in the box pulls.js gives:
// - Inbox: the head's tools hold the state tabs (Open / Merged / Closed with their counts), the filters (author,
//   from a run, CI, review: each chip steps through its values) and the text search (debounced); each change reads
//   pulls:list again (seq: a slow older answer never overwrites a newer one). The open PRs grouped by their next step
//   (Need you, Agents working, Waiting, Others), a merged / closed one says when and by whom; "Load more" (or the
//   list's scroll) reads the next page; an empty result and the platform's error (rate limit) are said in the box.
//   The selected PR beside: its path Issue → Run → CI → Review → Fix → Merge, what it needs, the requests for the
//   agents (checkboxes + a note), PR details and GitHub (an external link).
// - Details: the run's and the PR's story in one list, the inspector's tabs (Requests with the agents' answers,
//   Files, Checks, Commits, Gates), Merge / Open the run / GitHub.
// - Review: the changed files with the fix round that touched them, one file's diff with a comment for the agent or
//   for GitHub, the review draft (send to the agents, request changes, approve).
// Uses app.js globals (api, esc, errMsg, t, showToast, simulationMode), window.CurrentProject, window.PullsMockData,
// window.PrCard (fmtK).
// Browser: window.PullsPreview = { enabled, render }.

(() => {
  const GROUPS = ['needYou', 'agents', 'waiting', 'others'];
  const GROUP_TONE = { needYou: 'warn', agents: 'run', waiting: 'wait', others: 'idle' };
  const NEXT_TONE = { ready: 'ok', changes: 'warn', conflict: 'bad', fixing: 'run', ci: 'wait', waits_for: 'idle', check_failed: 'bad', draft: 'idle', review: 'wait', open: 'idle', merged: 'idle', closed: 'idle' };
  const CI_TONE = { passed: 'ok', failed: 'bad', running: 'wait', none: 'idle' };
  const BUCKET_TONE = { pass: 'ok', fail: 'bad', pending: 'wait', skipping: 'idle' };
  const TABS = ['requests', 'files', 'checks', 'commits', 'gates'];
  const STATES = ['open', 'merged', 'closed'];
  // #225: pulls:list's filters, each chip steps through its values and back to "any" ('' : no filter)
  const FILTERS = { author: ['people', 'bots'], fromRun: ['true', 'false'], ci: ['passed', 'failed', 'running', 'none'], review: ['approved', 'changes_requested', 'required', 'none'] };
  const SEARCH_WAIT = 250;
  const ui = {
    screen: 'inbox', selected: 0, state: 'open', tab: 'requests', checked: new Set(), checkedFor: 0, note: 'Keep the language test.', since: true,
    // #225: the list read from pulls:list
    filters: /** @type {Record<string, string>} */ ({}), search: '', projectId: /** @type {string | null} */ (null), loaded: false, loading: false, seq: 0,
    pulls: /** @type {any[]} */ ([]), counts: /** @type {Record<string, number> | null} */ (null), cursor: /** @type {string | null} */ (null), error: /** @type {string | null} */ (null),
    moreError: /** @type {string | null} */ (null),
  };

  // #215: Simulation mode (Settings › Execution): a tab of sample data, not one of the 5 lab screens of Developer mode
  const enabled = () => typeof simulationMode === 'function' && simulationMode();

  const data = () => window.PullsMockData || { details: {} };
  const L = (key, params) => t(`pulls_preview.${key}`, params);
  const pill = (tone, text) => `<span class="pulls-pill pulls-tone-${esc(tone)}">${esc(text)}</span>`;
  const ICON_OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const githubLink = (p) => `<a class="btn sm pulls-ext" data-testid="pulls-preview-github" href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(L('github_title'))}">GitHub${ICON_OUT}</a>`; // i18n-ignore
  const mockBtn = (cls, key, params, attrs = '') => `<button type="button" class="btn sm ${cls}" data-pp-act="mock"${attrs}>${esc(L(key, params))}</button>`;
  const fmtK = (n) => (window.PrCard?.fmtK ? window.PrCard.fmtK(n) : String(n));
  const base = (path) => String(path || '').split('/').pop();
  // #225: what the platform does not say (GitLab's list has no size) is left out, never drawn as 0
  const lines = (p) => (p.additions == null && p.deletions == null ? ''
    : `<span class="pulls-add">+${esc(p.additions ?? 0)}</span> <span class="pulls-del">−${esc(p.deletions ?? 0)}</span>`);
  const sizeText = (p) => (p.commits == null || p.changedFiles == null ? '' : esc(L('commits_files', { commits: p.commits, files: p.changedFiles })));
  const noteHtml = () => `<p class="pulls-mock-note" data-testid="pulls-preview-note">${esc(L('note'))}</p>`;
  // a run's PR names its run, any other one its author (a person or a bot); none when the platform names nobody
  const originText = (p) => (p.runId ? L('origin_run', { id: p.runId }) : p.author || '');
  const nextText = (p) => L(`next.${p.next.key}`, { count: 0, ...p.next });
  // a channel's Pull with the parts the drawing reads (a PR no run opened has no CI or review details)
  const pullOf = (p) => ({ ...p, ci: { status: 'none', passed: 0, total: 0, failed: [], ...p.ci }, review: { status: 'none', by: [], ...p.review }, next: p.next || { key: p.state } });
  const visible = () => ui.pulls;
  const selected = () => ui.pulls.find((p) => p.number === ui.selected) || ui.pulls[0];
  const timeOfDay = (iso) => new Date(iso).toLocaleTimeString(window.I18n?.getLanguage?.() || 'en', { hour: '2-digit', minute: '2-digit' });
  // '' for an unknown date
  function age(iso) {
    const at = iso ? Date.parse(iso) : NaN;
    if (Number.isNaN(at)) return '';
    const min = Math.max(1, Math.round((Date.now() - at) / 60000));
    if (min < 60) return L('age_min', { count: min });
    if (min < 1440) return L('age_hours', { count: Math.round(min / 60) });
    return L('age_days', { count: Math.round(min / 1440) });
  }
  const mergeBtn = (p) => (p.state !== 'open' ? '' : p.next.key === 'ready' ? mockBtn('primary', 'merge') : `<button type="button" class="btn sm primary" disabled title="${esc(L('merge_blocked'))}">${esc(L('merge'))}</button>`);

  // what a PR's details give, with an empty one for a PR the fixture does not detail
  function detailOf(p) {
    return data().details[p.number] || { run: null, fixRounds: { used: 0, max: 3, tokens: 0 }, timeline: [], threads: [], reviews: [], files: [], diffs: {}, checks: [], commits: [], reviewers: [], reviewDraft: { comments: [] }, sinceReview: { commits: [], files: [] } };
  }

  // the requests the agents can take: the unresolved threads and the reviews asking for changes, with the agent's answer
  function requestsOf(d) {
    const threads = d.threads.filter((x) => !x.resolved).map((x) => {
      const first = x.comments[0] || {};
      const answer = [...x.comments].reverse().find((c) => c.agent);
      return { id: x.id, where: `${base(x.path)}:${x.line}`, author: first.author, body: first.body, answer: answer ? { body: answer.body, round: answer.agent.round } : null };
    });
    const reviews = d.reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => ({ id: r.id, where: L('where_review'), author: r.author, body: r.body, answer: r.answer || null }));
    return [...threads, ...reviews].map((r) => ({ ...r, state: r.answer ? 'fixed' : 'new' }));
  }

  // the path Issue → Run → CI → Review → Fix → Merge from the PR, its run and its fix rounds; the first step that is
  // not done is the current one
  function pathOf(p, d) {
    const run = d.run;
    const gatesOk = run && run.gates.every((g) => ['approved', 'passed'].includes(g.status));
    const asks = requestsOf(d).length;
    const review = { approved: ['ok', 'approved'], changes_requested: ['warn', 'requests'], required: ['idle', 'waiting'] }[p.review.status] || ['idle', 'none'];
    const steps = [
      run && { step: 'issue', value: `#${run.issue}`, tone: 'ok', label: 'done' },
      run && { step: 'run', value: run.id, tone: gatesOk ? 'ok' : 'wait', label: gatesOk ? 'passed' : 'waiting' },
      { step: 'ci', value: `${p.ci.passed}/${p.ci.total}`, tone: CI_TONE[p.ci.status] || 'idle', label: p.ci.status },
      { step: 'review', value: p.review.by[0] || '—', tone: review[0], label: review[1], count: asks },
      { step: 'fix', value: `${d.fixRounds.used}/${d.fixRounds.max}`, tone: d.fixRounds.used ? 'run' : 'idle', label: d.fixRounds.used ? 'rounds' : 'not_run' },
      { step: 'merge', value: p.base, tone: 'idle', label: 'later', later: true },
    ].filter(Boolean);
    const current = steps.find((s) => s.tone !== 'ok' && !s.later);
    if (current) current.current = true;
    return steps;
  }

  // #225: the state tabs with the platform's counts, the filter chips (each click steps to its next value) and the search
  function filtersHtml() {
    const counts = ui.counts || {};
    const states = STATES.map((s) => `<button type="button" id="pp-state-${s}" class="${ui.state === s ? 'active' : ''}" aria-pressed="${ui.state === s}" data-testid="pulls-preview-state-tab" data-state="${s}" data-pp-act="state" data-value="${s}">${esc(L(`state.${s}`))} <span class="badge" data-testid="pulls-preview-count">${esc(counts[s] ?? 0)}</span></button>`).join('');
    const chips = Object.entries(FILTERS).map(([f, values]) => {
      const now = ui.filters[f] || '';
      const after = values[values.indexOf(now) + 1] || '';
      const label = `${L(`filter.${f}`)}: ${L(`filter_value.${now || 'any'}`)}`;
      return `<button type="button" id="pp-filter-${f}" class="${now ? 'active' : ''}" aria-pressed="${!!now}" data-testid="pulls-preview-filter" data-pp-act="filter" data-filter="${f}" data-value="${after}" title="${esc(L('filter_hint'))}">${esc(label)}</button>`;
    }).join('');
    const search = `<input type="search" id="pp-search" class="pulls-search" data-pp-search data-testid="pulls-preview-search" aria-label="${esc(L('search_label'))}" placeholder="${esc(L('search_placeholder'))}" maxlength="200" value="${esc(ui.search)}">`;
    return `<div class="seg" role="group" aria-label="${esc(L('state_label'))}">${states}</div><div class="seg pulls-filters" role="group" aria-label="${esc(L('filters_label'))}">${chips}</div>${search}`;
  }

  // the filters pulls:list takes: the chips' values (fromRun a flag) and the search
  function filtersParam() {
    /** @type {Record<string, string | boolean>} */
    const out = {};
    for (const [f, v] of Object.entries(ui.filters)) if (v) out[f] = f === 'fromRun' ? v === 'true' : v;
    if (ui.search.trim()) out.search = ui.search.trim();
    return out;
  }

  // ---- Inbox ------------------------------------------------------------------------------------------

  // a merged / closed PR: when, and by whom when the platform says it
  function closedByHtml(p) {
    if (p.state === 'merged') return `<span class="pulls-closed-by" data-testid="pulls-preview-closed-by">${esc(L(p.mergedBy ? 'merged_by' : 'merged_on', { who: p.mergedBy, age: age(p.mergedAt || p.closedAt || p.updatedAt) }))}</span>`;
    if (p.state === 'closed') return `<span class="pulls-closed-by" data-testid="pulls-preview-closed-by">${esc(L('closed_on', { age: age(p.closedAt || p.updatedAt) }))}</span>`;
    return '';
  }

  function itemHtml(p) {
    const on = p.number === ui.selected;
    const updated = age(p.updatedAt);
    const when = p.state !== 'open' ? closedByHtml(p) : updated ? `<span class="pulls-age">${esc(updated)}</span>` : '';
    const origin = originText(p);
    return `<button type="button" class="pulls-item${on ? ' on' : ''}" data-testid="pulls-preview-entry" data-number="${p.number}" data-pp-act="select" aria-pressed="${on}">
      <span class="pulls-item-head"><span class="mono pulls-num">#${p.number}</span><b class="text-cut" title="${esc(p.title)}">${esc(p.title)}</b>${p.stack ? pill('idle', L('stack', p.stack)) : ''}</span>
      <span class="pulls-item-meta">${pill(NEXT_TONE[p.next.key] || 'idle', nextText(p))}${origin ? pill('run', origin) : ''}${when}</span>
    </button>`;
  }

  function listHtml() {
    const list = visible();
    if (ui.error) return `<p class="pulls-error" role="alert" data-testid="pulls-preview-error">${esc(L('error', { error: ui.error }))}</p>`;
    if (!list.length && (ui.loading || !ui.loaded)) return `<p class="muted pulls-loading" data-testid="pulls-preview-loading">${esc(L('loading'))}</p>`;
    // a page further down that failed keeps the list and its cursor: the error next to Load more, which tries again
    const moreError = ui.moreError ? `<p class="pulls-error" role="alert" data-testid="pulls-preview-more-error">${esc(L('error', { error: ui.moreError }))}</p>` : '';
    const more = ui.cursor ? `${moreError}<button type="button" class="btn sm pulls-more" data-testid="pulls-preview-more" data-pp-act="more"${ui.loading ? ' disabled' : ''}>${esc(L(ui.loading ? 'loading' : 'load_more'))}</button>` : '';
    // none matched in what was read so far: older PRs may still match (the cursor), Load more reads them
    if (!list.length) return `<p class="muted pulls-empty" data-testid="pulls-preview-empty">${esc(L('empty_filtered'))}</p>${more}`;
    // merged and closed PRs have no next step to group by: one list, the latest first as the platform gives them
    if (ui.state !== 'open') return `${list.map(itemHtml).join('')}${more}`;
    return GROUPS.map((g) => {
      const items = list.filter((p) => p.group === g);
      return items.length ? `<section class="pulls-group" data-group="${g}"><h3 class="pulls-label"><span class="pulls-dot pulls-tone-${GROUP_TONE[g]}"></span>${esc(L(`group.${g}`))} <span class="badge">${items.length}</span></h3>${items.map(itemHtml).join('')}</section>` : '';
    }).join('') + more;
  }

  const pathHtml = (steps) => `<div class="pulls-path">${steps.map((s) => `<div class="pulls-step${s.current ? ' current' : ''}${s.later ? ' later' : ''}"><small>${esc(L(`path.${s.step}`))}</small><b class="text-cut" title="${esc(s.value)}">${esc(s.value)}</b>${pill(s.tone, L(`path_state.${s.label}`, s))}</div>`).join('')}</div>`;

  const pickHtml = (r) => `<label class="pulls-pick"><input type="checkbox" data-pp-check="${esc(r.id)}"${ui.checked.has(r.id) ? ' checked' : ''}><span class="pulls-pick-text"><span class="mono muted small">${esc(r.where)} · ${esc(r.author)}</span><span class="text-prose">${esc(r.body)}</span></span></label>`;

  function previewHtml(p) {
    const d = detailOf(p);
    const asks = requestsOf(d).filter((r) => r.state === 'new' || p.next.key === 'changes');
    if (ui.checkedFor !== p.number) { ui.checked = new Set(asks.filter((r) => r.state === 'fixed').map((r) => r.id)); ui.checkedFor = p.number; }
    const needs = p.group === 'needYou';
    const pick = asks.length ? `<span class="pulls-label">${esc(L('requests_label'))}</span>${asks.map(pickHtml).join('')}
      <div class="field"><label for="pulls-pp-note">${esc(L('note_label'))} <span class="muted">${esc(L('optional'))}</span></label><textarea id="pulls-pp-note" rows="2" data-pp-note>${esc(ui.note)}</textarea></div>` : '';
    return `<section class="pulls-preview" aria-label="${esc(L('preview_label'))}">
      <div class="pulls-pane-head">
        <div class="pulls-title-row"><span class="mono pulls-num">#${p.number}</span><h2>${esc(p.title)}</h2><div class="pulls-btns"><button type="button" class="btn sm" data-testid="pulls-preview-details" data-pp-act="details">${esc(L('details'))}</button>${githubLink(p)}</div></div>
        <div class="muted small">${[`<span class="mono">${esc(p.head)} → ${esc(p.base)}</span>`, sizeText(p), lines(p)].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="pulls-pane-sec"><span class="pulls-label">${esc(L('path_label'))}</span>${pathHtml(pathOf(p, d))}</div>
      <div class="pulls-pane-sec">
        <div class="pulls-band pulls-band-${needs ? 'warn' : 'idle'}"><b>${esc(L(`group.${p.group}`))}</b><span>${esc(nextText(p))}${needs && asks.length ? ` · ${esc(L('choose_requests'))}` : ''}</span></div>
        ${pick}
      </div>
      <div class="pulls-pane-foot">
        ${asks.length ? mockBtn('pulls-acc', 'ask_fix', { count: ui.checked.size }, ui.checked.size ? ' data-pp-ask' : ' data-pp-ask disabled') : ''}
        <button type="button" class="btn sm" data-pp-act="review">${esc(L('review_files'))}</button>${mergeBtn(p)}
      </div>
    </section>`;
  }

  function inboxHtml() {
    const shown = visible();
    const sel = shown.find((p) => p.number === ui.selected) || shown[0];
    if (sel) ui.selected = sel.number;
    return `${noteHtml()}
      <div class="pulls-inbox"><div class="pulls-list" aria-label="${esc(L('list_label'))}">${listHtml()}</div>${sel ? previewHtml(sel) : ''}</div>`;
  }

  // ---- Details ----------------------------------------------------------------------------------------

  // one timeline event → its title, its tag (tone + text) and its line under
  function storyOf(e, p, d) {
    if (e.kind === 'run_started') return [L('story.run_started', { issue: e.issue }), 'idle', L('tag.roadmap'), L('story.agents', { agents: e.agents })];
    if (e.kind === 'gate') return [L('story.gate', { name: e.name }), 'ok', L(`tag.${e.status}`), e.note || L('story.by', { who: e.actor })];
    if (e.kind === 'opened') return [L('story.opened', { number: p.number }), 'idle', L('tag.commits', { count: e.commits }), L('story.files', { count: e.files })];
    if (e.kind === 'checks') return [L('story.checks'), CI_TONE[e.status] || 'idle', L('of', { done: e.passed, total: e.total }), ''];
    if (e.kind === 'review') return [L('story.review', { who: e.actor }), 'warn', L('next.changes', { count: e.requests }), ''];
    if (e.kind === 'fix_round') return [L('story.fix_round', { round: e.round }), 'run', L('tag.agents'), L('story.fix_commit', { commit: e.commit })];
    return [e.kind, 'idle', '', ''];
  }

  function storyHtml(p, d) {
    if (!d.timeline.length) return `<p class="muted small">${esc(L('story_empty'))}</p>`;
    return `<ol class="pulls-story">${d.timeline.map((e) => {
      const [title, tone, tag, sub] = storyOf(e, p, d);
      return `<li><span class="pulls-dot pulls-tone-${tone}"></span><div class="pulls-story-top"><b>${esc(title)}</b><span class="muted small">${esc(timeOfDay(e.at))}</span></div><div class="pulls-story-sub">${pill(tone, tag)}${sub ? `<span class="muted small">${esc(sub)}</span>` : ''}</div></li>`;
    }).join('')}</ol>`;
  }

  function requestCardHtml(r) {
    const answer = r.answer ? `<div class="pulls-answer">${pill('run', L('agent_answer', { round: r.answer.round }))}<div class="text-prose">${esc(r.answer.body)}</div></div>` : '';
    const buttons = r.answer ? mockBtn('', 'see_change') + mockBtn('', 'accept_resolve') : mockBtn('pulls-acc', 'next_round_add');
    return `<article class="pulls-req"><div class="pulls-req-head">${pill(r.answer ? 'ok' : 'warn', L(`request.${r.state}`))}<span class="mono muted small">${esc(r.where)}</span><span class="muted small pulls-push">${esc(r.author)}</span></div>
      <div class="pulls-req-body"><div class="text-prose">${esc(r.body)}</div>${answer}<div class="pulls-btns">${buttons}${mockBtn('', 'reply')}</div></div></article>`;
  }

  const rowsHtml = (list, cells) => (list.length ? `<div class="pulls-rows">${list.map((x) => `<div class="pulls-row">${cells(x)}</div>`).join('')}</div>` : `<p class="muted small">${esc(L('tab_empty'))}</p>`);
  const kind = (status) => ({ added: 'A', removed: 'D', renamed: 'R' })[status] || 'M';
  const duration = (s) => (s == null ? '…' : s < 60 ? L('sec', { count: s }) : L('min', { count: Math.round(s / 60) }));

  function tabBodyHtml(p, d) {
    if (ui.tab === 'requests') {
      const asks = requestsOf(d);
      const r = d.fixRounds;
      return `<div class="pulls-tab-body">${asks.length ? asks.map(requestCardHtml).join('') : `<p class="muted small">${esc(L('tab_empty'))}</p>`}</div>
        <div class="pulls-pane-foot"><span class="muted small">${esc(L('rounds', { used: r.used, max: r.max, tokens: fmtK(r.tokens) }))}</span><span class="pulls-push"></span>${mockBtn('', 'accept_all')}${mockBtn('pulls-acc', 'new_round')}</div>`;
    }
    if (ui.tab === 'files') return `<div class="pulls-tab-body">${rowsHtml(d.files, (f) => `<span class="pulls-kind pulls-kind-${kind(f.status)}">${kind(f.status)}</span><span class="mono text-cut" title="${esc(f.path)}">${esc(f.path)}</span>${f.fixRound ? pill('run', L('round_n', { round: f.fixRound })) : ''}`)}<div><button type="button" class="btn sm" data-pp-act="review">${esc(L('review_files'))}</button></div></div>`;
    if (ui.tab === 'checks') return `<div class="pulls-tab-body">${rowsHtml(d.checks, (c) => `${pill(BUCKET_TONE[c.bucket] || 'idle', L(`bucket.${c.bucket}`))}<span class="text-cut">${esc(c.name)}</span><span class="muted small pulls-push">${esc(duration(c.durationSec))}</span>`)}</div>`;
    if (ui.tab === 'commits') return `<div class="pulls-tab-body">${rowsHtml(d.commits, (c) => `<span class="text-cut">${esc(c.message)}</span><span class="muted small pulls-push">${esc(c.author)}</span>${pill(CI_TONE[c.ci] || 'idle', L(`ci.${c.ci}`))}<span class="mono small">${esc(c.sha)}</span>`)}</div>`;
    return `<div class="pulls-tab-body">${rowsHtml(d.run?.gates || [], (g) => `${pill(['approved', 'passed'].includes(g.status) ? 'ok' : 'wait', L(`tag.${g.status}`))}<span>${esc(g.name)}</span><span class="muted small pulls-push">${esc(g.by)}</span>`)}</div>`;
  }

  function tabCount(p, d, tab) {
    if (tab === 'requests') return requestsOf(d).length;
    if (tab === 'files') return p.changedFiles ?? 0;
    if (tab === 'checks') return `${p.ci.passed}/${p.ci.total}`;
    if (tab === 'gates') return d.run?.gates.length || 0;
    return d.commits.length;
  }

  function nowHtml(p, d) {
    const fixed = requestsOf(d).filter((r) => r.answer).length;
    if (!fixed || p.ci.status !== 'running' && !d.timeline.some((e) => e.kind === 'checks' && e.status === 'running')) return '';
    const last = [...d.timeline].reverse().find((e) => e.kind === 'checks') || {};
    return `<div class="pulls-band pulls-band-wait">${pill('wait', L('now'))}<div><b>${esc(L('now_fixed', { count: fixed, done: last.passed ?? 0, total: last.total ?? 0 }))}</b><div class="pulls-band-hint">${esc(L('now_fixed_hint'))}</div></div></div>`;
  }

  function detailsHtml() {
    const p = selected();
    const d = detailOf(p);
    const tabs = TABS.map((tab) => `<button type="button" role="tab" class="pulls-tab${ui.tab === tab ? ' on' : ''}" aria-selected="${ui.tab === tab}" data-pp-act="tab" data-value="${tab}">${esc(L(`tab.${tab}`))} <span class="badge">${esc(tabCount(p, d, tab))}</span></button>`).join('');
    const run = d.run ? pill('run', L('run_workflow', { id: d.run.id, workflow: d.run.workflow })) : '';
    return `<button type="button" class="link-btn pulls-back" data-pp-act="inbox">← ${esc(L('back_list'))}</button>
      <div class="pulls-detail-head">
        <div class="pulls-detail-title"><h2>${esc(p.title)} <span class="muted">#${p.number}</span></h2><div class="pulls-btns">${pill(p.state === 'open' ? 'ok' : 'idle', L(`pr_state.${p.state}`))}${run}<span class="mono muted small">${esc(p.head)} → ${esc(p.base)}</span></div></div>
        <div class="pulls-btns">${githubLink(p)}${d.run ? mockBtn('', 'open_run') : ''}${mergeBtn(p)}</div>
      </div>
      ${noteHtml()}${nowHtml(p, d)}
      <div class="pulls-detail">
        <section class="pulls-story-col" aria-label="${esc(L('story_label'))}"><span class="pulls-label">${esc(L('story_label'))}</span>${storyHtml(p, d)}</section>
        <section class="pulls-inspector"><div class="pulls-tabs" role="tablist">${tabs}</div>${tabBodyHtml(p, d)}</section>
      </div>`;
  }

  // ---- Review -----------------------------------------------------------------------------------------

  function diffHtml(diff, comment) {
    const rows = diff.hunks.flatMap((h) => [{ kind: 'hunk', text: h.header }, ...h.lines]);
    return `<div class="pulls-diff mono">${rows.map((l) => `<div class="pulls-diff-line pulls-diff-${l.kind}${comment && l.new === comment.line ? ' mark' : ''}"><span class="pulls-diff-n">${esc(l.kind === 'del' ? l.old : l.new ?? '')}</span><span class="pulls-diff-s">${{ add: '+', del: '−' }[l.kind] || ''}</span><span class="pulls-diff-t">${esc(l.text)}</span></div>`).join('')}</div>`;
  }

  function reviewHtml() {
    const p = selected();
    const d = detailOf(p);
    const back = `<button type="button" class="link-btn pulls-back" data-pp-act="details">← ${esc(L('back_details', { number: p.number }))}</button>`;
    const path = d.files.find((f) => d.diffs[f.path])?.path;
    if (!path) return `${back}${noteHtml()}<p class="muted">${esc(L('review_empty'))}</p>`;
    const comment = d.reviewDraft.comments.find((c) => c.path === path);
    const files = d.files.filter((f) => !ui.since || d.sinceReview.files.includes(f.path) || f.viewed).map((f) => `<div class="pulls-file mono${f.path === path ? ' on' : ''}${f.viewed ? ' seen' : ''}"><span class="pulls-kind pulls-kind-${kind(f.status)}">${kind(f.status)}</span><span class="text-cut" title="${esc(f.path)}">${esc(base(f.path))}</span>${f.fixRound ? pill('run', L('round_n', { round: f.fixRound })) : `<span class="small">✓ ${esc(L('viewed'))}</span>`}</div>`).join('');
    const draft = d.reviewDraft.comments.map((c) => `<div class="pulls-note"><span class="mono muted small">${esc(base(c.path))}:${esc(c.line)}</span><span class="text-prose">${esc(c.body)}</span></div>`).join('');
    const fixed = requestsOf(d).filter((r) => r.answer).length;
    const composer = comment ? `<div class="pulls-composer"><div class="pulls-composer-head"><span class="pulls-label">${esc(L('comment_on_line', { line: comment.line }))}</span><div class="seg sm pulls-push" role="group" aria-label="${esc(L('send_to_label'))}"><button type="button" class="active" aria-pressed="true">${esc(L('to_agent'))}</button><button type="button" aria-pressed="false">${esc(L('to_github'))}</button></div></div>
        <label class="pulls-sr" for="pulls-pp-comment">${esc(L('comment_label'))}</label><textarea id="pulls-pp-comment" rows="2">${esc(comment.body)}</textarea>
        <div class="pulls-composer-foot">${mockBtn('', 'cancel')}${mockBtn('pulls-acc', 'add_to_draft')}</div></div>` : '';
    return `${back}
      <div class="pulls-pp-head"><div><h2>${esc(L('review_title'))}</h2><p class="muted small">${esc(L('review_summary', { files: d.files.length, seen: d.files.filter((f) => f.viewed).length, commits: d.sinceReview.commits.length }))}</p></div></div>
      ${noteHtml()}
      <div class="pulls-review">
        <aside class="pulls-files"><span class="pulls-label">${esc(L('files_label'))}</span>${files}</aside>
        <section class="pulls-code"><div class="pulls-code-head"><span class="mono small">${esc(path)}</span><span class="muted small">${esc(L('commit_by', { sha: d.diffs[path].commit }))}</span><label class="pulls-push small muted"><input type="checkbox"> ${esc(L('viewed'))}</label></div>${diffHtml(d.diffs[path], comment)}${composer}</section>
        <aside class="pulls-draft">
          <div class="pulls-draft-head"><b>${esc(L('draft_title'))}</b><span class="muted small">${esc(L('draft_hint'))}</span></div>
          <div class="pulls-draft-body">${draft}${fixed ? `<div class="pulls-fixed">${esc(L('fixed_threads', { count: fixed }))} <button type="button" class="link-btn" data-pp-act="details">${esc(L('see_resolve'))}</button></div>` : ''}</div>
          <div class="pulls-draft-foot">${mockBtn('pulls-acc', 'send_agents', { round: d.fixRounds.used + 1, max: d.fixRounds.max })}${mockBtn('', 'request_changes_github')}${mockBtn('primary', 'approve')}<span class="muted small">${esc(L('send_agents_hint'))}</span></div>
        </aside>
      </div>`;
  }

  // ---- drawing and clicks -----------------------------------------------------------------------------

  // the head's right side, on the tabs' row: the inbox's filters, the review's "since my review"
  function toolsHtml() {
    if (ui.screen === 'review') {
      const since = [false, true].map((v) => `<button type="button" class="${ui.since === v ? 'active' : ''}" aria-pressed="${ui.since === v}" data-pp-act="since" data-value="${v}">${esc(L(v ? 'since_review' : 'all_changes'))}</button>`).join('');
      return `<div class="seg" role="group" aria-label="${esc(L('show_label'))}">${since}</div>`;
    }
    if (ui.screen !== 'inbox') return '';
    return filtersHtml();
  }

  /** @type {HTMLElement | null} */
  let toolsBox = null;
  /** @type {HTMLElement | null} */
  let previewBox = null;
  // the tools' last markup: unchanged, they are not redrawn (the search input keeps its focus and caret)
  let toolsDrawn = '';
  /** @type {ReturnType<typeof setTimeout> | null} */
  let searchTimer = null;

  function draw(box) {
    box.dataset.screen = ui.screen;
    box.innerHTML = ui.screen === 'details' ? detailsHtml() : ui.screen === 'review' ? reviewHtml() : inboxHtml();
    if (!toolsBox) return;
    const html = toolsHtml();
    if (html !== toolsDrawn) { toolsBox.innerHTML = html; toolsDrawn = html; }
  }

  // #225: reads the list from pulls:list (the state, the filters; `more`: the next page after the current one); the
  // latest read wins (seq), an error (the platform's rate limit) is kept and said, never an empty list
  async function load({ more = false } = {}) {
    const projectId = window.CurrentProject?.get() || null;
    const mine = ++ui.seq;
    ui.projectId = projectId;
    ui.loading = true;
    ui.moreError = null;
    if (!more) { ui.pulls = []; ui.cursor = null; ui.error = null; }
    if (previewBox) draw(previewBox);
    let answer = null;
    let failed = null;
    try {
      answer = projectId ? await api.listPullRequests(projectId, ui.state, filtersParam(), more ? ui.cursor : null) : { projects: [] };
    } catch (e) { failed = errMsg(e); }
    if (mine !== ui.seq) return;
    const project = answer?.projects?.[0] || null;
    const page = (project?.pulls || []).map(pullOf);
    ui.loading = false;
    ui.loaded = true;
    if (more && (failed || project?.error)) {
      ui.moreError = failed || project?.error;
      if (previewBox) draw(previewBox);
      return;
    }
    ui.error = failed || project?.error || null;
    ui.pulls = more ? [...ui.pulls, ...page.filter((p) => !ui.pulls.some((q) => q.number === p.number))] : page;
    ui.counts = project?.counts || ui.counts;
    ui.cursor = project?.nextCursor || null;
    if (previewBox) draw(previewBox);
  }

  // the list's end in sight: the next page
  function onScroll(e) {
    const list = e.target;
    if (!ui.cursor || ui.loading || !list?.classList?.contains('pulls-list')) return;
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 80) load({ more: true });
  }

  function onClick(box, e) {
    const el = e.target.closest('[data-pp-act]');
    if (!el || el.disabled) return;
    const { ppAct: act, value } = el.dataset;
    if (act === 'mock') { showToast(L('toast_title'), L('toast_detail')); return; }
    if (act === 'more') { load({ more: true }); return; }
    if (act === 'state' || act === 'filter') {
      if (act === 'state') ui.state = value;
      else ui.filters[el.dataset.filter] = value || '';
      load();
      return;
    }
    if (act === 'select') ui.selected = Number(el.dataset.number);
    else if (act === 'details') { ui.screen = 'details'; ui.tab = 'requests'; }
    else if (['review', 'inbox'].includes(act)) ui.screen = act;
    else if (act === 'tab') ui.tab = value;
    else if (act === 'since') ui.since = value === 'true';
    draw(box);
  }

  // #225: the text search, read again once the typing pauses
  function onSearch(e) {
    if (!e.target?.dataset || !('ppSearch' in e.target.dataset)) return;
    const value = String(e.target.value || '').slice(0, 200);
    if (value === ui.search) return;
    ui.search = value;
    toolsDrawn = toolsHtml();
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { searchTimer = null; load(); }, SEARCH_WAIT);
  }

  function onInput(box, e) {
    if (e.target?.dataset && 'ppSearch' in e.target.dataset) return;
    const id = e.target.dataset?.ppCheck;
    if (id) {
      if (e.target.checked) ui.checked.add(id); else ui.checked.delete(id);
      const ask = box.querySelector('[data-pp-ask]');
      if (ask) { ask.disabled = !ui.checked.size; ask.textContent = L('ask_fix', { count: ui.checked.size }); }
    } else if (e.target.matches?.('[data-pp-note]')) ui.note = e.target.value;
  }

  // draws the Preview into the box pulls.js gives, and its filters into the head's `tools` slot (listeners bound once)
  /** @param {HTMLElement | null} box @param {HTMLElement | null} [tools] */
  function render(box, tools = null) {
    if (!box) return;
    if (!box.dataset.ppBound) {
      box.dataset.ppBound = '1';
      box.addEventListener('click', (e) => onClick(box, e));
      box.addEventListener('change', (e) => onInput(box, e));
      box.addEventListener('input', (e) => onInput(box, e));
      // scroll does not bubble: caught on the way down, for the list's "more on scroll"
      box.addEventListener('scroll', onScroll, true);
    }
    previewBox = box;
    // a new tools box, or one pulls.js emptied (the other tab): drawn again
    if (tools !== toolsBox || !tools?.innerHTML) toolsDrawn = '';
    toolsBox = tools;
    if (tools && !tools.dataset.ppBound) {
      tools.dataset.ppBound = '1';
      tools.addEventListener('click', (e) => onClick(box, e));
      tools.addEventListener('input', onSearch);
    }
    // the first opening, or another project in the header: read the list
    const projectId = window.CurrentProject?.get() || null;
    if ((!ui.loaded && !ui.loading) || projectId !== ui.projectId) { ui.selected = 0; load(); return; }
    draw(box);
  }

  window.PullsPreview = { enabled, render };
})();
