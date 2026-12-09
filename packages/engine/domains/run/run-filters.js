// @ts-check
// The composition of the run's template filters (#177): the filters the modules above the run own (security:
// `version_major`, `dependency_*`, `security_*`; releases: `release_flow_template`), listed here so the run's
// templates (engine/run/templates.js, which adds them to its environment) never require those modules.
// Kept apart from run-steps.js: the module-owned steps render templates, so one list for both would be a require cycle;
// each module's filters come from their own file, not the module's entry: the entries keep their contracts (#178),
// and releases' entry reaches files that render the run's templates.

'use strict';

// { <filter name>: fn } of every module, in this order
function templateFilters() {
  return { ...require('../security/security-filters').filters, ...require('../releases/release-filters').filters };
}

module.exports = {
  templateFilters,
};
