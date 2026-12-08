// @ts-check
// A Product Owner group's size (product-owner.js normalizeAnswer, packGroups, testBatchStages): the sum of its
// issues' complexity, the estimate from past runs and the size warnings, in the interface language.
// #162: an issue without a `complexity:n` label counts as the Product Owner's own estimate from its content
// (the answer's `complexity_estimates`), DEFAULT_COMPLEXITY only when there is none; the group lists the
// estimated issues (`estimated`, written as labels on the owner's Apply: service/channels/roadmap.js) and
// `guessed` says some issue fell back to DEFAULT_COMPLEXITY. The context warning follows the group's workflow
// `max_total_context` (#309: the 200M context guard rail when it has none): a group of complexity 7 hit 40M (30 Sep 2026),
// so the threshold scales with the limit (7 at 40M, 11 at 60M). #147: a workflow with a scaled allowance
// (`context_per_point`, floor, ceiling) is read at the group's complexity. A warning never blocks the group.

const I18n = require('@craftorio/shared/i18n');
// #147: an issue's complexity follows the one shared rule (the roadmap's estimates, the run's context allowance)
const {
  complexityOf,
  DEFAULT_COMPLEXITY,
} = require('@craftorio/shared/issue-complexity');
const { parseTokens } = require('../../engine/run/field-rules');
const {
  allowanceFor,
  contextLimits,
  DEFAULT_GUARD_RAIL,
  guardRailOf,
} = require('../../engine/run/context-allowance');
const {
  issueKey,
  issueKeyOf,
  keyRef,
} = require('@craftorio/shared/roadmap-model');

// Past evidence (30 Sep 2026): a group of complexity 7 hit the context limit of 40M, grouped runs hit the test time budget.
const CONTEXT_WARN_AT = 7;
const CONTEXT_WARN_LIMIT = 40e6;
// #309: a workflow without a context limit (every bundled one) is read at the run's context guard rail
const DEFAULT_CONTEXT = `${DEFAULT_GUARD_RAIL / 1e6}M`;
const TEST_TIME_WARN_AT = 5;

/**
 * Time and cost of a group of `complexity`, from past runs of a similar size (±2), else from every
 * past run with a known complexity; null when there are none. Always an estimate.
 */
function estimate(complexity, history) {
  const sized = (history || []).filter((h) => h.complexity && h.status === 'success');
  const near = sized.filter((h) => Math.abs(h.complexity - complexity) <= 2);
  const base = near.length ? near : sized;
  if (!base.length) return null;
  const perPoint = (k) => base.reduce((a, h) => a + h[k] / h.complexity, 0) / base.length;
  return {
    minutes: Math.round(perPoint('agentMinutes') * complexity),
    costUsd: Math.round(perPoint('costUsd') * complexity * 100) / 100,
    basis: `${base.length} past run${base.length > 1 ? 's' : ''}${near.length ? ` of complexity ${complexity - 2} to ${complexity + 2}` : ' of any size'}`,
  };
}

/** The complexity from which a group warns about the context limit, for a workflow's `max_total_context`. */
function contextWarnAt(limit) {
  const tokens = parseTokens(limit) || parseTokens(DEFAULT_CONTEXT) || CONTEXT_WARN_LIMIT;
  return Math.ceil((CONTEXT_WARN_AT * tokens) / CONTEXT_WARN_LIMIT);
}

/**
 * The workflow's context limit (the workflows list's, service/areas/workflows.js): its fixed `max_total_context`;
 * #147: else its scaled allowance `{ context_per_point, context_floor, context_ceiling }` (sizeGroup reads it at the
 * group's complexity); #309: else the context guard rail, `guardRail` (Settings › Execution's contextGuardRail,
 * tokens) as the runs get it (guardRailOf: 200M when unset or invalid).
 */
function contextLimitOf(workflows, file, guardRail = null) {
  const w = (workflows || []).find((x) => x.file === file);
  if (w?.max_total_context) return w.max_total_context;
  if (w?.context_per_point) return { context_per_point: w.context_per_point, context_floor: w.context_floor ?? null, context_ceiling: w.context_ceiling ?? null };
  return `${+(guardRailOf(guardRail) / 1e6).toFixed(1)}M`;
}

/** #147: the limit a group of `complexity` gets ('88M' from a scaled allowance; a fixed one as it is). */
function contextLimitAt(limit, complexity) {
  if (!limit || typeof limit !== 'object') return limit;
  const tokens = allowanceFor(contextLimits(limit), complexity);
  return tokens ? `${+(tokens / 1e6).toFixed(1)}M` : DEFAULT_CONTEXT;
}

/**
 * The answer's `complexity_estimates` as a Map issue → complexity (positive whole numbers only). #207: by issue
 * key ("L-<n>" a local issue; a bare number the platform's, else the local one of `issues`, issueKeyOf).
 */
function estimatesOf(list, issues = []) {
  const out = new Map();
  for (const e of Array.isArray(list) ? list : []) {
    const key = issueKeyOf(e?.issue ?? '', { issues });
    const c = Number(e?.complexity);
    const n = keyRef(key).number;
    if (Number.isInteger(n) && n > 0 && Number.isInteger(c) && c > 0) out.set(key, c);
  }
  return out;
}

/**
 * Size of a group: complexity sum, estimate and the size warnings. `estimates`: issue → the PO's estimate
 * (a Map, or the answer's list); `contextLimit`: the workflow's `max_total_context`.
 * #207: `numbers` are issue keys (the platform's number, "L-<n>" a local issue).
 * @param {Array<number|string>} numbers
 * @param {any[]} issues
 * @param {any} history
 * @param {{ estimates?: any, contextLimit?: string | number | Record<string, any> | null }} [opts]
 */
function sizeGroup(numbers, issues, history, { estimates = null, contextLimit = DEFAULT_CONTEXT } = {}) {
  const byNumber = new Map((issues || []).map((i) => [issueKey(i), i]));
  const own = estimates instanceof Map ? estimates : estimatesOf(estimates, issues);
  const estimated = [];
  let guessed = false;
  let complexity = 0;
  for (const n of numbers) {
    const label = complexityOf(byNumber.get(n));
    if (label != null) complexity += label;
    else if (own.has(n)) { estimated.push({ issue: n, complexity: own.get(n) }); complexity += own.get(n); }
    else { guessed = true; complexity += DEFAULT_COMPLEXITY; }
  }
  const warnings = [];
  const limit = contextLimitAt(contextLimit, complexity);
  if (complexity >= contextWarnAt(limit)) warnings.push(I18n.t('po.group_context_warning', { complexity, limit: String(limit) }));
  else if (numbers.length > 1 && complexity >= TEST_TIME_WARN_AT) warnings.push(I18n.t('po.group_test_time_warning', { complexity }));
  return { complexity, guessed, estimated, estimate: estimate(complexity, history), warnings };
}

// A simulated estimate from the content (mockAnswer): an issue with a title only is small (1), else DEFAULT_COMPLEXITY.
const mockEstimate = (issue) => (String(issue?.body || '').trim() ? DEFAULT_COMPLEXITY : 1);

module.exports = {
  complexityOf,
  contextLimitOf,
  contextWarnAt,
  DEFAULT_COMPLEXITY,
  estimate,
  estimatesOf,
  mockEstimate,
  sizeGroup,
};
