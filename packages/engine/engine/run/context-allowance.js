// @ts-check
// A workflow's context allowance (#147), one rule for the run (costs.js contextAllowanceOf), the Product
// Owner's size warning (domains/po/po-size.js sizeGroup) and the Night watch's day reference
// (domains/night/night-limits.js dayReference). `contextLimits(lim, value)` reads the context keys of
// `orchestrator.limits` as tokens (`value` renders a template first; null when unset);
// `allowanceFor(limits, complexity)`: a fixed `max_total_context` wins, else `context_per_point` ×
// the complexity, never below `context_floor` nor above `context_ceiling` (null when neither is set);
// `largestAllowance(limits)`: the most a run of that workflow can get (the fixed one, else the ceiling,
// else the allowance at the default complexity). Pure.

'use strict';

const { DEFAULT_COMPLEXITY } = require('@craftorio/shared/issue-complexity');
const { parseTokens } = require('./field-rules');

/**
 * @typedef {{ fixed: number | null, perPoint: number | null, floor: number | null, ceiling: number | null }} ContextLimits
 */

/**
 * @param {any} lim the workflow's orchestrator.limits
 * @param {(raw: any) => string} [value] renders a raw value (templates) before it is parsed
 * @returns {ContextLimits}
 */
function contextLimits(lim, value = (raw) => String(raw)) {
  /** @param {any} raw */
  const tokens = (raw) => (raw == null || raw === '' ? null : parseTokens(String(value(raw)).trim()) || null);
  return {
    fixed: tokens(lim?.max_total_context),
    perPoint: tokens(lim?.context_per_point),
    floor: tokens(lim?.context_floor),
    ceiling: tokens(lim?.context_ceiling),
  };
}

/** @param {ContextLimits} limits @param {number} complexity @returns {number | null} */
function allowanceFor(limits, complexity) {
  if (limits.fixed) return limits.fixed;
  if (!limits.perPoint) return null;
  return Math.min(limits.ceiling || Infinity, Math.max(limits.floor || 0, limits.perPoint * complexity));
}

/** @param {ContextLimits} limits @returns {number | null} */
function largestAllowance(limits) {
  if (limits.fixed) return limits.fixed;
  if (!limits.perPoint) return null;
  return limits.ceiling || allowanceFor(limits, DEFAULT_COMPLEXITY);
}

module.exports = {
  allowanceFor,
  contextLimits,
  largestAllowance,
};
