// @ts-check
// #381 A deterministic schedule from the issues' dependency links (packages/shared/issue-links.js: the `links` the
// backlog sync reads, else the body's `## Depends on` / `## Blocks`) and their predicted files (`## Expected files`,
// packages/engine/engine/expected-files.js), with no model call:
// - scheduleOrder(issues): topological waves (ties in input order); two issues of one wave that share an expected
//   file are never side by side (the later one moves to a next wave, the pair is a `conflict`); a cycle is reported
//   (`cycles`) and neither it nor what depends on it is scheduled; a dependency outside the input is `missing`;
// - filesWait(issue, running): the running issue it shares an expected file with, and the reason the item shows;
// - dependencyMap(issues): the short text agents get instead of re-deducing the order (the Product Owner's report,
//   a group run's task): '#362 after #328; #363, #364 independent; cycle #1, #2'; dependencyNote: the same, '' without links;
// - startable(roadmap, stage, { canStart, closed }): roadmap.js stageStep's items to start: a planned item waits for its
//   parent (#738 parentWaits), never starts in a cycle ('cycle #1, #2'), waits for an unfinished item (planned, running,
//   waiting for its merge, any stage) holding an issue it depends on ('waits for #413'), for an open issue it depends
//   on outside the roadmap ('depends on #99, not in the roadmap'), for a running item it shares a file with
//   ('waits for #413: same file settings.js') unless the owner allowed it (`allowSharedFiles`, the card's "Run
//   anyway"); the reason goes to the item's `waitReason` (the screen's, never stored: roadmap.js persisted);
// - markWaits(roadmap, { closed, open }): the same reasons on the screen's copy (service roadmapView); `open(key)`
//   (the backlog knows the issue open) makes an outside issue the backlog never read hold nothing;
// - stuckWaits(roadmap, at): when a stage's waits never end by itself (every planned item waits, nothing of the roadmap
//   at work), the text naming them ('#415 waits for #413, planned in a later stage'); stageStart(roadmap, at, ...):
//   roadmap.js stageStep's items to start, or the roadmap paused with that text.

'use strict';

const path = require('path');
const { parseIssueLinks } = require('@craftorio/shared/issue-links');
const {
  isFinished,
  isLocalRef,
  issueKey,
  issueLabel,
} = require('@craftorio/shared/roadmap-model');
const { parseExpectedFiles } = require('../../engine/expected-files');
const { itemIssues } = require('../backlog/issues');
const { parentWaits } = require('./roadmap-dependency');

/** @typedef {{ number: number, body?: string, links?: { dependsOn?: number[], blocks?: number[] } }} LinkedIssue */

const linksOf = (/** @type {LinkedIssue} */ i) => i.links || parseIssueLinks(i.body);

/**
 * Each issue's dependencies (its `dependsOn`, and the issues whose `blocks` name it), in order, each once.
 * @param {LinkedIssue[]} issues
 * @returns {Map<number, number[]>}
 */
function dependencies(issues) {
  const deps = new Map(issues.map((i) => [i.number, [...(linksOf(i).dependsOn || [])]]));
  for (const i of issues) {
    for (const b of linksOf(i).blocks || []) {
      const list = deps.get(b);
      if (list && !list.includes(i.number)) list.push(i.number);
    }
  }
  for (const [n, list] of deps) deps.set(n, [...new Set(list)].filter((d) => d !== n));
  return deps;
}

// the cycles among the known issues (Tarjan's strongly connected components of more than one issue), each sorted
function findCycles(numbers, deps) {
  let index = 0;
  const idx = new Map();
  const low = new Map();
  const stack = [];
  const on = new Set();
  const out = [];
  const visit = (n) => {
    idx.set(n, index); low.set(n, index); index += 1;
    stack.push(n); on.add(n);
    for (const d of deps.get(n) || []) {
      if (!deps.has(d)) continue;
      if (!idx.has(d)) { visit(d); low.set(n, Math.min(low.get(n), low.get(d))); } else if (on.has(d)) low.set(n, Math.min(low.get(n), idx.get(d)));
    }
    if (low.get(n) !== idx.get(n)) return;
    const comp = [];
    let m;
    do { m = stack.pop(); on.delete(m); comp.push(m); } while (m !== n);
    if (comp.length > 1) out.push(comp.sort((a, b) => a - b));
  };
  for (const n of numbers) if (!idx.has(n)) visit(n);
  return out.sort((a, b) => a[0] - b[0]);
}

/** @param {Map<number, number[]>} deps @param {number} n @returns {number[]} */
const depsOf = (deps, n) => deps.get(n) || [];

// the expected files two issues share, in the first one's order
const sharedFiles = (a, b) => {
  const theirs = new Set(parseExpectedFiles(b.body));
  return parseExpectedFiles(a.body).filter((f) => theirs.has(f));
};

/**
 * The issues in waves: each after everything it depends on, never beside an issue that shares an expected file.
 * @param {LinkedIssue[]} issues
 * @returns {{ waves: number[][], order: number[], cycles: number[][], missing: Array<{ number: number, dependsOn: number }>,
 *   conflicts: Array<{ issues: [number, number], files: string[] }> }}
 */
function scheduleOrder(issues) {
  const list = (Array.isArray(issues) ? issues : []).filter((i) => i && Number.isInteger(i.number));
  const deps = dependencies(list);
  const missing = list.flatMap((i) => depsOf(deps, i.number).filter((d) => !deps.has(d)).map((d) => ({ number: i.number, dependsOn: d })));
  const cycles = findCycles(list.map((i) => i.number), deps);
  const placed = new Set();
  const blocked = new Set(cycles.flat());
  const waves = [];
  /** @type {Array<{ issues: [number, number], files: string[] }>} */
  const conflicts = [];
  const seen = new Set();
  let left = list.filter((i) => !blocked.has(i.number));
  for (;;) {
    const ready = left.filter((i) => depsOf(deps, i.number).every((d) => placed.has(d) || !deps.has(d)));
    if (!ready.length) break;
    const wave = [];
    for (const i of ready) {
      const other = wave.find((w) => sharedFiles(w, i).length);
      if (!other) { wave.push(i); continue; }
      const key = `${other.number}-${i.number}`;
      if (!seen.has(key)) { seen.add(key); conflicts.push({ issues: [other.number, i.number], files: sharedFiles(other, i) }); }
    }
    for (const i of wave) placed.add(i.number);
    waves.push(wave.map((i) => i.number));
    left = left.filter((i) => !placed.has(i.number));
  }
  // what is left depends (directly or not) on a cycle: reported through the cycle, never scheduled
  return { waves, order: waves.flat(), cycles, missing, conflicts };
}

/**
 * The running issue that shares an expected file with `issue`, or null.
 * @param {LinkedIssue} issue
 * @param {LinkedIssue[]} running
 * @returns {{ waitsFor: number, files: string[], reason: string } | null}
 */
function filesWait(issue, running) {
  for (const r of Array.isArray(running) ? running : []) {
    const files = sharedFiles(issue, r);
    if (!files.length) continue;
    const names = files.map((f) => path.posix.basename(f.replace(/\/$/, '')));
    return { waitsFor: r.number, files, reason: `waits for #${r.number}: same file${names.length > 1 ? 's' : ''} ${names.join(', ')}` };
  }
  return null;
}

/**
 * The order in one line: who comes after whom, the independent issues, the cycles.
 * @param {LinkedIssue[]} issues
 * @returns {string}
 */
function dependencyMap(issues) {
  const list = (Array.isArray(issues) ? issues : []).filter((i) => i && Number.isInteger(i.number));
  const deps = dependencies(list);
  const needed = new Set([...deps.values()].flat());
  const after = list.filter((i) => depsOf(deps, i.number).length).map((i) => `#${i.number} after ${depsOf(deps, i.number).map((d) => `#${d}`).join(', ')}`);
  const alone = list.filter((i) => !depsOf(deps, i.number).length && !needed.has(i.number)).map((i) => `#${i.number}`);
  const cycles = findCycles(list.map((i) => i.number), deps).map((c) => `cycle ${c.map((n) => `#${n}`).join(', ')}`);
  return [...after, ...(alone.length ? [`${alone.join(', ')} independent`] : []), ...cycles].join('; ');
}

/**
 * The dependency map when the issues carry at least one link (an order or a cycle), else '': a list of independent
 * issues alone says nothing an agent needs (backlog.js groupTask, the Product Owner's report).
 * @param {LinkedIssue[]} issues
 * @returns {string}
 */
function dependencyNote(issues) {
  const text = dependencyMap(issues);
  return / after #|(^|; )cycle /.test(text) ? text : '';
}

// an item's platform issues: a link "#n" names one of them, never a local L-n (#207)
const linked = (item) => itemIssues(item).filter((i) => !isLocalRef(i));

// an item as one issue for the checks: its first issue's number, the text of all its issues, their links
const asIssue = (item) => {
  const issues = itemIssues(item);
  return { number: issues[0]?.number, body: issues.map((i) => i.body || '').join('\n'), numbers: linked(item).map((i) => i.number), deps: issues.flatMap((i) => linksOf(i).dependsOn || []) };
};

/**
 * What the roadmap's links say about its items: the issues of its unfinished items (each with its item), the issues on
 * the roadmap at all, the cycles among the unfinished ones (scheduleOrder).
 * @param {any} roadmap
 */
function linkState(roadmap) {
  const items = roadmap.stages.flatMap((s) => s.items || []);
  const open = items.filter((x) => !isFinished(x));
  const holder = new Map(open.flatMap((x) => linked(x).map((i) => [i.number, x])));
  const onRoadmap = new Set(items.flatMap((x) => linked(x).map((i) => i.number)));
  const { cycles } = scheduleOrder(open.flatMap(linked));
  return { holder, onRoadmap, cycles };
}

// why an item waits, or '': a cycle its issues are in, an unfinished item holding an issue it depends on, an open issue
// it depends on outside the roadmap (`holds(key)`, outsideHolds), a running (or just chosen) item changing the same
// expected file (unless the owner allowed it)
function waitReason(item, state, others, holds) {
  const own = asIssue(item);
  const cycle = state.cycles.find((c) => c.some((n) => own.numbers.includes(n)));
  if (cycle) return `cycle ${cycle.map((n) => `#${n}`).join(', ')}`;
  const deps = own.deps.filter((d) => !own.numbers.includes(d));
  const held = deps.find((d) => state.holder.has(d) && state.holder.get(d) !== item);
  if (held) return `waits for #${held}`;
  const outside = deps.find((d) => !state.onRoadmap.has(d) && holds(issueKey({ number: d })));
  if (outside) return `depends on #${outside}, not in the roadmap`;
  return item.allowSharedFiles ? '' : filesWait(own, others.map(asIssue))?.reason || '';
}

// whether a dependency outside the roadmap holds: with `open(key)` (the backlog knows the issue open) only an issue known
// open does, an issue the backlog never read does not; without it, any issue not `closed(key)` does
/** @param {{ open?: (key: any) => boolean, closed: (key: any, item: any) => boolean }} options @returns {(key: any) => boolean} */
const outsideHolds = ({ open, closed }) => (open ? (key) => open(key) : (key) => !closed(key, null));

/**
 * The planned items of `stage` that start now (roadmap.js stageStep); the others get a `waitReason`.
 * The items are the roadmap's copies (roadmap-status.js withStatus): the reason is the screen's.
 * @param {any} roadmap
 * @param {any} stage
 * @param {{ canStart?: (item: any) => boolean, closed?: (key: any, item: any) => boolean, open?: (key: any) => boolean }} [options]
 * @returns {any[]}
 */
function startable(roadmap, stage, { canStart = () => true, closed = () => false, open } = {}) {
  const state = linkState(roadmap);
  const holds = outsideHolds({ open, closed });
  const running = roadmap.stages.flatMap((s) => s.items || []).filter((x) => x.status === 'running');
  const chosen = [];
  return stage.items.filter((x) => {
    if (x.status !== 'planned') return false;
    delete x.waitReason;
    if (parentWaits(roadmap, x)) return false;
    const reason = waitReason(x, state, [...running, ...chosen], holds);
    if (reason) x.waitReason = reason;
    if (reason || !canStart(x)) return false;
    chosen.push(x);
    return true;
  });
}

/**
 * The screen's copy of a roadmap (service roadmapView): each planned item that waits gets its `waitReason`, as startable
 * would give it against the running items. Returns the same roadmap.
 * @param {any} roadmap
 * @param {{ closed?: (key: any, item: any) => boolean, open?: (key: any) => boolean }} [options]
 */
function markWaits(roadmap, { closed = () => false, open } = {}) {
  const state = linkState(roadmap);
  const holds = outsideHolds({ open, closed });
  const items = roadmap.stages.flatMap((s) => s.items || []);
  const running = items.filter((x) => x.status === 'running');
  // only the stage at work (the first enabled one with an unfinished item): a later stage's items wait for their stage
  const current = roadmap.stages.find((s) => !s.disabled && (s.items || []).some((x) => !isFinished(x)));
  for (const x of (current?.items || []).filter((i) => i.status === 'planned' && !i.waitReason)) {
    const reason = waitReason(x, state, running.filter((r) => r !== x), holds);
    if (reason) x.waitReason = reason;
  }
  return roadmap;
}

/**
 * A wait that never ends by itself (a cycle, an item of a later stage, an open issue outside the roadmap), after
 * startable gave stage `at` nothing to start: every planned item of it has a `waitReason` and no item of the roadmap
 * is at work (running, waiting for its merge, paused). The text naming each wait, else ''.
 * @param {any} roadmap
 * @param {number} at
 * @returns {string}
 */
function stuckWaits(roadmap, at) {
  const planned = roadmap.stages[at].items.filter((x) => x.status === 'planned');
  const busy = roadmap.stages.some((s) => (s.items || []).some((x) => !isFinished(x) && !['planned', 'failed', 'partial'].includes(x.status)));
  if (!planned.length || busy || !planned.every((x) => x.waitReason)) return '';
  const later = new Set(roadmap.stages.slice(at + 1).flatMap((s) => (s.items || []).flatMap((x) => linked(x).map((i) => `waits for #${i.number}`))));
  const label = (x) => itemIssues(x).map(issueLabel).join(', ');
  return planned.map((x) => `${label(x)} ${x.waitReason}${later.has(x.waitReason) ? ', planned in a later stage' : ''}`).join('; ');
}

/**
 * roadmap.js stageStep's last part: the items of stage `at` to start (startable) and, when none starts and the waits
 * never end by themselves (stuckWaits), the roadmap paused naming them (`pause`: roadmap.js pauseRoadmap).
 * @param {any} roadmap
 * @param {number} at
 * @param {{ canStart?: (item: any) => boolean, closed?: (key: any, item: any) => boolean, open?: (key: any) => boolean,
 *   name: string, pause: (roadmap: any, message: string) => any }} options
 * @returns {{ roadmap: any, start: any[] }}
 */
function stageStart(roadmap, at, { name, pause, ...options }) {
  const start = startable(roadmap, roadmap.stages[at], options);
  const stuck = start.length ? '' : stuckWaits(roadmap, at);
  return { roadmap: stuck ? pause(roadmap, `${name}: ${stuck}. Fix the links or move the items, then Resume.`) : roadmap, start };
}

/**
 * The owner's override kept on a cleaned item (roadmap.js cleanItem): run beside items that share its files.
 * @param {any} raw the item as saved
 * @param {any} old the item before the save
 * @returns {{ allowSharedFiles?: true }}
 */
const sharedFilesField = (raw, old) => ((raw?.allowSharedFiles ?? old?.allowSharedFiles) ? { allowSharedFiles: true } : {});

module.exports = {
  dependencyMap,
  dependencyNote,
  filesWait,
  markWaits,
  scheduleOrder,
  sharedFilesField,
  stageStart,
  startable,
  stuckWaits,
};
