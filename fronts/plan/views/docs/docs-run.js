// @ts-check
// Documents screen (#328, closes #320, views/docs/docs.js): the moment a write-doc run is in while it works, read
// from its recorded events only (frames C4a-C4f). Moments: 'first-draft' (the steps of STEP_MOMENTS, consecutive
// ones one stretch), 'applying' (a writer turn of the edit gate: session.message_sent → session.message_received
// with step_id 'edit'), 'reviewing' (the review step), 'merging' (the accept of `approval` or an approved
// `merge_blocked` → action.executed 'merge: local' / worktree.merged / an approval.requested of merge_blocked) and
// 'filing-issues' (file_issues). A gate waiting for the person or a run that ended is no moment (null).
// Pure part (Node and page): current(events, now) → null | { id, startedAt, elapsedMs }; stretches(events) → the
// finished stretches [{ id, ms }]; usual(runs, id) → the median ms of a moment over past runs' events (null when
// none); duration(ms) → '12 s' / '1 min 12 s' / '2 min'. Page part: momentHtml({ moment, usualMs }) → the moment's
// label, its elapsed time and the usual duration (only when known). Uses app.js globals (esc, t).
// Browser: window.DocsRun; Node: module.exports (STEP_MOMENTS, current, duration, stretches, usual).
(function (root) {
  'use strict';

  /** @type {Record<string, any>} */
  const g = /** @type {Record<string, any>} */ (/** @type {unknown} */ (root)); // the page's window or Node's globalThis

  /** @type {Record<string, string>} */
  const STEP_MOMENTS = {
    scope: 'first-draft',
    evidence: 'first-draft',
    compete: 'first-draft',
    draft: 'first-draft',
    review: 'reviewing',
    file_issues: 'filing-issues',
  };
  // DocsList.RUN_ENDED's rule, plus an interrupted run: nothing runs after them
  const ENDED = new Set(['workflow.finished', 'run.finished', 'run.failed', 'run.cancelled', 'run.interrupted']);

  /** @param {any} ev */
  const msOf = (ev) => Date.parse(String(ev?.ts || ''));

  // one pass over the events: the finished stretches and the moment still open after the last event
  /** @param {any[] | undefined} events */
  function walk(events) {
    /** @type {Array<{ id: string, ms: number }>} */
    const done = [];
    /** @type {{ id: string, start: number } | null} */
    let open = null;
    /** @type {{ id: string, start: number } | null} */
    let draftEnded = null; // a first-draft step just finished: the next first-draft step continues its stretch
    const finish = (/** @type {any} */ ev) => {
      if (open) done.push({ id: open.id, ms: Math.max(0, msOf(ev) - open.start) });
      open = null;
    };
    for (const ev of Array.isArray(events) ? events : []) {
      const type = ev?.type;
      const moment = STEP_MOMENTS[ev?.step_id];
      if (type === 'step.started' && moment) {
        if (moment === 'first-draft' && draftEnded) {
          done.pop();
          open = draftEnded;
        } else open = { id: moment, start: msOf(ev) };
        draftEnded = null;
        continue;
      }
      if (type === 'step.finished' && moment) {
        if (open && open.id === moment) {
          const was = open;
          finish(ev);
          draftEnded = moment === 'first-draft' ? was : null;
        }
        continue;
      }
      if (type === 'step.started' || type === 'session.message_sent' || type === 'approval.requested' || type === 'approval.resolved' || ENDED.has(type)) draftEnded = null;
      if (type === 'session.message_sent' && ev.step_id === 'edit') open = { id: 'applying', start: msOf(ev) };
      else if (type === 'session.message_received' && ev.step_id === 'edit') { if (open?.id === 'applying') finish(ev); }
      else if (type === 'approval.resolved') {
        const accept = (ev.step_id === 'approval' && ev.choice === 'accept') || (ev.step_id === 'merge_blocked' && ev.approved === true);
        open = accept ? { id: 'merging', start: msOf(ev) } : null;
      } else if (type === 'approval.requested') {
        if (open?.id === 'merging' && ev.step_id === 'merge_blocked') finish(ev);
        else open = null; // a gate waits for the person
      } else if ((type === 'action.executed' && ev.command === 'merge: local') || type === 'worktree.merged') {
        if (open?.id === 'merging') finish(ev);
      } else if (ENDED.has(type)) open = null;
    }
    return { done, open };
  }

  /** @param {any[] | undefined} events @param {number} now */
  function current(events, now) {
    const { open } = walk(events);
    if (!open || !Number.isFinite(open.start)) return null;
    return { id: open.id, startedAt: open.start, elapsedMs: Math.max(0, now - open.start) };
  }

  /** @param {any[] | undefined} events */
  const stretches = (events) => walk(events).done.filter((s) => Number.isFinite(s.ms));

  /** @param {any[][]} runs @param {string} id */
  function usual(runs, id) {
    const all = (runs || []).flatMap((ev) => stretches(ev)).filter((s) => s.id === id).map((s) => s.ms).sort((a, b) => a - b);
    if (!all.length) return null;
    const mid = Math.floor(all.length / 2);
    return all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2;
  }

  /** @param {number} ms */
  function duration(ms) {
    const s = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
    if (s < 60) return `${s} s`;
    const rest = s % 60;
    return rest ? `${Math.floor(s / 60)} min ${rest} s` : `${Math.floor(s / 60)} min`;
  }

  const api = { STEP_MOMENTS, current, duration, stretches, usual };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }

  // the run's moment, its elapsed time and the usual duration of that moment ('' without a moment)
  /** @param {{ moment: { id: string, elapsedMs: number } | null, usualMs?: number | null }} args */
  function momentHtml({ moment, usualMs }) {
    if (!moment) return '';
    const label = g.t(`docs.run_moment_${moment.id.replace(/-/g, '_')}`);
    const known = typeof usualMs === 'number' && Number.isFinite(usualMs);
    return `<span class="docs-run-moment" data-testid="docs-run-moment" data-moment="${g.esc(moment.id)}" role="status">` + // i18n-ignore
      `<span class="docs-run-dot" aria-hidden="true"></span><span class="docs-run-label">${g.esc(label)}</span>` + // i18n-ignore
      `<span class="docs-run-elapsed mono" data-testid="docs-run-elapsed">${g.esc(duration(moment.elapsedMs))}</span>` + // i18n-ignore
      (known ? `<span class="docs-run-usual" data-testid="docs-run-usual">· ${g.esc(g.t('docs.run_usual', { duration: duration(/** @type {number} */ (usualMs)) }))}</span>` : '') + // i18n-ignore
      '</span>';
  }

  g.DocsRun = { ...api, momentHtml };
})(typeof window !== 'undefined' ? window : globalThis);
