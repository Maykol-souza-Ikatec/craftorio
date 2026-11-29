/* global api, errMsg, esc, t */
// #781: what the wizard is doing, as activity lines (packages/ui-kit/activity-line.js), split out of
// project-wizard.js (its size cap). window.ProjectWizardActivity({ cur, loadReview, platformLabel, renderSoon }):
// (#140: step 3's analysis lines wizard-phase-git / -files / -oracle are gone: project-wizard-terminal.js says it in
// more detail)
// - backlogLine(): wizard-review-backlog-activity while the backlog is read (api.backlogProgress at the opening and
//   every second, followBacklog), backlogBody(): its summary and issues (#37: open, not archived, most recent first,
//   counted as open; window.BacklogArchive), that none is open, or that the repository has
//   Issues turned off (#845: wizard-review-backlog-issues-disabled, a link to its settings, no Retry), and backlogFailure(): the
//   failed read's reason with wizard-review-backlog-retry (readBacklog(pid) reads it; onClick(e), before the wizard's: that Retry);
// - #852 languagesBlock(state): the review's project card languages: the bar once the facts are read, before that
//   wizard-review-languages-loading (a skeleton bar and "Reading the languages…") while the project map is pending, and
//   wizard-review-languages-failed when readFacts(pid) (api.architectureFacts) failed;
// - stop(): the timer, when the wizard closes.
// Each read draws the wizard only when the progress changed.
// Uses app.js globals (api, errMsg, esc, t) and window.ActivityLine.

(function () {
  const TICK_MS = 1000;
  // the engine's words (backlog.js syncBacklog, issues.js fetchIssues) for a project with no platform to read issues from
  const NO_TRACKER = /no repository|not a recognizable git URL/i;

  window.ProjectWizardActivity = function ({ cur, loadReview, platformLabel, renderSoon }) {
    const Line = () => window.ActivityLine;
    let backlogTimer = null;

    // the Backlog card's running line: from where and how far (the count grows with each step of the read)
    function backlogLine() {
      const p = cur().backlogProgress;
      const source = p?.source ? platformLabel(p.source) : null;
      const read = Number(p?.read) || 0;
      const meta = read ? (p.total != null ? t('onboarding.backlog_read_of', { read, total: p.total }) : String(read)) : '';
      return Line().html({ state: 'running', testid: 'wizard-review-backlog-activity', text: source ? t('onboarding.backlog_reading_from', { source }) : t('onboarding.review_pending_backlog'), meta });
    }

    const backlogDone = (count) => Line().html({ state: 'done', testid: 'wizard-review-backlog-activity', text: t('onboarding.review_backlog_empty'), summary: count ? t('onboarding.backlog_open', { count }) : '' });

    // #37: the work to do: open issues without the `archived` label (BacklogArchive), most recent first
    const updatedAt = (i) => Date.parse(i.updatedAt) || 0;
    const openIssues = (issues) => {
      const A = window.BacklogArchive;
      return (issues || []).filter((i) => A.issueState(i) === 'open' && !A.hasLabel(i, A.ARCHIVED_LABEL)).sort((a, b) => updatedAt(b) - updatedAt(a));
    };

    // the Backlog card of a failed read: its reason with its Retry; '' with none
    function backlogFailure() {
      const reason = cur().backlogError;
      return reason ? Line().html({ state: 'failed', testid: 'wizard-review-backlog-activity', reason, retry: { label: t('onboarding.retry'), attrs: 'data-act="retry-backlog" data-testid="wizard-review-backlog-retry"' } }) : '';
    }

    // #845: the repository has Issues turned off: a state, not a failure (no Retry), with a link to its settings
    function issuesDisabledBody(data) {
      const P = window.Platforms;
      const parsed = P?.parseRepoUrl(data.repo);
      const url = parsed ? P.findPlatform(data.platform)?.settingsUrl?.(parsed) : null;
      const link = url ? `<a class="small" data-testid="wizard-review-backlog-settings-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(t('backlog.repository_settings'))}</a>` : '';
      return `<div data-testid="wizard-review-backlog-issues-disabled">${Line().html({ state: 'done', testid: 'wizard-review-backlog-activity', text: t('backlog.issues_disabled') })}${link}</div>`;
    }

    // the Backlog card once read: the summary and the issues, or that it is empty
    function backlogBody() {
      if (cur().review.backlog?.issuesDisabled) return issuesDisabledBody(cur().review.backlog);
      const issues = openIssues(cur().review.backlog?.issues);
      if (!issues.length) return backlogDone(0);
      return `${backlogDone(issues.length)}<ul class="wizard-review-list">${issues.map((i) => `<li class="fit-box"><span class="mono muted">#${esc(i.number)}</span> <span class="text-cut" title="${esc(i.title)}">${esc(i.title)}</span></li>`).join('')}</ul>`;
    }

    // the review's read: the cache, synced when it was never read (followed: this card shows the count). Nowhere to read
    // from is an empty backlog; any other failure (not signed in, no network) is kept for the card, which answers null either way
    function readBacklog(pid) {
      const c = cur();
      return Promise.resolve(api.getBacklog?.(pid)).then((data) => data || api.syncBacklog?.(pid, null, true)).catch((e) => {
        if (!NO_TRACKER.test(errMsg(e))) c.backlogError = errMsg(e);
        return null;
      });
    }

    // #852: the review's facts read; a failure is kept on the review (review.factsFailed) for the languages block, which
    // answers null either way
    function readFacts(pid) {
      const review = cur().review;
      return Promise.resolve(api.architectureFacts?.(pid)).catch(() => { review.factsFailed = true; return null; });
    }

    // #852: the project card's languages (#781: the Health tab's bar) once the facts are read; until then, while the
    // project map runs or its facts are read (`state` 'pending', the card's sectionState), a skeleton of the bar saying it
    // loads; a failed read says so in one line; a project map that failed, was skipped or left for later shows nothing
    function languagesBlock(state) {
      const { facts, factsFailed } = cur().review;
      if (facts) return `<div class="wizard-review-languages" data-testid="wizard-review-languages">${window.ProjectHealth?.languagesHtml(facts.model?.languages) || ''}</div>`;
      if (factsFailed) return `<p class="muted small" data-testid="wizard-review-languages-failed">${esc(t('onboarding.review_languages_failed'))}</p>`;
      if (state !== 'pending') return '';
      return `<div class="wizard-review-languages wizard-review-loading" data-testid="wizard-review-languages-loading" role="status">
          <span class="wizard-review-skeleton" aria-hidden="true"></span><span class="muted small">${esc(t('onboarding.review_languages_loading'))}</span></div>`;
    }

    // the wizard's clicks, before its own handler: the Backlog's Retry puts the card back to reading; true when handled
    function onClick(e) {
      const c = cur();
      if (!c || e.target?.closest?.('[data-act]')?.dataset.act !== 'retry-backlog') return false;
      c.backlogError = null;
      c.backlogProgress = null;
      delete c.review.backlog;
      loadReview();
      renderSoon();
      return true;
    }

    function stopBacklog() {
      clearInterval(backlogTimer);
      backlogTimer = null;
    }

    function followBacklog() {
      const c = cur();
      if (!c?.projectId || c.review.backlog !== undefined) { stopBacklog(); return; }
      const pid = c.projectId;
      backlogTimer ||= setInterval(followBacklog, TICK_MS);
      Promise.resolve().then(() => api.backlogProgress?.(pid)).then((progress) => {
        if (cur() !== c || c.review.backlog !== undefined) return;
        const changed = JSON.stringify(progress ?? null) !== JSON.stringify(c.backlogProgress ?? null);
        c.backlogProgress = progress ?? null;
        if (changed) renderSoon();
      }).catch(() => {}); // the line stays as it is
    }

    function stop() {
      stopBacklog();
    }

    return {
      backlogBody,
      backlogFailure,
      backlogLine,
      followBacklog,
      languagesBlock,
      onClick,
      readBacklog,
      readFacts,
      stop,
    };
  };
}());
