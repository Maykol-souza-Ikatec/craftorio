// @ts-check
// How a roadmap item names its issues (#207, moved out of roadmap.js): a project's local issues (the local backlog,
// a private Security issue: `local: true`, no URL) have their own identity, apart from the platform's issues and
// PRs, whose counter may later reach a local number. `issuesByKey` indexes the backlog by issueKey (the platform's
// number, "L-<n>" for a local issue) and URL; `issueOf` resolves one ref (URL, then the local id, then the bare
// number); `withLocalCopies` marks the item copies of local issues saved before #207.
const { itemIssues } = require('../backlog/issues');
const issueAuthor = require('../backlog/issue-author');
const { localRefMarker, readLocalIssues } = require('../backlog/local-backlog');
const {
  isLocalRef,
  issueKey,
  issueLabel,
  refNumber,
} = require('@craftorio/shared/roadmap-model');

/** A project's issues (synced and local, backlog.js readBacklog) by issueKey and, for the platform's, by URL too. */
function issuesByKey(issues) {
  const known = new Map();
  for (const i of issues || []) {
    if (!i) continue;
    known.set(issueKey(i), i);
    if (i.url) known.set(i.url, i);
  }
  return known;
}

/**
 * One issue of an item, from a number, an issue of the synced backlog or an item's issue. A ref with a URL is that
 * platform issue; one marked `local` the local issue; a bare number the platform's issue, else the local one with
 * that number (a project with no repository). Never a local issue for a platform ref, nor the other way round.
 */
function issueOf(ref, known) {
  const named = typeof ref === 'string' ? /^L-(\d+)$/i.exec(ref.trim()) : null; // "L-<n>": the local issue (a screen's, the Product Owner's)
  if (named) ref = { number: Number(named[1]), local: true };
  const number = refNumber(ref);
  if (!Number.isInteger(number) || number <= 0) throw new Error(`Not an issue number: ${JSON.stringify(ref)}`);
  const given = ref && typeof ref === 'object' ? ref : { number };
  const bare = !given.url && !given.local;
  const synced = (given.url && known.get(given.url)) || known.get(issueKey(given)) || (bare ? known.get(issueKey({ number, local: true })) : null);
  const src = { ...given, ...(synced || {}) };
  return {
    number, url: src.url || '', title: src.title || issueLabel(src), body: src.body || '', labels: src.labels || [], updatedAt: src.updatedAt || null,
    knownPullRequests: src.knownPullRequests || (src.pullRequests || []).map((p) => p.url),
    ...(isLocalRef(src) ? { local: true } : {}),
    ...issueAuthor.trustFields(src),
  };
}

/**
 * An item that points to a local issue keeps pointing to it when a writer sends it back as a bare number:
 * keepLocal(old item) maps a ref sent for it to the local one when the old item held that local issue.
 */
function keepLocal(old) {
  const oldLocal = new Set(old ? itemIssues(old).filter(isLocalRef).map((i) => refNumber(i)) : []);
  return (r) => {
    const given = r && typeof r === 'object' ? r : { number: refNumber(r) };
    return !given.url && !given.local && oldLocal.has(refNumber(given)) ? { ...given, local: true } : r;
  };
}

/**
 * The items' copies of local issues saved before #207 (no url, no `local`) get `local: true` (local-backlog.js
 * localRefMarker), so they stay the local issue's when a platform issue takes its number; the next write keeps
 * them. The local backlog is read only when such a copy exists.
 */
function withLocalCopies(dir, projectId, stages) {
  const legacy = (i) => !!i && !i.url && !i.local;
  const items = (s) => (Array.isArray(s?.items) ? s.items : []);
  if (!stages.some((s) => items(s).some((x) => itemIssues(x).some(legacy)))) return stages;
  const own = readLocalIssues(dir, projectId);
  if (!own?.length) return stages;
  const mark = localRefMarker(own.map((i) => ({ ...i, local: true })));
  const marked = (x) => {
    const list = itemIssues(x);
    const next = list.map(mark);
    return next.every((i, n) => i === list[n]) ? x : { ...x, ...next[0], issues: next };
  };
  return stages.map((s) => (items(s).length ? { ...s, items: s.items.map(marked) } : s));
}

module.exports = {
  issueOf,
  issuesByKey,
  keepLocal,
  withLocalCopies,
};
