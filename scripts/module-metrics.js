// The numbers of the modular monolith (#180, step 8 of #172), measured the same way before and after
// each step: the require graph of the sources and the runs of a workspace.
//
//   node scripts/module-metrics.js [--root <dir>] [--no-tests] [--json]
//       the graph: modules (scripts/layers.js moduleOf: a domain folder, else its area) and the requires
//       between them, the requires the layers forbid (violations), the cycles between folders, the fast
//       test files reaching an engine source file (median, p75, p90) and the `// @ts-check` files per module
//   node scripts/module-metrics.js --runs <workspace> [--since <date>] [--until <date>] [--project <id>] [--json]
//       the successful runs (events.jsonl): duration and cost, the suite's wall time, executing time and
//       E2E per run, its share of the working time (gate waits excluded), the engine test files selected,
//       the failures classed outside the change, the context tokens per run of the develop, review and
//       warm-up steps, and the failures the base check found per week (backlog/base-health)
//
// Definitions, so a later measure repeats this one: a folder is a file's directory; "fast" is a test file
// that is not slow (affected-tests.js isSlow); a typical engine file is a source under packages/engine
// (or src/); a run's working time is its duration minus its approval waits; the suite wall time is the
// duration of its `suite` steps, "executing" the runner's own `output.duration_ms` (the wall time also
// holds the wait for the machine's suite slot), E2E the `output.e2e_ms` of a suite step plus the steps
// whose type or id is e2e; medians over the runs that have the thing measured (a run without a suite
// is out of the suite's medians); engine test files selected: the union of `output.selection.files`
// of the run's suite rounds under packages/engine/ (runs selecting none are out of that median).
// Context tokens: input + cache_read + cache_write of a step's turns.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ENGINE_PREFIXES = ['packages/engine/', 'src/'];
const AGENT_STEP = /develop|review|warm/i;

// Linear-interpolated quantile (q 0..1) of numbers; null when there are none.
function quantile(values, q) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}
const median = (values) => quantile(values, 0.5);
const sum = (values) => values.reduce((a, b) => a + b, 0);
const posix = (p) => p.split(path.sep).join('/');

// ---- the graph ----

// { modules, linkedPairs, requiresBetween, requires, violations, problems, folders, folderCycles,
//   testsReaching, tsCheck }; tests: false skips the test import graph (the slow part).
function graphMetrics(root = ROOT, { tests = true } = {}) {
  const { checkLayers, moduleOf } = require('./layers');
  const { cycles, requireGraph } = require('./require-graph');
  const { sourceFiles } = require('./source-tree');
  const { findOptedIn } = require('./typecheck');
  const files = sourceFiles(root);
  const edges = requireGraph(root);

  const modules = {};
  for (const f of files) {
    const m = moduleOf(f);
    if (!m) continue;
    modules[m] ||= { files: 0, checked: 0, requiresOut: 0, requiresIn: 0 };
    modules[m].files++;
  }
  const optedIn = new Set(findOptedIn({ root }));
  for (const f of files) if (moduleOf(f) && optedIn.has(f)) modules[moduleOf(f)].checked++;

  const pairs = new Map();
  for (const e of edges) {
    const a = moduleOf(e.from);
    const b = moduleOf(e.to);
    if (!a || !b || a === b) continue;
    const key = `${a} -> ${b}`;
    pairs.set(key, (pairs.get(key) || 0) + 1);
    modules[a].requiresOut++;
    modules[b].requiresIn++;
  }
  const linkedPairs = new Set([...pairs.keys()].map((k) => k.split(' -> ').sort().join(' <> '))).size;

  const problems = checkLayers({ root });
  const byKind = {};
  for (const p of problems) byKind[p.kind] = (byKind[p.kind] || 0) + 1;

  const dir = (f) => posix(path.dirname(f));
  const folderEdges = edges.map((e) => ({ from: dir(e.from), to: dir(e.to) })).filter((e) => e.from !== e.to);
  const folderCycles = cycles(folderEdges);

  const out = {
    modules,
    areas: Object.keys(modules).length,
    linkedPairs,
    requiresBetween: [...pairs.values()].reduce((a, b) => a + b, 0),
    requires: edges.length,
    violations: byKind.forbidden || 0,
    problems: byKind,
    folders: new Set(files.map(dir)).size,
    folderCycles,
    testsReaching: null,
    tsCheck: { checked: files.filter((f) => ENGINE_PREFIXES.some((p) => f.startsWith(p)) && optedIn.has(f)).length, total: files.filter((f) => ENGINE_PREFIXES.some((p) => f.startsWith(p))).length },
  };
  if (tests) out.testsReaching = testsReaching(root);
  return out;
}

// The fast test files reaching each engine source file: { files, tests, median, p75, p90 }.
function testsReaching(root) {
  const { isSlow, isTest, testMap } = require('@craftorio/engine/engine/affected-tests');
  const map = testMap({ root });
  const counts = [];
  const allTests = new Set();
  for (const [file, hit] of Object.entries(map.sources)) {
    const list = [...hit.direct, ...hit.transitive].filter((t) => isTest(t) && !isSlow(t) && ENGINE_PREFIXES.some((p) => t.startsWith(p)));
    list.forEach((t) => allTests.add(t));
    if (ENGINE_PREFIXES.some((p) => file.startsWith(p))) counts.push(list.length);
  }
  return { mode: map.mode, files: counts.length, tests: allTests.size, median: median(counts), p75: quantile(counts, 0.75), p90: quantile(counts, 0.9) };
}

// ---- the runs ----

function readEvents(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a half-written last line */ }
  }
  return out;
}

const time = (ev) => Date.parse(ev.ts);

// The time the run waited at its approval gates, in ms.
function gateWaitMs(events) {
  const requested = new Map();
  let total = 0;
  for (const e of events) {
    if (e.type === 'approval.requested') requested.set(e.approval_id, time(e));
    if (e.type !== 'approval.resolved') continue;
    const since = requested.get(e.approval_id);
    const wait = Number.isFinite(e.wait_ms) ? e.wait_ms : since === undefined ? 0 : time(e) - since;
    total += Math.max(0, wait);
  }
  return total;
}

// What the run's suite steps (and its E2E steps) took and found.
function suiteTotals(events) {
  const stepType = new Map();
  const t = { suites: 0, suiteWallMs: 0, suiteExecMs: 0, e2eMs: 0, inChange: 0, outside: 0, selected: new Set() };
  for (const e of events) {
    if (e.type === 'step.started') stepType.set(`${e.step_id}#${e.visit}`, e.step_type);
    if (e.type !== 'step.finished') continue;
    const type = stepType.get(`${e.step_id}#${e.visit}`);
    const o = e.output && typeof e.output === 'object' ? e.output : {};
    if (type === 'suite') {
      t.suites++;
      t.suiteWallMs += e.duration_ms || 0;
      t.suiteExecMs += o.duration_ms || 0;
      t.e2eMs += o.e2e_ms || 0;
      t.inChange += o.in_change || 0;
      t.outside += o.outside_change || 0;
      for (const f of o.selection?.files || []) if (ENGINE_PREFIXES.some((p) => f.startsWith(p))) t.selected.add(f);
    } else if (type === 'e2e' || /e2e/i.test(e.step_id || '')) {
      t.e2eMs += e.duration_ms || 0;
    }
  }
  return t;
}

// The context tokens (input + cache read + cache write) of the develop, review and warm-up steps' turns.
function contextTokens(events) {
  const tokens = {};
  for (const e of events) {
    if (e.type !== 'session.message_received' || !e.usage || !e.step_id || !AGENT_STEP.test(e.step_id)) continue;
    tokens[e.step_id] = (tokens[e.step_id] || 0) + (e.usage.input || 0) + (e.usage.cache_read || 0) + (e.usage.cache_write || 0);
  }
  return tokens;
}

// One run's numbers from its events; null when it did not finish successfully.
function runFromEvents(events) {
  const started = events.find((e) => e.type === 'workflow.started');
  const finished = [...events].reverse().find((e) => e.type === 'workflow.finished');
  if (!started || !finished || finished.status !== 'success') return null;
  const durationMs = time(finished) - time(started);
  const { selected, ...suite } = suiteTotals(events);
  return {
    startedAt: started.ts,
    projectId: started.project_id || null,
    durationMs,
    workingMs: Math.max(0, durationMs - gateWaitMs(events)),
    costUsd: Number(finished.summary?.cost_usd) || 0,
    ...suite,
    engineFilesSelected: selected.size,
    tokens: contextTokens(events),
  };
}

// { runs, hours, costUsd, medians: {...}, suiteShare, outside, tokens: { <step>: { runs, median } } } of the
// successful runs of <workspace>/runs started in [since, until] (dates), of one project when given.
function runMetrics(workspace, { since = null, until = null, project = null } = {}) {
  const dir = path.join(workspace, 'runs');
  const from = since ? Date.parse(since) : -Infinity;
  const to = until ? Date.parse(until) + (/^\d{4}-\d{2}-\d{2}$/.test(until) ? 864e5 : 0) : Infinity;
  const runs = [];
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    const file = path.join(dir, name, 'events.jsonl');
    if (!fs.existsSync(file)) continue;
    const run = runFromEvents(readEvents(file));
    if (!run) continue;
    const at = Date.parse(run.startedAt);
    if (at < from || at >= to) continue;
    if (project && run.projectId !== project) continue;
    runs.push({ id: name, ...run });
  }
  const withSuite = runs.filter((r) => r.suites > 0);
  const sec = (ms) => (ms === null ? null : Math.round(ms / 1000));
  const workingTotal = sum(runs.map((r) => r.workingMs));
  const tokens = {};
  for (const step of new Set(runs.flatMap((r) => Object.keys(r.tokens)))) {
    const v = runs.filter((r) => step in r.tokens).map((r) => r.tokens[step]);
    tokens[step] = { runs: v.length, median: Math.round(median(v)) };
  }
  const classed = sum(runs.map((r) => r.inChange + r.outside));
  return {
    runs: runs.length,
    hours: runs.length ? Math.round(sum(runs.map((r) => r.durationMs)) / 36e5) : 0,
    costUsd: Math.round(sum(runs.map((r) => r.costUsd))),
    medians: {
      durationMin: runs.length ? Math.round(median(runs.map((r) => r.durationMs)) / 6e4) : null,
      costUsd: runs.length ? Math.round(median(runs.map((r) => r.costUsd)) * 100) / 100 : null,
      suiteWallS: sec(median(withSuite.map((r) => r.suiteWallMs))),
      suiteExecS: sec(median(withSuite.map((r) => r.suiteExecMs))),
      e2eS: sec(median(withSuite.map((r) => r.e2eMs))),
      engineFilesSelected: median(runs.filter((r) => r.engineFilesSelected > 0).map((r) => r.engineFilesSelected)),
    },
    runsWithSuite: withSuite.length,
    suiteShare: workingTotal ? Math.round((sum(runs.map((r) => r.suiteWallMs)) / workingTotal) * 1000) / 10 : null,
    outside: { outside: sum(runs.map((r) => r.outside)), classed },
    tokens,
  };
}

// ---- what escaped ----

// ISO week of a date: 'YYYY-Www'.
function isoWeek(ms) {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const week = Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

// The failures the base check (the whole suite, at night or at a release) found that runs had merged
// green: the stores of <workspace>/backlog/base-health/*.json, the entries first seen since `since`
// (those a run had recorded, `runs`, or that name the commit they went red at), counted per ISO week.
function escapedFailures(workspace, { since = null, project = null } = {}) {
  const dir = path.join(workspace, 'backlog', 'base-health');
  const from = since ? Date.parse(since) : -Infinity;
  const weeks = {};
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    if (!name.endsWith('.json') || (project && name !== `${project}.json`)) continue;
    let store;
    try { store = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { continue; }
    for (const f of store.failures || []) {
      const at = Date.parse(f.first_seen);
      if (!Number.isFinite(at) || at < from) continue;
      const w = isoWeek(at);
      weeks[w] = (weeks[w] || 0) + 1;
    }
  }
  return Object.fromEntries(Object.entries(weeks).sort());
}

// ---- output ----

const n = (v) => (v === null || v === undefined ? 'n/a' : Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 10) / 10));

function graphText(g) {
  const lines = [
    '| Measure | Value |',
    '|---|---|',
    `| Areas, linked pairs, requires between areas | ${n(g.areas)}, ${n(g.linkedPairs)}, ${n(g.requiresBetween)} |`,
    `| Cycles between folders | ${g.folderCycles.length}, of ${n(g.folders)} folders |`,
    `| Requires against the layers | ${n(g.violations)} of ${n(g.requires)} |`,
    `| Engine files with \`// @ts-check\` | ${n(g.tsCheck.checked)} of ${n(g.tsCheck.total)} |`,
  ];
  if (g.testsReaching) {
    const t = g.testsReaching;
    lines.push(`| Tests reaching a typical engine file (median of ${n(t.tests)} fast test files) | ${n(t.median)} (p75 ${n(t.p75)}, p90 ${n(t.p90)}) |`);
  }
  lines.push('', 'Per module: files, `// @ts-check` files, requires out, requires in', '');
  for (const [name, m] of Object.entries(g.modules).sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`- ${name}: ${m.files}, ${m.checked}, ${m.requiresOut}, ${m.requiresIn}`);
  }
  if (g.folderCycles.length) lines.push('', 'Folder cycles:', ...g.folderCycles.map((c) => `- ${c.join(', ')}`));
  return lines.join('\n');
}

function runsText(r, escaped) {
  const m = r.medians;
  const lines = [
    '| Measure | Value |',
    '|---|---|',
    `| Runs measured (successful) | ${n(r.runs)}: ${n(r.hours)} h of work, US$ ${n(r.costUsd)} |`,
    `| Per run (median): duration, cost | ${n(m.durationMin)} min, US$ ${n(m.costUsd)} |`,
    `| Per run (median): suite wall time, suite executing, E2E | ${n(m.suiteWallS)} s, ${n(m.suiteExecS)} s, ${n(m.e2eS)} s (${n(r.runsWithSuite)} runs with a suite) |`,
    `| Suite's share of the runs' working time | ${n(r.suiteShare)}% |`,
    `| Engine test files selected per run (median) | ${n(m.engineFilesSelected)} |`,
    `| Suite failures classed outside the change | ${n(r.outside.outside)} of ${n(r.outside.classed)} |`,
  ];
  const steps = Object.entries(r.tokens).sort(([a], [b]) => a.localeCompare(b));
  if (steps.length) lines.push('', 'Context tokens per run (median), by step:', ...steps.map(([s, t]) => `- ${s}: ${n(t.median)} (${t.runs} runs)`));
  if (escaped) lines.push('', 'Failures the base check found, per week:', ...(Object.keys(escaped).length ? Object.entries(escaped).map(([w, c]) => `- ${w}: ${c}`) : ['- none']));
  return lines.join('\n');
}

function parseArgs(argv) {
  const opts = { tests: true, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-tests') opts.tests = false;
    else if (a === '--json') opts.json = true;
    else if (['--root', '--runs', '--since', '--until', '--project'].includes(a)) opts[a.slice(2)] = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.runs) {
    const r = runMetrics(opts.runs, opts);
    const escaped = escapedFailures(opts.runs, opts);
    console.log(opts.json ? JSON.stringify({ ...r, escaped }, null, 2) : runsText(r, escaped));
    return;
  }
  const g = graphMetrics(opts.root ? path.resolve(opts.root) : ROOT, opts);
  console.log(opts.json ? JSON.stringify(g, null, 2) : graphText(g));
}

module.exports = {
  escapedFailures,
  graphMetrics,
  isoWeek,
  quantile,
  readEvents,
  runFromEvents,
  runMetrics,
  testsReaching,
};

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
