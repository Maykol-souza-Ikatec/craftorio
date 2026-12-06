// @ts-check
// The arithmetic of `type: measure` (#281, the Perf workflow's baseline and after measures), with no I/O:
// parseMeasure reads the numbers one run of the measure command printed (the last line that is a JSON object,
// numeric fields only), summarize gives the median and spread of N runs, compareMeasures gates the after
// measure on the issue's target (lower is better for every measure; without a target any gain beyond the
// noise passes; a tracked measure worse beyond its noise is a regression) and measureTable renders the
// before/after Markdown table the run, the gate and the review show. The step itself: run/measure-step.js.

'use strict';

const { median } = require('@craftorio/shared/architecture-model');

/** @typedef {{ n: number, median: number, min: number, max: number, spread: number }} Summary */

// The numbers of the last JSON-object line of `text`; {} when there is none
function parseMeasure(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{') && l.endsWith('}'));
  for (let i = lines.length - 1; i >= 0; i--) {
    let value;
    try { value = JSON.parse(lines[i]); } catch { continue; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    /** @type {Record<string, number>} */
    const out = {};
    for (const [key, v] of Object.entries(value)) if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    return out;
  }
  return {};
}

/** @param {number[]} samples @returns {Summary} */
function summarize(samples) {
  const sorted = samples.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { n: 0, median: 0, min: 0, max: 0, spread: 0 };
  return { n, median: median(sorted), min: sorted[0], max: sorted[n - 1], spread: sorted[n - 1] - sorted[0] };
}

// percent lower than before (positive = better); 0 when before is 0
const gainOf = (before, after) => (before ? ((before - after) / before) * 100 : 0);

// The issue's target in percent ("20", "20%", 20): { value } (null when empty) or { error } when it is not a
// number ≥ 0
function parseTarget(target) {
  if (target === '' || target == null) return { value: null };
  const value = Number(String(target).replace('%', '').trim());
  if (!Number.isFinite(value) || value < 0) return { error: `the target "${target}" is not a gain in percent (a number ≥ 0)` };
  return { value };
}

/**
 * @param {Record<string, Summary>} before
 * @param {Record<string, Summary>} after
 * @param {{ metric?: string, target_pct?: number | string | null }} [opts]
 */
function compareMeasures(before, after, opts = {}) {
  const names = Object.keys(before || {}).filter((name) => after?.[name]);
  const metric = opts.metric && names.includes(opts.metric) ? opts.metric : names[0];
  const target = parseTarget(opts.target_pct).value ?? null;
  const rows = names.map((name) => {
    const b = before[name];
    const a = after[name];
    const noise = Math.max(b.spread || 0, a.spread || 0);
    return { metric: name, before: b.median, after: a.median, change_pct: -gainOf(b.median, a.median), noise, regressed: a.median - b.median > noise };
  });
  const main = rows.find((r) => r.metric === metric);
  const gain_pct = main ? -main.change_pct : 0;
  const regressions = rows.filter((r) => r.metric !== metric && r.regressed).map((r) => r.metric);
  const met = !main ? false
    : target != null ? gain_pct >= target
      : main.before - main.after > main.noise;
  return { status: met && !regressions.length ? 'pass' : 'fail', metric: metric || '', target_pct: target, gain_pct, regressions, rows };
}

const num = (v) => (Number.isInteger(v) ? String(v) : Number(v).toFixed(2).replace(/\.?0+$/, ''));
const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} %`;

// A Markdown before/after table, one row per measure
function measureTable(comparison) {
  const rows = comparison?.rows || [];
  const lines = ['| metric | before (median) | after (median) | change |', '| --- | ---: | ---: | ---: |'];
  for (const r of rows) {
    const mark = r.metric === comparison.metric ? ' (target)' : r.regressed ? ' (regression)' : '';
    lines.push(`| ${r.metric}${mark} | ${num(r.before)} | ${num(r.after)} | ${pct(r.change_pct)} |`);
  }
  return lines.join('\n');
}

module.exports = {
  compareMeasures,
  measureTable,
  parseMeasure,
  parseTarget,
  summarize,
};
