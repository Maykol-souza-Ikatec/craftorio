// @ts-check
// #159 Security findings on a roadmap item: the Security tab's findings a security.yaml item fixes, kept on the
// item ([{ id, label }], roadmap.js cleanItem) so its row on the Roadmap lists them; an edit without findings keeps
// the stored ones.
'use strict';

// The findings as stored: each { id, label } with a label (null when none)
function cleanFindings(list) {
  if (!Array.isArray(list)) return null;
  const clean = list.filter((f) => f && typeof f === 'object' && f.id).map((f) => ({ id: String(f.id), label: String(f.label || f.id).slice(0, 200) }));
  return clean.length ? clean : null;
}

// The item's `findings` field for cleanItem: the edit's, else the stored item's, else nothing; with it #161's
// `prioritizedAt` (when Create issue and prioritize placed it: refactor-cadence.js placeRefactor's few minutes window)
function findingsField(raw, old) {
  const findings = cleanFindings(raw?.findings) || cleanFindings(old?.findings);
  const prioritizedAt = String(raw?.prioritizedAt ?? old?.prioritizedAt ?? '').trim();
  return { ...(findings ? { findings } : {}), ...(prioritizedAt ? { prioritizedAt } : {}) };
}

module.exports = {
  cleanFindings,
  findingsField,
};
