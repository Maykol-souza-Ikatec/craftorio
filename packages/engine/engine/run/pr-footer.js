// @ts-check
// The Craftorio footer of the PRs/MRs a run opens (#427, fragments/pr-pipeline.yaml `ci` / `pr_open`): the
// `pr_footer` value of a project's .craftorio/project.yaml normalised (`parsePrFooter`, re-exported by
// domains/project/project-manifest.js) and the run's template fields the footer reads (`prFooterOf` the
// project's choice, `workflowName`, `costLabel` the run's cost when the prompt renders).

const path = require('path');

/**
 * A pr_footer value → { enabled, text? }: on unless `false` or `enabled: false`, a non-empty `text` kept (the
 * project's own line). Any other value: the default. Never an error.
 * @param {*} v
 * @returns {{ enabled: boolean, text?: string }}
 */
function parsePrFooter(v) {
  if (v === false) return { enabled: false };
  const given = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const text = typeof given.text === 'string' ? given.text.trim() : '';
  return { enabled: given.enabled !== false, ...(text ? { text } : {}) };
}

/**
 * ctx.pr_footer: the project's choice (setup.js resolveRunSettings), on by default.
 * @param {{ pr_footer?: { enabled: boolean, text?: string } }} runSettings
 */
function prFooterOf(runSettings) {
  return runSettings.pr_footer || { enabled: true };
}

/**
 * ctx.workflow_name: the workflow's metadata.name, else its file name.
 * @param {*} wf
 * @param {string} file
 */
function workflowName(wf, file) {
  return wf?.metadata?.name || path.basename(file, path.extname(file));
}

/**
 * ctx.run_cost(): the run's cost so far, as the footer prints it.
 * @param {number} usd
 */
function costLabel(usd) {
  return `US$ ${usd.toFixed(2)}`;
}

module.exports = {
  costLabel,
  parsePrFooter,
  prFooterOf,
  workflowName,
};
