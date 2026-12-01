// @ts-check
// #210: the owner removes a release entry (its cut line and its block, the block's ⋮ menu) whatever
// its run did (held, failed, shipped). Pure: `withoutRelease(roadmap, releaseId, { alive })` gives the
// roadmap roadmap.js writes (`removeRelease`, the channel roadmap:remove-release). The stages after it
// no longer wait for it (a `releaseHold` on it is cleared; a paused roadmap stays paused until Resume).
// Its run folder is never touched: the run history and the Releases screen keep it.
// Throws for an id that is no release of the roadmap, and for a release whose run is in progress
// (`status: 'running'`, or `alive(runId)` true for a release not shipped): stop it first.
const { isRelease } = require('@craftorio/shared/roadmap-model');

/**
 * @param {any} roadmap
 * @param {string} releaseId
 * @param {{ alive?: ((runId: string) => boolean) | null }} [opts]
 */
function withoutRelease(roadmap, releaseId, { alive = null } = {}) {
  const entry = roadmap.stages.find((/** @type {any} */ s) => s.id === releaseId);
  if (!entry || !isRelease(entry)) throw new Error(`No release ${releaseId} in this roadmap`);
  const running = entry.status === 'running' || (entry.status !== 'shipped' && entry.runId && alive?.(entry.runId));
  if (running) throw new Error(`Release ${entry.name || releaseId} is running: stop its run first`);
  return {
    ...roadmap,
    ...(roadmap.releaseHold === releaseId ? { releaseHold: null, error: null } : {}),
    stages: roadmap.stages.filter((/** @type {any} */ s) => s.id !== releaseId),
  };
}

module.exports = {
  withoutRelease,
};
