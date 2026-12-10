// @ts-check
// The releases module's template filters (moved out of engine/run/templates.js, #177): the run's templates get them
// from the composition (packages/engine/domains/run/run-filters.js), never by requiring this module.
// - `release_flow_template` (#285): a release-flow template's files and secrets for ci.yaml's change step
//   (release-flow-templates.js); '' without a flow. An unknown flow is said, never thrown: a prompt never fails on it.
//     {{ inputs.template | release_flow_template(inputs.git_platform) }}

'use strict';

const releaseFlowTemplates = require('./release-flow-templates');

/** @type {Record<string, (...args: any[]) => any>} */
const filters = {
  release_flow_template: (flow, platform) => {
    try { return releaseFlowTemplates.templateText(flow, platform); } catch (e) { return `Unknown release-flow template: ${String(flow)} (${e.message})`; }
  },
};

module.exports = {
  filters,
};
