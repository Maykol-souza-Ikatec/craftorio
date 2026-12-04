// @ts-check
// #210: the owner removes a release entry (its cut line and its block, the block's ⋮ menu) whatever
// its run did (held, failed, shipped). Pure: `withoutRelease(roadmap, releaseId, { alive })` gives the
// roadmap roadmap.js writes (`removeRelease`, the channel roadmap:remove-release). The stages after it
// no longer wait for it (a `releaseHold` on it is cleared; a paused roadmap stays paused until Resume).
// Its run folder is never touched: the run history and the Releases screen keep it. Its version goes
// to `removedReleases`, so the Roadmap no longer places it by its items' runs (RoadmapModel.roadmapReleases,
// #291); an Undo that brings the entry back draws it again (an entry always wins over the mark).
// Throws for an id that is no release of the roadmap, and for a release whose run is in progress
// (as runIsAlive in roadmap.js: with `alive` given its run decides, else `status: 'running'`): stop it first.
// #253 `withoutReleaseVersion`: a block with no entry (placed from a release run that did not ship) is
// hidden by its version alone; `withReleaseVersionBack` takes the mark back (Undo, a new run of it).
const { isRelease } = require('@craftorio/shared/roadmap-model');

/**
 * @param {any} roadmap
 * @param {string} releaseId
 * @param {{ alive?: ((runId: string) => boolean) | null }} [opts]
 */
function withoutRelease(roadmap, releaseId, { alive = null } = {}) {
  const entry = roadmap.stages.find((/** @type {any} */ s) => s.id === releaseId);
  if (!entry || !isRelease(entry)) throw new RemoveRefused(`No release ${releaseId} in this roadmap`);
  const running = alive ? entry.status !== 'shipped' && !!entry.runId && alive(entry.runId) : entry.status === 'running';
  if (running) throw new RemoveRefused(`Release ${entry.name || releaseId} is running: stop its run first`);
  const removed = entry.name ? withMark(roadmap, entry.name) : roadmap.removedReleases;
  return {
    ...roadmap,
    ...(roadmap.releaseHold === releaseId ? { releaseHold: null, error: null } : {}),
    ...(removed ? { removedReleases: removed } : {}),
    stages: roadmap.stages.filter((/** @type {any} */ s) => s.id !== releaseId),
  };
}

/**
 * #253: a block placed from a release run that did not ship has no entry: its version alone goes to
 * `removedReleases` (the stages stay). Refused while its release run goes (`running`, the channel decides).
 * @param {any} roadmap
 * @param {string} version
 * @param {{ running?: boolean }} [opts]
 */
function withoutReleaseVersion(roadmap, version, { running = false } = {}) {
  if (running) throw new RemoveRefused(`Release ${version} is running: stop its run first`);
  return { ...roadmap, removedReleases: withMark(roadmap, version) };
}

/** The roadmap's removed versions with this one marked (once). */
const withMark = (/** @type {any} */ roadmap, /** @type {string} */ version) => [...new Set([...(roadmap.removedReleases || []), String(version)])];

/**
 * #253: the version's mark taken back (Undo of a removal by version, a new release run of that version).
 * @param {any} roadmap
 * @param {string} version
 */
function withReleaseVersionBack(roadmap, version) {
  return { ...roadmap, removedReleases: (roadmap.removedReleases || []).filter((/** @type {string} */ v) => v !== String(version)) };
}

/** The owner's request cannot be done (no such release, a release running): the channel's client error. */
class RemoveRefused extends Error {}

module.exports = {
  RemoveRefused,
  withoutRelease,
  withoutReleaseVersion,
  withReleaseVersionBack,
};
