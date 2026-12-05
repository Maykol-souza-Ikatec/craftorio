// @ts-check
// An issue's label names and the value of a `prefix:` label (`area:releases` → 'releases'), shared by the
// release overview (domains/releases/release-overview.js) and the commit type/scope of a run (#279,
// engine/conventional-commits.js). Labels come as strings or as `{ name }` objects.
//   names(issue)              → the label names, trimmed, lower case
//   labelValue(list, prefix)  → the value after the first name starting with prefix, or null

/** @param {{ labels?: any[]|null }|null|undefined} issue @returns {string[]} */
const names = (issue) => (issue?.labels || []).map((l) => String(l?.name ?? l ?? '').trim().toLowerCase()).filter(Boolean);
/** @param {string[]} list @param {string} prefix @returns {string|null} */
const labelValue = (list, prefix) => list.find((n) => n.startsWith(prefix))?.slice(prefix.length).trim() || null;

module.exports = {
  labelValue,
  names,
};
