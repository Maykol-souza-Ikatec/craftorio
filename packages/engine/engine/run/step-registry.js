// @ts-check
// The run's step registry (#177): the steps and the machine adapter's operations the modules above the run own
// (security, releases, refactor) join the run here, never through a require of theirs. The composition
// (packages/engine/domains/run/run-steps.js) lists them; the registry reads that list the first time it is asked, so
// a WorkflowRun built without the service (the CLI, the tests) knows them too.
// - stepMethods(): the WorkflowRun methods of those steps (workflow.js mixes them into the class; the step types
//   and their methods: field-rules.js MACHINE_STEP_TYPES and plain-machine-steps.js);
// - machineOperations(kind, helpers): the operations those modules add to the real or the simulated adapter
//   (machine-actions.js; helpers: the real adapter's runCommand, the simulated one's { sequences });
// - dependencyGuard() / nightLimits(): the functions of those modules the run's own steps call (security's
//   dependency guard in checkout.js, gates.js and dependency-check-step.js; the night's limits in costs.js), typed by
//   the ports below: the run declares what it calls, the modules above it provide it.
// The template filters those modules own come the same way (domains/run/run-filters.js, read by templates.js).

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

/** @type {{ methods: Record<string, Function>[], machine: { real: Function, simulated: Function }[], services: { dependencyGuard: DependencyGuardPort, nightLimits: NightLimitsPort } } | null} */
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

/** @returns {DependencyGuardPort} security's dependency guard (#166), for the run's own steps */
function dependencyGuard() {
  return modules().services.dependencyGuard;
}

/** @returns {NightLimitsPort} the night's limits (#337), for the run's cost limits */
function nightLimits() {
  return modules().services.nightLimits;
}

module.exports = {
  dependencyGuard,
  machineOperations,
  nightLimits,
  stepMethods,
};
