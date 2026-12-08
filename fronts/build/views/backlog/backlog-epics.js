// Backlog epics (#138): the epic filter rule, its options with counts, and each epic's progress.
// The sync (packages/engine/domains/backlog/epics.js) gives each member issue `epic` (the epic's id: `#12`, or `&5` for a GitLab
// group epic) and the backlog `epics`; an epic issue itself has `isEpic`. The filter is '' (every
// issue), NONE (issues in no epic, epics themselves left out) or an epic's id; it combines with the
// label filter and the search in backlog.js (AND).
// The rules need no DOM (a test feeds them issues); epicsHtml draws the Epics view's markup (#404),
// backlog.js puts it in the page with the select and the badges.
// Browser: window.BacklogEpics; Node: module.exports.
(function (root) {
  const t = (...a) => (typeof module === 'object' && module.exports ? require('@craftorio/shared/i18n') : root.I18n)?.t(...a) ?? a[0];
  const NONE = 'none';

  /** True when the issue passes the epic filter. */
  function matchesEpic(issue, filter) {
    if (!filter) return true;
    if (filter === NONE) return !issue?.epic && !issue?.isEpic;
    return issue?.epic === filter;
  }

  /**
   * The filter's options: every epic with how many of `shown` (the issues the other filters show)
   * are its members, then "No epic" with its count. [{ id, title, count }]
   */
  function epicOptions(epics, shown) {
    const list = shown || [];
    return [
      ...(epics || []).map((e) => ({ id: e.id, title: e.title, count: list.filter((i) => i.epic === e.id).length })),
      { id: NONE, title: t('backlog_epics.no_epic'), count: list.filter((i) => matchesEpic(i, NONE)).length },
    ];
  }

  /** A filter whose epic is gone after a sync falls back to every issue. */
  const pruneEpic = (filter, epics) => (!filter || filter === NONE || (epics || []).some((e) => e.id === filter) ? filter : '');

  /**
   * An epic's progress from its members as synced: open and closed on the platform, and how many
   * are done in the roadmap (or planned in it). { open, closed, total, roadmapDone, inRoadmap, done }
   * (done: closed, or done in the roadmap).
   */
  function epicProgress(epic, issues) {
    const byNumber = new Map((issues || []).map((i) => [i.number, i]));
    const members = (epic?.members || []).map((n) => byNumber.get(n)).filter(Boolean);
    const closed = members.filter((i) => i.state !== 'open').length;
    const roadmapDone = members.filter((i) => i.roadmap?.status === 'done').length;
    return {
      open: members.length - closed,
      closed,
      total: members.length,
      roadmapDone,
      inRoadmap: members.filter((i) => i.roadmap && i.roadmap.status !== 'skipped').length,
      done: members.filter((i) => i.state !== 'open' || i.roadmap?.status === 'done').length,
    };
  }

  // The Epics view (#138, moved from backlog.js by #404): the bar, then each epic with its progress and
  // members, then the issues in no epic. #404: a local backlog (opts.local) explains a local epic, not a
  // platform's; "Organize into epics…" shows once (the empty state's, else the bar's) and "Auto-place
  // new issues" only once an epic exists. Browser only: it uses the page's esc, RoadmapModel, BacklogRoadmap.
  /* global esc, RoadmapModel */
  function epicsHtml(epics, issues, opts = {}) {
    const help = opts.local ? t('backlog.local_epic_help') : root.Platforms.platformOrDefault(opts.platform).epicHelp;
    const organize = (cls) => `<button class="btn sm ${cls}" type="button" data-organize title="${t('backlog.ask_the_product_owner_to_propose')}">${t('backlog.organize_into_epics')}</button>`;
    const bar = `<div class="bl-queue bl-epics-bar">
        <span><b>${t('backlog.epics')}</b> <span class="muted small" data-testid="backlog-epics-help">${esc(help)}</span></span>
        ${opts.epicsError ? `<span class="warn-text small" title="${esc(opts.epicsError)}">${t('backlog.members_could_not_be_read_last')}</span>` : ''}
        <span class="spacer"></span>
        ${epics.length ? `<label class="check small" title="${t('backlog.a_new_issue_the_product_owner')}"><input type="checkbox" data-auto-epic${opts.autoEpic ? ' checked' : ''} /><span>${t('backlog.auto_place_new_issues')}</span></label>
        ${organize('ghost')}` : ''}
      </div>`;
    if (!epics.length) {
      return `${bar}<div class="empty-state"><b>${t('backlog.no_epics_yet')}</b><p class="muted">${t('backlog.an_epic_groups_the_issues_of')}</p>
        ${organize('primary')}</div>`;
    }
    const byNumber = new Map(issues.map((i) => [i.number, i]));
    const member = (n) => {
      const i = byNumber.get(n);
      if (!i) return `<li class="bl-epic-member muted"><span class="bl-num mono">#${n}</span> ${t('backlog.not_synced')}</li>`;
      return `<li class="bl-epic-member" title="${esc(`${RoadmapModel.issueLabel(i)} ${i.title}`)}"><span class="bl-state ${i.state}"></span><span class="bl-num mono">${RoadmapModel.issueLabel(i)}</span><a class="bl-epic-member-title" href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a>${root.BacklogRoadmap.badge(i)}</li>`;
    };
    const cards = epics.map((e) => {
      const p = epicProgress(e, issues);
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      return `<section class="bl-epic-card" data-epic="${esc(e.id)}" data-testid="backlog-epic">
        <div class="bl-epic-head">
          <span class="bl-state ${e.state}"></span>
          ${e.url ? `<a class="bl-epic-title" href="${esc(e.url)}" target="_blank" rel="noopener" title="${esc(`${e.id} ${e.title}`)}">${esc(e.title)}</a>` : `<b class="bl-epic-title" title="${esc(e.title)}">${esc(e.title)}</b>`}
          <span class="badge" title="${e.kind === 'group' ? t('backlog.a_gitlab_group_epic') : t('backlog.the_epic_issue')}">${esc(e.id)}</span>
          <span class="spacer"></span>
          <span class="bl-tasks" title="${t('backlog.done_of_total_members_done_closed', { done: p.done, total: p.total })}"><span class="bl-bar"><span style="width:${pct}%"></span></span><span class="mono small">${p.done}/${p.total}</span></span>
        </div>
        <div class="small muted">${p.open} ${t('backlog.open_closed_closed_roadmapdone_done_in', { closed: p.closed, roadmapDone: p.roadmapDone })}${p.inRoadmap > p.roadmapDone ? t('backlog.value_planned', { value: p.inRoadmap - p.roadmapDone }) : ''}</div>
        ${e.members.length ? `<ul class="bl-epic-members">${e.members.map(member).join('')}</ul>` : `<p class="muted small">${t('backlog.no_members_yet')}</p>`}
        ${e.members.length ? `<button class="link-btn small" type="button" data-epic-filter="${esc(e.id)}">${t('backlog.show_its_issues_in_the_list')}</button>` : ''}
      </section>`;
    }).join('');
    const loose = issues.filter((i) => i.state === 'open' && matchesEpic(i, NONE));
    const none = `<section class="bl-epic-card bl-epic-none">
        <div class="bl-epic-head"><b class="bl-epic-title">${t('backlog.no_epic')}</b><span class="spacer"></span><span class="muted small">${t('backlog.open_issues_count', { count: loose.length })}</span></div>
        ${loose.length ? `<button class="link-btn small" type="button" data-epic-filter="${NONE}">${t('backlog.show_them_in_the_list')}</button>` : `<p class="muted small">${t('backlog.every_open_issue_is_in_an')}</p>`}
      </section>`;
    return `${bar}<div class="bl-epics">${cards}${none}</div>`;
  }

  const api = { epicOptions, epicProgress, epicsHtml, matchesEpic, NONE, pruneEpic };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BacklogEpics = api;
})(typeof window !== 'undefined' ? window : globalThis);
