// @ts-check
// The Plan front's channels' shared reads (channels/docs.js, channels/plan-signoff.js, #331):
// - runDir(ctx, runId): a run's folder (ctx.runFolder, else <workspace>/runs/<runId>);
// - syncedBacklog(ctx, projectId): the project's Backlog as last synced (closed issues included), null without one.
const path = require('path');
const backlog = require('@craftorio/engine/domains/backlog/backlog');

/** @param {any} ctx @param {string} runId */
const runDir = (ctx, runId) => (ctx.runFolder ? ctx.runFolder(runId) : path.join(ctx.ws.runs, path.basename(String(runId))));

/** @param {any} ctx @param {string} projectId */
function syncedBacklog(ctx, projectId) {
  if (!ctx.ws?.backlog) return null;
  try { return backlog.readBacklog(ctx.ws.backlog, projectId); } catch { return null; }
}

module.exports = {
  runDir,
  syncedBacklog,
};
