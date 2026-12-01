// @ts-check
// A Product Owner group's size (product-owner.js normalizeAnswer, packGroups, testBatchStages): the sum of its
// issues' complexity, the estimate from past runs and the size warnings, in the interface language.
// #162: an issue without a `complexity:n` label counts as the Product Owner's own estimate from its content
// (the answer's `complexity_estimates`), DEFAULT_COMPLEXITY only when there is none; the group lists the
// estimated issues (`estimated`, written as labels on the owner's Apply: service/channels/roadmap.js) and
// `guessed` says some issue fell back to DEFAULT_COMPLEXITY. The context warning follows the group's workflow
// `max_total_context` (CALIBRATED_AT tokens when it has none): a group of complexity 7 hit 40M (30 Sep 2026),
// so the threshold scales with the limit (7 at 40M, 11 at 60M). A warning never blocks the group.

const I18n = require('@craftorio/shared/i18n');
const { parseTokens } = require('../../engine/run/field-rules');
const {
  issueKey,
  issueKeyOf,
  keyRef,
} = require('@craftorio/shared/roadmap-model');

// Past evidence (30 Sep 2026): a group of complexity 7 hit the context limit of 40M, grouped runs hit the test time budget.
const CONTEXT_WARN_AT = 7;
const CONTEXT_WARN_LIMIT = 40e6;
const DEFAULT_CONTEXT = '60M';
const TEST_TIME_WARN_AT = 5;
const DEFAULT_COMPLEXITY = 3;

/** The complexity of an issue from its `complexity:n` label (null when it has none). */
function complexityOf(issue) {
  for (const l of issue?.labels || []) {
    const m = String(l?.name ?? l).match(/^complexity\s*[:=/-]?\s*(\d+)/i);
    if (m) return Number(m[1]);
  }
  return null;
}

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

/** The workflow's `max_total_context` (the workflows list's, service/areas/workflows.js), DEFAULT_CONTEXT when unknown. */
function contextLimitOf(workflows, file) {
  return (workflows || []).find((w) => w.file === file)?.max_total_context || DEFAULT_CONTEXT;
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
 * @param {{ estimates?: any, contextLimit?: string | number | null }} [opts]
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
  if (complexity >= contextWarnAt(contextLimit)) warnings.push(I18n.t('po.group_context_warning', { complexity, limit: String(contextLimit) }));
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
