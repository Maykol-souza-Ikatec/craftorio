// The numbers of the front's modules (#248, step 10 of phase 2 of #172), measured the same way before and
// after each step, as scripts/module-metrics.js does for the engine. It reads files only (no model call).
//
//   node scripts/front-module-metrics.js [--root <dir>] [--json]
//       the module graph of fronts/modules.json: modules (the screen ones: those with E2E suites, one per
//       screen suite, #248), uses between modules (requires + page globals, one per pair of files), uses
//       against the layers (the ones the layers rule refuses: a module using one of a higher layer, or
//       another of its own layer but 0) and the cycles between modules. #558: the page globals come from
//       the layers rule's scanner (scripts/source-scan.js globalReads, through scripts/front-modules.js
//       globalEdges, as scripts/dep-map.js globalUseEdges): a call, a member read or a `typeof` guard of a
//       global another module defines; a parameter, a declared or destructured name, a property, an
//       object key, a string or a comment is no use
//   node scripts/front-module-metrics.js --runs <dir> [--since <date>] [--until <date>] [--json]
//       per UI round (a `suite` step whose selection's changed files include a front file) of the runs under
//       <dir> (the workspace, holding runs/<id>/events.jsonl, or the runs folder itself): the test files
//       selected and the suite time, with their medians, and the share of the rounds by the changed file's area
//
// Definitions, so a later measure repeats this one: a UI round is one finished `suite` step whose
// `output.selection.changed` holds a file under fronts/, packages/ui-kit/, packages/shared/,
// packages/contract/ or apps/<app>/renderer/; test files selected = `selection.files` (a round that selected
// the whole suite, mode `all`, lists none: it counts in `wholeSuite` and is out of the file median); suite time
// = the step's `duration_ms`; a run is counted by its rounds, every round of every run (no success filter, a
// round that failed is a round the suite ran); the area of a changed file: engine (packages/engine/, src/),
// shared (packages/shared/ but its i18n catalogs), catalogs (packages/shared/i18n/), screens (fronts/), kit
// (packages/ui-kit/), page (apps/ renderer, index.html) and other. The share of an area is the share of the
// selected test files each changed file pulled in (`selection.reasons`, "imports <file>"), a test counted
// once, under its first reason.
//
//   graphMetrics(root)                         { modules, screens, uses, against, total, cycles }
//   roundMetrics(runsDir, { since, until })    { runs, rounds: [{ run, ts, files, whole, ms }], medians, byArea }
//   uiRound(changed)                           whether a round's changed files touch the UI
//   areaOf(file)                               the area a changed file belongs to

'use strict';

const fs = require('fs');
const path = require('path');
const { analyse, frontAllowed } = require('./front-modules');
const { readEvents } = require('./module-metrics');
const { cycles } = require('./require-graph');
const { frontModules } = require('./source-tree');

const ROOT = path.join(__dirname, '..');
const UI = [/^fronts\//, /^packages\/ui-kit\//, /^packages\/shared\//, /^packages\/contract\//, /^apps\/[^/]+\/renderer\//];

const AREAS = [
  ['catalogs', /^packages\/shared\/i18n\//],
  ['engine', /^(packages\/engine\/|src\/)/],
  ['shared', /^packages\/shared\//],
  ['kit', /^packages\/ui-kit\//],
  ['screens', /^fronts\//],
  ['page', /^apps\/|(^|\/)index\.html$/],
];

const slash = (f) => String(f).replace(/\\/g, '/');
const areaOf = (file) => (AREAS.find(([, re]) => re.test(slash(file))) || ['other'])[0];
const uiRound = (changed = []) => changed.some((f) => UI.some((re) => re.test(slash(f))));

// Linear-interpolated median; null without numbers.
function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) / 2;
  return v[Math.floor(pos)] + (v[Math.ceil(pos)] - v[Math.floor(pos)]) * (pos - Math.floor(pos));
}

// ---- the graph ----

function graphMetrics(root = ROOT) {
  const map = frontModules(root);
  if (!map) return null;
  const facts = analyse(root, map);
  const layer = (m) => map.modules[m].layer;
  const count = (u) => u.requires + u.globals;
  const against = facts.uses.filter((u) => !frontAllowed(layer(u.from), layer(u.to)));
  const found = cycles(facts.uses.map((u) => ({ from: u.from, to: u.to })));
  return {
    modules: Object.keys(map.modules).length,
    screens: Object.values(map.modules).filter((m) => m.layer >= map.screen_layer && (m.suites || []).length).length,
    files: facts.files.length,
    pairs: facts.uses.length,
    uses: facts.uses.reduce((n, u) => n + count(u), 0),
    against: against.reduce((n, u) => n + count(u), 0),
    cycles: found.map((c) => [...c]),
  };
}

// ---- the rounds ----

// the UI rounds of one run's events: [{ ts, files, whole, ms, areas: { area: tests } }]
function roundsOf(events) {
  const types = new Map();
  const out = [];
  for (const e of events) {
    if (e.type === 'step.started') types.set(`${e.step_id}#${e.visit}`, e.step_type);
    if (e.type !== 'step.finished' || types.get(`${e.step_id}#${e.visit}`) !== 'suite') continue;
    const sel = e.output && typeof e.output === 'object' ? e.output.selection : null;
    if (!sel || !uiRound(sel.changed || [])) continue;
    const files = Array.isArray(sel.files) ? sel.files : [];
    const areas = {};
    for (const f of files) {
      const m = /(\S+)$/.exec(String((sel.reasons || {})[f] || ''));
      const a = m ? areaOf(m[1]) : 'other';
      areas[a] = (areas[a] || 0) + 1;
    }
    out.push({ ts: e.ts, files: files.length, whole: sel.mode === 'all', ms: Number(e.duration_ms) || 0, areas });
  }
  return out;
}

// the runs folder of `dir`: <dir>/runs when it exists, else <dir>
function runsFolder(dir) {
  return fs.existsSync(path.join(dir, 'runs')) ? path.join(dir, 'runs') : dir;
}

// { runs (with a UI round), rounds: [{ run, ts, files, whole, ms }], wholeSuite, medians: { files, suiteS },
//   byArea: { area: share % of the selected test files } }, runs started in [since, until] (dates)
function roundMetrics(dir, { since = null, until = null } = {}) {
  const base = runsFolder(dir);
  const from = since ? Date.parse(since) : -Infinity;
  const to = until ? Date.parse(until) + (/^\d{4}-\d{2}-\d{2}$/.test(until) ? 864e5 : 0) : Infinity;
  const rounds = [];
  const runs = new Set();
  const areas = {};
  for (const name of fs.existsSync(base) ? fs.readdirSync(base).sort() : []) {
    const file = path.join(base, name, 'events.jsonl');
    if (!fs.existsSync(file)) continue;
    for (const r of roundsOf(readEvents(file))) {
      const at = Date.parse(r.ts);
      if (at < from || at >= to) continue;
      const { areas: own, ...round } = r;
      rounds.push({ run: name, ...round });
      runs.add(name);
      for (const [a, n] of Object.entries(own)) areas[a] = (areas[a] || 0) + n;
    }
  }
  const selected = rounds.filter((r) => !r.whole);
  const total = Object.values(areas).reduce((a, b) => a + b, 0);
  const share = (n) => Math.round((n / total) * 1000) / 10;
  const sec = median(rounds.map((r) => r.ms));
  return {
    runs: runs.size,
    rounds,
    wholeSuite: rounds.length - selected.length,
    medians: { files: median(selected.map((r) => r.files)), suiteS: sec === null ? null : Math.round(sec / 1000) },
    byArea: Object.fromEntries(Object.entries(areas).sort(([, a], [, b]) => b - a).map(([a, n]) => [a, share(n)])),
  };
}

// ---- output ----

const n = (v) => (v === null || v === undefined ? 'n/a' : Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 10) / 10));

function graphText(g) {
  if (!g) return 'no fronts/modules.json: nothing to measure';
  return [
    '| Measure | Value |',
    '|---|---|',
    `| Modules (screens), front files | ${n(g.modules)} (${n(g.screens)}), ${n(g.files)} |`,
    `| Uses between modules (requires + page globals), pairs | ${n(g.uses)}, ${n(g.pairs)} |`,
    `| Uses against the layers | ${n(g.against)} of ${n(g.uses)} |`,
    `| Cycles between modules | ${g.cycles.length}${g.cycles.map((c) => ` (${c.length} modules: ${c.join(', ')})`).join('')} |`,
  ].join('\n');
}

function roundsText(r) {
  const lines = [
    '| Measure | Value |',
    '|---|---|',
    `| UI rounds, runs | ${n(r.rounds.length)}, ${n(r.runs)} |`,
    `| Test files selected per UI round (median) | ${n(r.medians.files)} (${n(r.wholeSuite)} whole-suite rounds out) |`,
    `| Suite time per UI round (median) | ${n(r.medians.suiteS)} s |`,
  ];
  const areas = Object.entries(r.byArea);
  if (areas.length) lines.push('', 'Selected test files by the changed file that pulled them in:', ...areas.map(([a, p]) => `- ${a}: ${p}%`));
  return lines.join('\n');
}

function parseArgs(argv) {
  const opts = { json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (['--root', '--runs', '--since', '--until'].includes(a)) opts[a.slice(2)] = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.runs) {
    const r = roundMetrics(path.resolve(opts.runs), opts);
    console.log(opts.json ? JSON.stringify(r, null, 2) : roundsText(r));
    return;
  }
  const g = graphMetrics(opts.root ? path.resolve(opts.root) : ROOT);
  console.log(opts.json ? JSON.stringify(g, null, 2) : graphText(g));
}

module.exports = {
  areaOf,
  graphMetrics,
  median,
  roundMetrics,
  roundsOf,
  uiRound,
};

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
