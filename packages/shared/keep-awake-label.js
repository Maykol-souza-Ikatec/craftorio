// @ts-check
// Keep awake's status line (#162, #519), one rule for the host and the page: Off, "On: waiting for work", or what
// keeps the computer awake ("Active: 2 runs, roadmap stage 3/6, 1 queued"; a disabled stage, #284, said apart).
// `t(key, params)` says it: the host passes the English catalog (apps/desktop/host/keep-awake.js keepAwakeLabel,
// its log and state.label), the page the interface language (packages/ui-kit/keep-awake.js).
// - keepAwakeWork(work, t): what keeps it awake, from workToDo's { runs, roadmaps, queued };
// - keepAwakeStatus({ enabled, holding, work }, t): the whole line.
// Browser: window.KeepAwakeLabel; Node: module.exports.
(function (root) {
  /** @typedef {(key: string, params?: Record<string, any>) => string} Say */
  /** @typedef {{ active?: boolean, runs?: number, roadmaps?: { stage?: number, of?: number, disabled?: number }[], queued?: number }} Work */

  /** @param {Work | null | undefined} work @param {Say} t */
  function keepAwakeWork(work, t) {
    const parts = [];
    if (work?.runs) parts.push(t('keep_awake.runs_count', { count: work.runs }));
    const [one, ...more] = work?.roadmaps || [];
    if (one && !more.length) {
      parts.push(!(one.of && one.stage) ? t('keep_awake.roadmap')
        : one.disabled ? t('keep_awake.roadmap_stage_disabled', { stage: one.stage, of: one.of, disabled: one.disabled })
          : t('keep_awake.roadmap_stage', { stage: one.stage, of: one.of }));
    }
    if (more.length) parts.push(t('keep_awake.roadmaps_count', { count: more.length + 1 }));
    if (work?.queued) parts.push(t('keep_awake.queued_count', { count: work.queued }));
    return parts.join(', ');
  }

  /** @param {{ enabled?: boolean, holding?: boolean, work?: Work | null }} state @param {Say} t */
  function keepAwakeStatus({ enabled, holding, work } = {}, t) {
    if (!enabled) return t('keep_awake.off');
    if (!work?.active) return t('keep_awake.on_waiting_for_work');
    return t(holding ? 'keep_awake.active_value' : 'keep_awake.on_value', { value: keepAwakeWork(work, t) });
  }

  const api = { keepAwakeStatus, keepAwakeWork };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KeepAwakeLabel = api;
})(typeof window !== 'undefined' ? window : globalThis);
