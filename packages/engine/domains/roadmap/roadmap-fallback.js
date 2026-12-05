// @ts-check
// #278 Workflow fallback on a roadmap item: the issue type whose own workflow is not installed and why the item runs
// another one ({ wanted, reason, type? }), kept on the item (roadmap.js cleanItem) so its row on the Roadmap says so.
'use strict';

// The item's `workflowFallback` field for cleanItem: the edit's, else the stored item's while the workflow is the
// same (an item moved to another workflow drops it), else nothing
function workflowFallbackField(raw, old, workflow) {
  const given = raw?.workflowFallback && typeof raw.workflowFallback === 'object' ? raw.workflowFallback : null;
  const f = given || (old?.workflow === workflow ? old?.workflowFallback : null);
  if (!f?.wanted) return {};
  return { workflowFallback: { wanted: String(f.wanted), reason: String(f.reason || ''), ...(f.type ? { type: String(f.type) } : {}) } };
}

module.exports = {
  workflowFallbackField,
};
