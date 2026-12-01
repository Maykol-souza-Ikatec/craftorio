// @ts-check
// #197: a fork project's record with its upstream facts (projects.readUpstreamStatus: upstreamBehind,
// upstreamAhead, upstreamBase, lastSync), for projects:list and projects:runs (the Projects screen and the project
// page). Each read counts locally (the last fetch of `upstream`, no network), so a landed sync or a Refresh shows
// at once; `git fetch upstream` runs in the background, at most once every few minutes per folder and base, and
// the next read counts with it (a list never waits on the network). runInProgress: a run of the project is live
// (running, waiting at a gate or paused: the service's activeRuns), which blocks Sync with the original.
// syncEstimate ({ costUsd, minutes, basis }, chain-model estimateCost): from the project's past sync-fork runs,
// when the caller passes them. A project that is not a fork (no `fork`, no git folder) is returned as it is.

const chain = require('@craftorio/shared/chain-model');
const projects = require('../domains/project/projects');

const FETCH_EVERY_MS = 5 * 60e3;
const fetches = new Map();

function fetchInBackground(project, base) {
  const key = `${project.folder}\0${base || ''}`;
  const hit = fetches.get(key);
  if (hit && (hit.pending || Date.now() - hit.at < FETCH_EVERY_MS)) return;
  const entry = { at: Date.now(), pending: true, promise: Promise.resolve() };
  entry.promise = projects.readUpstreamStatus(project.folder, base, { fetch: true }).catch(() => null).then((found) => {
    entry.pending = false;
    // nothing fetched (no `upstream` yet, a failed read): the next list tries again
    if (!found && fetches.get(key) === entry) fetches.delete(key);
  });
  fetches.set(key, entry);
}

// tests: the background fetches in flight, settled
function upstreamFetches() {
  return Promise.all([...fetches.values()].map((x) => x.promise));
}

// tests: forget when each folder was fetched
function clearUpstreamFacts() {
  fetches.clear();
}

function syncEstimate(runs) {
  const [item] = chain.estimateCost(['sync-fork.yaml'], runs).items;
  return { costUsd: item.costUsd, minutes: item.minutes, basis: item.basis };
}

/**
 * @param {any} project
 * @param {{ activeRuns?: { projectId?: string }[], runs?: any[] }} [opts] activeRuns: the live runs (ctx.activeRuns());
 *   runs: the project's runs, for syncEstimate
 */
async function withUpstreamFacts(project, { activeRuns = [], runs } = {}) {
  if (!project?.fork || !project.folder || project.isGit === false) return project;
  const base = project.runDefaults?.base_branch || null;
  fetchInBackground(project, base);
  const facts = await projects.readUpstreamStatus(project.folder, base, { fetch: false }).catch(() => null);
  if (!facts) return project;
  const out = { ...project, ...facts, runInProgress: (activeRuns || []).some((r) => r?.projectId === project.id) };
  if (runs) out.syncEstimate = syncEstimate(runs);
  return out;
}

module.exports = {
  clearUpstreamFacts,
  upstreamFetches,
  withUpstreamFacts,
};
