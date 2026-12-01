// @ts-check
// #160: the Product Owner reorganizes the planned part of a roadmap (roadmap.js `reorganize`, the
// channel roadmap:reorganize). Pure: `reorganized(roadmap, arrangement)` gives the raw stages roadmap.js
// cleans (`cleanStages`) and writes in one save. Unlike `propose` (adds stages at the end, drops what is
// planned already) and its `replace` (refused while a run is in progress), it rewrites only the planned items:
// - held: every item a reorganization may not change (RoadmapModel.reorganizable: finished, with a run,
//   refused at its start, a test-backfill item, an item of a disabled stage) and the release entries. A
//   stage holding one keeps its index and only its held items; a running roadmap keeps running
//   (roadmap.js keeps `state`).
// - the stages holding only planned items are slots: the arrangement's stages fill them in order; the
//   ones left over go at the end (before the waiting refactor stage, #435, as in propose); slots left
//   over go. A stage kept by its id keeps its name and note unless the arrangement gives them.
// - arrangement `{ seen?, stages: [{ id?, name?, note?, items: [{ id?, workflow, issues, reason?, inputs?, mock? }] }] }`:
//   a planned item's id keeps that item (a move: its fields, inputs and history follow it), an item
//   without one is new (a merge: one item, one run, taking the inputs of a source item on its workflow,
//   mock when a source was); a planned item the arrangement leaves out goes. The issues of a held item
//   that counts for uniqueness (not finished, not a test-backfill item: roadmap.js assertUnique) are
//   left out of every item, and so is an issue no planned item has (one taken off the roadmap since).
// - the places: RoadmapModel.reorganizeLayout, the drawer's "after" asks it too.
// - `seen`: the planned item ids the proposal was drawn from; an item planned since (an Assign, the live
//   roadmap's refill, a base fix) refuses the arrangement, which would drop it.
// - `workflows` ([{ file, name, inputs }], the project's): an item on another workflow than its source's
//   takes that workflow's name, and its inputs are checked against it (#133: what it would refuse goes).
// - refused (throws an Error with status 400) when nothing is planned or the roadmap changed since `seen`.

const path = require('path');
const {
  isFinished,
  isRelease,
  issueKey,
  issueKeyOf,
  issueLabel,
  reorganizable,
  reorganizeLayout,
  testsLater,
} = require('@craftorio/shared/roadmap-model');
const { itemIssues } = require('../backlog/issues');
const { validGroupInputs, workflowInputs } = require('../po/po-chosen-inputs');

// A refusal of the client's request: status 400, as the channels' clientError (#333), so the server answers a 4xx.
const refused = (message) => Object.assign(new Error(message), { status: 400 });

/**
 * The new raw stages (see the header): the held stages at their index, the arrangement in the slots.
 * @param {any} roadmap
 * @param {{ stages?: any[], seen?: any[] } | null} arrangement
 * @param {{ workflows?: any[] | null }} [options]
 */
function reorganized(roadmap, arrangement, { workflows = null } = {}) {
  const held = (x, stage) => !reorganizable(x, stage);
  const stagesIn = (roadmap?.stages || []).filter((s) => !isRelease(s));
  const planned = stagesIn.flatMap((s) => (s.items || []).filter((x) => !held(x, s)).map((x) => ({ item: x, stage: s })));
  if (!planned.length) throw refused('Nothing is planned on this roadmap: only planned items can be reorganized.');
  if (Array.isArray(arrangement?.seen)) {
    const seen = new Set(arrangement.seen.map(String));
    const fresh = planned.filter(({ item }) => !seen.has(String(item.id))).flatMap(({ item }) => itemIssues(item).map(issueLabel));
    if (fresh.length) throw refused(`The roadmap changed since this proposal: ${fresh.join(', ')} ${fresh.length > 1 ? 'were' : 'was'} planned since. Ask the Product Owner again.`);
  }
  const plannedItems = new Map(planned.map(({ item }) => [item.id, item]));
  // #207: by issue key: a local L-17 and the platform's #17 are two issues; a bare number of the arrangement
  // names the planned platform issue, else the planned local one (issueKeyOf)
  const issues = new Map(planned.flatMap(({ item }) => itemIssues(item).map((i) => [issueKey(i), i])));
  const keyOf = (r) => issueKeyOf(r, { issues: [...issues.values()] });
  const heldIssues = new Set(stagesIn.flatMap((s) => (s.items || []).filter((x) => held(x, s) && !isFinished(x) && !testsLater(x)).flatMap((x) => itemIssues(x).map(issueKey))));
  const layout = (count) => reorganizeLayout(roadmap.stages, count);
  const heldStages = new Set(layout(0).filter((e) => e.held).map((e) => e.stage.id));
  const stored = new Map(stagesIn.map((s) => [s.id, s]));
  const known = (file) => (workflows || []).find((w) => w.file === file) || null;
  // an id named twice keeps its item or stage once; the second is new
  const used = new Set();
  const once = (id) => (id && !used.has(id) ? (used.add(id), id) : null);
  const item = (raw) => {
    // only the issues of planned items: never one held, nor one taken off the roadmap since the proposal
    const keys = (Array.isArray(raw?.issues) ? raw.issues : []).map(keyOf).filter((k) => issues.has(k) && !heldIssues.has(k));
    const list = [...new Map(keys.map((k) => [k, issues.get(k)])).values()];
    if (!list.length) return null;
    const old = plannedItems.has(raw.id) && once(raw.id) ? plannedItems.get(raw.id) : null;
    const workflow = path.basename(String(raw.workflow || old?.workflow || ''));
    const sources = old ? [old] : planned.map((p) => p.item).filter((x) => itemIssues(x).some((i) => list.includes(issues.get(issueKey(i)))));
    // a merge takes the fields of a source item on its workflow (inputs, its name), never its id; mock when a source was
    const same = sources.find((x) => path.basename(String(x.workflow || '')) === workflow);
    const base = old ? { ...old } : { inputs: same?.inputs, mock: sources.some((x) => !!x.mock) };
    const given = Object.fromEntries(['reason', 'inputs', 'mock', 'workflowName'].filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]]));
    const out = { ...base, ...given, id: old ? old.id : undefined, workflow, number: undefined, issues: list };
    if (!given.workflowName) out.workflowName = same ? same.workflowName : known(workflow)?.name || workflow;
    // #133: the inputs checked against the workflow the item runs on, when the project's workflows are known
    const defs = workflowInputs(workflows, workflow);
    if (defs && (!same || given.inputs)) out.inputs = validGroupInputs(out.inputs, defs, workflow).inputs;
    return out;
  };
  const wanted = (arrangement?.stages || []).map((s) => {
    const id = s?.id && !heldStages.has(s.id) && once(`stage:${s.id}`) ? s.id : null;
    const was = id ? stored.get(id) : null;
    return {
      ...(id ? { id } : {}), name: String(s?.name ?? was?.name ?? ''), note: String(s?.note ?? was?.note ?? ''),
      items: (s?.items || []).map(item).filter(Boolean),
    };
  });
  // RoadmapModel.reorganizeLayout: the same places the drawer's "after" draws (#435: before the waiting refactor stage)
  return layout(wanted.length).filter((e) => !e.removed).map((e) => {
    if (!e.held) return wanted[e.wanted];
    return isRelease(e.stage) ? e.stage : { ...e.stage, items: (e.stage.items || []).filter((x) => held(x, e.stage)) };
  });
}

module.exports = {
  reorganized,
};
