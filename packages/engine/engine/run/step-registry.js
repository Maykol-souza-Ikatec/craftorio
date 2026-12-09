// @ts-check
// The run's step registry (#177): the steps and the machine adapter's operations the modules above the run own
// (security, releases, refactor) join the run here, never through a require of theirs. The composition
// (packages/engine/domains/run/run-steps.js) lists them; the registry reads that list the first time it is asked, so
// a WorkflowRun built without the service (the CLI, the tests) knows them too.
// - stepMethods(): the WorkflowRun methods of those steps (workflow.js mixes them into the class; the step types
//   and their methods: field-rules.js MACHINE_STEP_TYPES and plain-machine-steps.js);
// - machineOperations(kind, helpers): the operations those modules add to the real or the simulated adapter
//   (machine-actions.js; helpers: the real adapter's runCommand, the simulated one's { sequences });
// - service(name): the functions of those modules the run's own steps call (security's dependency guard in
//   checkout.js, gates.js and dependency-check-step.js; the night's limits in costs.js).
// The template filters those modules own come the same way (domains/run/run-filters.js, read by templates.js).

'use strict';

/** @type {{ methods: Record<string, Function>[], machine: { real: Function, simulated: Function }[], services: Record<string, any> } | null} */
let composition = null;
const modules = () => (composition ||= require('../../domains/run/run-steps'));

/** @returns {Record<string, Function>[]} */
function stepMethods() {
  return modules().methods;
}

/**
 * @param {'real' | 'simulated'} kind
 * @param {any} [helpers]
 * @returns {Record<string, any>}
 */
function machineOperations(kind, helpers) {
  return Object.assign({}, ...modules().machine.map((m) => m[kind](helpers)));
}

/**
 * The run's own steps call these functions of the modules above it: 'dependencyGuard' (security, #166) and
 * 'nightLimits' (night, #337).
 * @param {'dependencyGuard' | 'nightLimits'} name
 * @returns {any}
 */
function service(name) {
  return modules().services[name];
}

module.exports = {
  machineOperations,
  service,
  stepMethods,
};
