// @ts-check
// The run's composition, handed to the run at start (#499): the steps, the machine adapter's operations and the
// services of the modules above the run (run-steps.js) and their template filters (run-filters.js), installed into
// the run's step registry (engine/run/step-registry.js) by whoever starts runs: the service's run start
// (service/areas/runs.js) and the CLI (scripts/run.js). The run itself never requires them. Once per process: a
// second call does nothing.

'use strict';

const { useComposition } = require('../../engine/run/step-registry');
const runSteps = require('./run-steps');
const { templateFilters } = require('./run-filters');

function useRunComposition() {
  useComposition({
    methods: runSteps.methods,
    machineSteps: runSteps.machineSteps,
    machine: runSteps.machine,
    services: runSteps.services,
    filters: templateFilters(),
  });
}

module.exports = {
  useRunComposition,
};
