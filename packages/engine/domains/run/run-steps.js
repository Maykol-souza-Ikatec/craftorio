// @ts-check
// The composition of the run's steps (#177): the machine steps and the machine adapter's operations the modules
// above the run own (security: `security_rerun`, the dependency check's inputs; releases: `release_version`,
// `release_notes`, ship, push_main and the release writes; refactor: `refactor_proposals`), listed here so the run
// (packages/engine/engine/) never requires them. The run's step registry (engine/run/step-registry.js) reads this
// list the first time it needs it, so a WorkflowRun built without the service (the CLI, the tests) knows them too.
// A new module-owned step: its module gives its methods (and its adapter's operations) in a file, and this list names
// it. The files are required one by one, inside the getters: the modules' entries keep their contracts (#178), and
// the releases steps render the run's templates, which read run-filters.js, so a require at load time would be a cycle.

'use strict';

module.exports = {
  // the WorkflowRun methods of the module-owned steps (mixed into the class like the run's own, workflow.js)
  get methods() {
    return [
      require('../security/security-rerun-step').methods,
      require('../releases/release-steps').methods,
      require('../refactor/refactor-proposals-steps').methods,
    ];
  },
  // the machine adapter's operations of those modules: { real(helpers), simulated({ sequences }) } each
  get machine() {
    return [require('../releases/release-machine'), require('../security/security-machine')];
  },
  // the functions of those modules the run's own steps call: security's dependency guard (the dependency check, its
  // gate and the run's dependency install, #166) and the night's limits (the run's cost limits, #337)
  get services() {
    return {
      dependencyGuard: require('../security/dependency-guard'),
      nightLimits: require('../night/night-limits'),
    };
  },
};
