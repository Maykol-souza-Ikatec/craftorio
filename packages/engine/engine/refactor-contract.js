// @ts-check
// #495: the Refactor workflow's contract kind (workflows/refactor.yaml, input `contract`), the template
// context's `contract`: what the refactor does to the code's contract, and so what its tests may do.
//   keep   (default) same contract: no test file changes (edits_tests: false)
//   move   same contract at a new path: tests may move and change their require/import paths
//          (edits_tests: paths, test-paths.js)
//   change the contract changes: the test writer migrates the callers' tests after the developer
// Read from the run's input `contract`, else from a run issue labelled `refactor:move` / `refactor:change`
// (issues given as objects; a bare number or URL has no labels), else keep. Same shape as breakingRun
// (conventional-commits.js, #288). Also a step's `edits_tests` template, rendered (editsTestsOf).

const { labelName } = require('@craftorio/shared/issue-types');
const { render } = require('./run/templates');

const CONTRACT_KINDS = ['keep', 'move', 'change'];
const LABEL_PREFIX = 'refactor:';

// the kind an issue's labels name, or null
const issueKind = (/** @type {any} */ issue) => {
  if (!issue || typeof issue !== 'object') return null;
  const names = (issue.labels || []).map((/** @type {any} */ l) => labelName(l).toLowerCase());
  return ['move', 'change'].find((k) => names.includes(`${LABEL_PREFIX}${k}`)) || null;
};

/**
 * @param {{ inputs?: Record<string, any>|null, issues?: any[]|null }} [input]
 * @returns {'keep'|'move'|'change'}
 */
function refactorContract({ inputs, issues } = {}) {
  const asked = String(inputs?.contract ?? '').trim().toLowerCase();
  if (asked === 'move' || asked === 'change') return asked;
  const labelled = (issues || []).map(issueKind).find(Boolean);
  return /** @type {'move'|'change'|undefined} */ (labelled) || 'keep';
}

// a run's kind: only a workflow with a `contract` input has one (the others stay keep)
/** @param {any} wf @param {Record<string, any>|null|undefined} inputs @param {any[]|null|undefined} issues */
const runContract = (wf, inputs, issues) => (wf?.inputs?.contract ? refactorContract({ inputs, issues }) : 'keep');

// what the run screens and summary.json record: undefined for keep (nothing to show)
/** @param {string|undefined} contract */
const shownContract = (contract) => (contract && contract !== 'keep' ? contract : undefined);

// a step's edits_tests with its template rendered ("{{ 'paths' if contract == 'move' else 'false' }}"):
// true, false, 'paths' or undefined (the agent's)
/** @param {any} v @param {Record<string, any>} scope */
function editsTestsOf(v, scope) {
  if (typeof v !== 'string') return v;
  const word = render(v, scope).trim().toLowerCase();
  return word === 'true' ? true : word === 'false' ? false : word === 'paths' ? 'paths' : undefined;
}

module.exports = {
  CONTRACT_KINDS,
  editsTestsOf,
  refactorContract,
  runContract,
  shownContract,
};
