// @ts-check
// The PRs / MRs screen's write actions (#231: the old list's, kept when the new screen replaced it): a PR's Merge,
// Merge ignoring protection and Close. html(p) draws them with PrCard.buttons from the engine's mergeOptions (none
// once the PR ended; no Merge above a stack's bottom: the stack rule is the engine's) and the run card's test ids
// (pr-merge, pr-merge-admin, pr-close); a click is the screen's (data-pp-act="pull-action", never data-pr-action:
// pr-monitor-card.js's document handler takes those). run(el, ctx): Merge asks nothing, the other two ask first (the
// button's data-confirm); then a toast in the platform's words and ctx.onDone (the screen reads the list again).
// Uses app.js globals (api, esc, errMsg, t, showToast, confirmDialog), window.PrCard (buttons, rowHtml, setMerging),
// window.PullsView (platformText).
// Browser: window.PullsActions = { html, run }.

(() => {
  const ACTIONS = ['merge', 'merge_admin', 'close'];
  // a Merge / Close under way: the buttons are drawn disabled, a second click does nothing
  let acting = false;

  function html(p) {
    const list = window.PrCard.buttons(p.mergeOptions, { state: p.state }).filter((b) => ACTIONS.includes(b.id));
    const attrs = (b) => ` data-pp-act="pull-action" data-pull-action="${esc(b.id)}" data-url="${esc(p.url)}" data-number="${esc(p.number)}"${acting ? ' disabled' : ''}`;
    // no url: the screen's panes have their own platform link
    return window.PrCard.rowHtml(list, '', attrs, 'pulls-pull-actions');
  }

  /** @param {HTMLElement} el @param {{ platform: string | null, projectId: string | null, onDone: () => Promise<void> | void }} ctx */
  async function run(el, { platform, projectId, onDone }) {
    if (acting) return;
    const { pullAction: action, url, number, confirm } = el.dataset;
    if (!action || !url) return;
    if (confirm) {
      const yes = action === 'close' ? t('pr_card.close_confirm_yes') : t('pr_card.merge_admin_confirm_yes');
      if (!(await confirmDialog(el.textContent, confirm, yes))) return;
    }
    const text = (key, params) => window.PullsView.platformText(key, params, platform);
    acting = true;
    const restore = window.PrCard.setMerging(el);
    let r;
    try {
      r = await (action === 'close' ? api.closePullRequest(projectId, url) : api.mergePullRequest(projectId, url, action === 'merge_admin'));
    } catch (e) { r = { error: errMsg(e) }; }
    acting = false;
    restore();
    if (action === 'close' ? r?.closed : r?.merged) showToast(text(action === 'close' ? 'pulls.closed' : 'pulls.merged', { number }));
    else showToast(text('pulls.action_failed', { number, error: r?.error || (r?.blockers || []).join(', ') || '?' }));
    await onDone();
  }

  window.PullsActions = { html, run };
})();
