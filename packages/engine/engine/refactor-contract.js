// #495: the Refactor workflow's contract kind (workflows/refactor.yaml, input `contract`), the template
// context's `contract`: what the refactor does to the code's contract, and so what its tests may do.
//   keep   (default) same contract: no test file changes (edits_tests: false)
//   move   same contract at a new path: tests may move and change their require/import paths
//          (edits_tests: paths, test-paths.js)
//   change the contract changes: the test writer migrates the callers' tests after the developer
// Read from the run's input `contract`, else from a run issue labelled `refactor:move` / `refactor:change`
// (issues given as objects; a bare number or URL has no labels), else keep. Same shape as breakingRun
// (conventional-commits.js, #288).

const { labelName } = require('@craftorio/shared/issue-types');

const CONTRACT_KINDS = ['keep', 'move', 'change'];
const LABEL_PREFIX = 'refactor:';

// the kind an issue's labels name, or null
const issueKind = (issue) => {
  if (!issue || typeof issue !== 'object') return null;
  const names = (issue.labels || []).map((l) => labelName(l).toLowerCase());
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

module.exports = {
  CONTRACT_KINDS,
  refactorContract,
};
