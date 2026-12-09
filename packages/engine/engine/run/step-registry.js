// @ts-check
// The run's step registry (#177, #499): the steps, the machine adapter's operations and the template filters the
// modules above the run own (security, releases, refactor) join the run here, never through a require of theirs, and
// the registry requires nothing above the run either: whoever starts runs (the service's run start, the CLI
// scripts/run.js) hands it the composition with useComposition() (packages/engine/domains/run/run-composition.js
// builds it), before the first run.
// - useComposition(composition): installs it, once per process (a second call is ignored); the parts of the run
//   that read it when they load (workflow.js mixes the step methods into the class, templates.js adds the filters to
//   its environment) register with onComposition(fn), called at once when the composition is already there;
// - stepMethods(): the WorkflowRun methods of the steps (the step types and their methods: field-rules.js
//   MACHINE_STEP_TYPES and plain-machine-steps.js); since #179 the run's own machine steps (run/steps.js) join the
//   run here too, first, so the kernel (workflow.js and the kernel files of engine/run/) requires no step file;
// - plainMachineSteps(): the plain machine steps' type → method table (run/plain-machine-steps.js, #179);
// - requireComposition(what): throws a clear error when no composition was handed (workflow.js calls it before a
//   machine step would fall into the agent branch);
// - machineOperations(kind, helpers): the operations those modules add to the real or the simulated adapter
//   (machine-actions.js; helpers: the real adapter's runCommand, the simulated one's { sequences });
// - dependencyGuard() / nightLimits(): the functions of those modules the run's own steps call (security's
//   dependency guard in checkout.js, gates.js and dependency-check-step.js; the night's limits in costs.js), typed by
//   the ports below: the run declares what it calls, the modules above it provide it.

'use strict';

/**
 * What the run calls of security's dependency guard (#166, #232: packages/engine/domains/security/dependency-guard.js).
 * @typedef {object} DependencyGuardPort
 * @property {(text: any) => string} oneLine
 * @property {(what: { base: any, head: any, lookups?: any, now?: Date, allowedScript?: (name: string, version: string) => boolean, approved?: Iterable<string>, registries?: string[], signal?: AbortSignal }) => Promise<any>} checkDependencies
 * @property {(dir: string, name: string, version: string) => boolean} installScriptAllowed
 * @property {(dir: string, name: string, version: string) => void} allowInstallScript
 * @property {(where: { repo: string, base: string, dir?: string }) => string[]} projectApprovedScripts
 */
/**
 * What the run calls of the night's limits (#337: packages/engine/domains/night/night-limits.js).
 * @typedef {object} NightLimitsPort
 * @property {(day: any, tonight: any, granted?: any) => { context?: number, cost?: number, duration?: number, turns: number }} effectiveLimits
 */
/**
 * What the run is handed at start (#499).
 * @typedef {object} RunComposition
 * @property {Record<string, Function>[]} methods the WorkflowRun methods of the steps: the run's own (run/steps.js), then the module-owned ones
 * @property {Record<string, string>} machineSteps the plain machine steps: step type → WorkflowRun method (#179)
 * @property {{ real: Function, simulated: Function }[]} machine the machine adapter's operations of those modules
 * @property {{ dependencyGuard: DependencyGuardPort, nightLimits: NightLimitsPort }} services what the run's own steps call
 * @property {Record<string, Function>} filters the template filters of those modules ({ <filter name>: fn })
 */

/** @type {RunComposition | null} */
let composition = null;
/** @type {((composition: RunComposition) => void)[]} */
const listeners = [];

// what the run knows before it is handed a composition: no step, operation or filter
const NONE = { methods: [], machineSteps: {}, machine: [], filters: {} };
const modules = () => composition || NONE;

/**
 * Throws when the run was handed no composition: what it names (a service, a machine step) is not there.
 * @param {string} what
 * @returns {RunComposition}
 */
function requireComposition(what) {
  if (!composition) throw new Error(`the run has no composition, so no ${what}: whoever starts runs hands it with useRunComposition() (packages/engine/domains/run/run-composition.js, #499)`);
  return composition;
}

// a service of the modules, which a run without its composition cannot call
const service = (/** @type {'dependencyGuard' | 'nightLimits'} */ name) => requireComposition(name).services[name];

/** @param {RunComposition} given */
function useComposition(given) {
  if (composition) return;
  composition = given;
  for (const fn of listeners) fn(given);
}

/** @param {(composition: RunComposition) => void} fn */
function onComposition(fn) {
  listeners.push(fn);
  if (composition) fn(composition);
}

/** @returns {Record<string, Function>[]} */
function stepMethods() {
  return modules().methods;
}

/** @returns {Record<string, string>} the plain machine steps: step type → WorkflowRun method */
function plainMachineSteps() {
  return modules().machineSteps || {};
}

/**
 * @param {'real' | 'simulated'} kind
 * @param {any} [helpers]
 * @returns {Record<string, any>}
 */
function machineOperations(kind, helpers) {
  return Object.assign({}, ...modules().machine.map((m) => m[kind](helpers)));
}

/** @returns {DependencyGuardPort} security's dependency guard (#166), for the run's own steps */
function dependencyGuard() {
  return /** @type {DependencyGuardPort} */ (service('dependencyGuard'));
}

/** @returns {NightLimitsPort} the night's limits (#337), for the run's cost limits */
function nightLimits() {
  return /** @type {NightLimitsPort} */ (service('nightLimits'));
}

module.exports = {
  dependencyGuard,
  machineOperations,
  nightLimits,
  onComposition,
  plainMachineSteps,
  requireComposition,
  stepMethods,
  useComposition,
};
