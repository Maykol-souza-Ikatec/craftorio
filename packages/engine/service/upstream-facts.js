// @ts-check
// #197: a fork project's record with its upstream facts (projects.readUpstreamStatus: upstreamBehind,
// upstreamAhead, lastSync), for projects:list and projects:runs (the Projects screen and the project page).
// The facts fetch `upstream`: they are kept a few minutes per project and folder, so a list does not reach the
// network each time; a read that fails leaves the record without facts. A project that is not a fork (no `fork`,
// no git folder) is returned as it is.

const projects = require('../domains/project/projects');

const TTL_MS = 5 * 60e3;
const cache = new Map();

function factsOf(project) {
  const base = project.runDefaults?.base_branch || null;
  const key = `${project.id}\0${project.folder}\0${base || ''}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.facts;
  const facts = projects.readUpstreamStatus(project.folder, base).catch(() => null).then((found) => {
    // no facts (no `upstream` yet, a failed read) are not kept: the next list asks again
    if (!found && cache.get(key)?.facts === facts) cache.delete(key);
    return found;
  });
  cache.set(key, { at: Date.now(), facts });
  return facts;
}

// tests: forget the facts kept
function clearUpstreamFacts() {
  cache.clear();
}

async function withUpstreamFacts(project) {
  if (!project?.fork || !project.folder || project.isGit === false) return project;
  const facts = await factsOf(project);
  return facts ? { ...project, ...facts } : project;
}

module.exports = {
  clearUpstreamFacts,
  withUpstreamFacts,
};
