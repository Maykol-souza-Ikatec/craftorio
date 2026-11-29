// @ts-check
// #160: the Product Owner reorganizes the planned part of a roadmap (roadmap.js `reorganize`, the
// channel roadmap:reorganize). Pure: `reorganized(roadmap, arrangement)` gives the raw stages roadmap.js
// cleans (`cleanStages`) and writes in one save. Unlike `propose` (adds stages at the end, drops what is
// planned already) and its `replace` (refused while a run is in progress), it rewrites only the planned items:
// - held: an item that is finished (done, failed, parked, skipped) or has a run (running, waiting at a
//   gate: the file stores it planned with its runId), a test-backfill item (`testsLater`), every item of a
//   disabled stage (the owner's switch), and the release entries. A stage holding one keeps its index
//   and only its held items; a running roadmap keeps running (roadmap.js keeps `state`).
// - the stages holding only planned items are slots: the arrangement's stages fill them in order; the
//   ones left over go at the end (before the waiting refactor stage, #435, as in propose); slots left
//   over go.
// - arrangement `{ stages: [{ id?, name?, items: [{ id?, workflow, issues, reason?, inputs?, mock? }] }] }`:
//   a planned item's id keeps that item (a move: its fields, inputs and history follow it), an item
//   without one is new (a merge: one item, one run, taking the inputs of a source item on its workflow);
//   a planned item the arrangement leaves out goes. A held item's issues are left out of every item.
// - refused (throws) when nothing is planned.

const path = require('path');
const { isFinished, isRelease } = require('@craftorio/shared/roadmap-model');
const { itemIssues } = require('../backlog/issues');

const refNumber = (ref) => Number(typeof ref === 'object' ? ref?.number : ref);

/**
 * The new raw stages (see the header): the held stages at their index, the arrangement in the slots.
 * `testsLater(item)`: roadmap.js's (#205: a test-backfill item tests the issues of the items before it),
 * passed in so this module never requires roadmap.js.
 * @param {any} roadmap
 * @param {{ stages?: any[] } | null} arrangement
 * @param {{ testsLater: (item: any) => boolean }} options
 */
function reorganized(roadmap, arrangement, { testsLater }) {
  const held = (x, stage) => !!stage.disabled || isFinished(x) || !!x.runId || testsLater(x);
  const planned = (roadmap?.stages || []).filter((s) => !isRelease(s)).flatMap((s) => (s.items || []).filter((x) => !held(x, s)).map((x) => ({ item: x, stage: s })));
  if (!planned.length) throw new Error('Nothing is planned on this roadmap: only planned items can be reorganized.');
  const plannedItems = new Map(planned.map(({ item }) => [item.id, item]));
  const issues = new Map(planned.flatMap(({ item }) => itemIssues(item).map((i) => [i.number, i])));
  const heldIssues = new Set((roadmap.stages || []).flatMap((s) => (isRelease(s) ? [] : (s.items || []).filter((x) => held(x, s)).flatMap((x) => itemIssues(x).map((i) => i.number)))));
  const heldStages = new Set((roadmap.stages || []).filter((s) => isRelease(s) || s.disabled || (s.items || []).some((x) => held(x, s))).map((s) => s.id));
  // an id named twice keeps its item or stage once; the second is new
  const used = new Set();
  const once = (id) => (id && !used.has(id) ? (used.add(id), id) : null);
  const item = (raw) => {
    const refs = (Array.isArray(raw?.issues) ? raw.issues : []).filter((r) => !heldIssues.has(refNumber(r)));
    const list = [...new Map(refs.map((r) => [refNumber(r), issues.get(refNumber(r)) || r])).values()];
    if (!list.length) return null;
    const old = plannedItems.has(raw.id) && once(raw.id) ? plannedItems.get(raw.id) : null;
    const workflow = path.basename(String(raw.workflow || old?.workflow || ''));
    // a merge takes the fields of a source item on its workflow (inputs, mock), never its id
    const source = old || planned.map((p) => p.item).find((x) => x.workflow === workflow && itemIssues(x).some((i) => list.some((l) => refNumber(l) === i.number)));
    const base = old ? { ...old } : { workflowName: source?.workflowName, inputs: source?.inputs, mock: source?.mock };
    const given = Object.fromEntries(['reason', 'inputs', 'mock', 'workflowName'].filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]]));
    return { ...base, ...given, id: old ? old.id : undefined, workflow, number: undefined, issues: list };
  };
  const wanted = (arrangement?.stages || []).map((s) => ({
    ...(s?.id && !heldStages.has(s.id) && once(`stage:${s.id}`) ? { id: s.id } : {}), name: String(s?.name || ''), note: String(s?.note || ''),
    items: (s?.items || []).map(item).filter(Boolean),
  }));
  const out = [];
  let next = 0;
  for (const s of roadmap.stages || []) {
    if (isRelease(s)) out.push(s);
    else if (heldStages.has(s.id)) out.push({ ...s, items: (s.items || []).filter((x) => held(x, s)) });
    else if (next < wanted.length) out.push(wanted[next++]);
  }
  // #435: the refactor stage waiting for the owner's OK stays last
  const last = out[out.length - 1];
  const at = last && last.disabled && last.waiting ? out.length - 1 : out.length;
  out.splice(at, 0, ...wanted.slice(next));
  return out;
}

module.exports = {
  reorganized,
};
