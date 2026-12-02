// Simulated local issues on the Backlog and the Roadmap (#38): in simulation, a project with no remote files its issues
// into the local backlog marked `simulated: true` (the Product Owner's Create, a simulated issue run). They carry a
// "Simulated" badge (badge(i) in a Backlog row's labels line, cardBadge(i) on a roadmap card) and the Backlog shows an
// info alert whose one action removes them all (channel backlog:clear-simulated, after the confirm modal's Yes).
// isSimulatedIssue: an issue marked simulated (not RoadmapModel.isSimulated, which tells a mock item or run); a stage
// planned with one is planned as simulated (backlog.js roadmapGroup).
// Browser: window.BacklogSimulated (it reaches the page through window.BacklogActions, window.api and confirmDialog);
// Node: module.exports.
(function (root) {
  const t = (...a) => (typeof module === 'object' && module.exports ? require('@craftorio/shared/i18n') : root.I18n)?.t(...a) ?? a[0];

  const isSimulatedIssue = (i) => i?.simulated === true;

  /** The Backlog row's (and kanban card's) "Simulated" badge. */
  const badge = (i) => (isSimulatedIssue(i) ? `<span class="badge" data-testid="backlog-simulated-badge">${t('backlog.simulated')}</span>` : '');

  /** The roadmap card's "Simulated" badge, when one of its issues is simulated. */
  const cardBadge = (issues) => ((issues || []).some(isSimulatedIssue) ? `<span class="badge" data-testid="roadmap-card-simulated">${t('backlog.simulated')}</span>` : '');

  async function clear() {
    const actions = root.BacklogActions;
    const yes = await root.confirmDialog?.(t('backlog.simulated_issues_clear_title'), t('backlog.simulated_issues_clear_message'), t('backlog.simulated_issues_clear_confirm'));
    if (!yes) return;
    try {
      actions.showData(await root.api.clearSimulatedIssues(actions.projectId()));
    } catch (err) {
      root.showToast?.(t('backlog.simulated_issues_clear'), err?.message || String(err));
    }
  }

  /** The page alert (alerts.js) while the Backlog holds simulated issues: [] when it holds none. */
  function alerts(data, projectId) {
    const count = (data?.issues || []).filter(isSimulatedIssue).length;
    if (!count) return [];
    return [{
      id: `simulated:${projectId}`,
      level: 'info',
      title: t('backlog.simulated_issues_title'),
      text: t('backlog.simulated_issues_text', { count }),
      actions: [{ label: t('backlog.simulated_issues_clear'), attrs: { 'data-testid': 'backlog-clear-simulated' }, onClick: clear }],
    }];
  }

  const api = {
    alerts,
    badge,
    cardBadge,
    isSimulatedIssue,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BacklogSimulated = api;
})(typeof window !== 'undefined' ? window : globalThis);
