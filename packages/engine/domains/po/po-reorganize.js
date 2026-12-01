// @ts-check
// #160: the Product Owner's "Reorganize the roadmap" turn (product-owner.js `ask`, mode 'reorganize'; an
// 'auto' question asking to reorganize or regroup becomes one, po-chosen-inputs.js turnMode). It reads the
// roadmap the drawer sent (`data.roadmap`, the view: statuses as the runs say) and answers a new arrangement
// of the planned items only; the drawer shows it before/after (fronts/build/views/backlog/backlog-po-reorganize.js)
// and Apply sends it to roadmap:reorganize (domains/roadmap/roadmap-reorganize.js).
// - plannedItems(roadmap): the items it may change (RoadmapModel.reorganizable, the engine's and the drawer's rule).
// - TURN: the turn's skill, rules, schema (REORGANIZE_SCHEMA: groups like a plan's, `stage` the order) and
//   step id. Not the plan's ANSWER_SCHEMA (conflicts, enrich...): a reorganization plans nothing new.
// - report({ data, workflows, selection }): the prompt's roadmap, stage by stage, held items marked, then the
//   planned ones; the issues the owner attached (#169) named as the ones to rearrange, the others stay where
//   they are (product-owner.js sends no SELECTION_RULES to this turn).
// - normalize(raw, ...): the model's groups kept to the planned issues (each in one group), a known workflow,
//   stages numbered 1..n in order; `itemId` when a group is exactly one planned item (a move), `sources` the
//   planned items it takes; `workflowReason` when its issues sat on different workflows (the model's
//   `workflow_reason`, else a line naming the one kept); the inputs through groupInputs (#785: never one equal
//   to the project's default), then #133: inputs the workflow would refuse are dropped and named in `warnings`. Planned issues no group places go (`left`: the before/after shows them).
//   `seen`: the ids of the planned items the turn read (the drawer's Apply sends them).
// - turnPlanned(data, selection): whether an 'auto' question may become a reorganize turn: something is
//   planned and every attached issue the backlog knows is planned (attached issues off the roadmap: a plan turn plans them).
// - mock({ data, calibration, cost }): the simulated answer: the planned issues merged in roadmap order, one
//   group while the strategy's cap allows (poCalibration.groupCap; an issue without a complexity counts 1),
//   on the workflow most of them were planned on. Nothing planned: `nothingPlanned`, no group (never a model call).

const path = require('path');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');
const poCalibration = require('@craftorio/shared/po-calibration');
const {
  isRelease,
  issueKey,
  issueKeyOf,
  keyLabel,
  reorganizable,
} = require('@craftorio/shared/roadmap-model');
const { itemIssues } = require('../backlog/issues');
const { complexityOf } = require('./po-size');
const { groupInputs, validGroupInputs, workflowInputs } = require('./po-chosen-inputs');

const NOTHING_PLANNED = 'Nothing is planned on the roadmap: there is nothing to reorganize. Running, waiting, done, failed and parked items stay where they are.';

/** The items a reorganization may change, in roadmap order: [{ item, stage, n }] (n: the stage's number). */
function plannedItems(roadmap) {
  return (roadmap?.stages || []).filter((s) => !isRelease(s)).flatMap((s, k) => (s.items || [])
    .filter((x) => reorganizable(x, s))
    .map((item) => ({ item, stage: s, n: k + 1 })));
}

// #207: an item's issues by issueKey ("L-<n>" a local issue), never a bare number across the two kinds
const numbersOf = (item) => itemIssues(item).map(issueKey);
const issueOf = (n, data, item) => (data?.issues || []).find((i) => issueKey(i) === n) || itemIssues(item).find((i) => issueKey(i) === n);
const titleOf = (n, data, item) => issueOf(n, data, item)?.title || '';
const issueLine = (n, data, item) => `${keyLabel(n)}${titleOf(n, data, item) ? ` ${titleOf(n, data, item)}` : ''}`;
// a name the owner or the model gives ("L-<n>", a number): the planned issue's key, the platform's first
const plannedKeyOf = (planned) => {
  const issues = planned.flatMap((p) => itemIssues(p.item));
  return (v) => issueKeyOf(v, { issues });
};

const REORGANIZE_SCHEMA = {
  type: 'object',
  required: ['summary', 'groups'],
  properties: {
    summary: { type: 'string' },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'issues', 'workflow', 'stage', 'reason'],
        properties: {
          name: { type: 'string' },
          issues: { type: 'array', items: { type: ['integer', 'string'] } }, // #207: "L-<n>" a local issue
          workflow: { type: 'string' },
          stage: { type: 'integer' },
          reason: { type: 'string' },
          workflow_reason: { type: 'string' },
          inputs: { type: 'object' },
        },
      },
    },
  },
};

const RULES = [
  'You are the Product Owner of this project. The owner asks you to reorganize the roadmap: rearrange its planned items only (listed under "Planned items you reorganize"); you plan no new issue and never start a run.',
  'Merge issues that belong together (same area or files, one change) into one group: a group is one roadmap item, one run. Move items between stages and order the stages so the work that unblocks the rest comes first; a stage left without items goes.',
  'Never name the issue of a held item (running, waiting at a gate, done, failed, parked, a disabled stage): they and their stages stay where they are.',
  'Place every planned issue in exactly one group unless the owner asks to drop one. Give each group a `name`, its `issues`, its `workflow` (a file of the Workflows list), its `stage` (1 for the first planned stage, then 2, 3... in order) and a one-line `reason`.',
  'A group whose issues were planned on different workflows takes one: say which and why in `workflow_reason`. Set `inputs` only for what the workflow declares and must differ from its defaults.',
].join('\n');

/** The prompt's roadmap (see the header). */
function report({ data, workflows, selection = [] }) {
  const planned = plannedItems(data?.roadmap);
  const ids = new Set(planned.map((p) => p.item.id));
  const plannedNumbers = new Set(planned.flatMap((p) => numbersOf(p.item)));
  const attached = [...new Set((selection || []).map(plannedKeyOf(planned)))].filter((n) => plannedNumbers.has(n));
  const stages = (data?.roadmap?.stages || []).filter((s) => !isRelease(s)).map((s, k) => [
    `### Stage ${k + 1}${s.name ? ` "${s.name}"` : ''}${s.disabled ? ' (disabled: held)' : ''}`,
    ...(s.items || []).map((x) => `- ${ids.has(x.id) ? 'planned' : `${x.status || 'planned'}, held`} · \`${x.workflow}\` · ${numbersOf(x).map((n) => issueLine(n, data, x)).join(', ')}`),
  ].join('\n'));
  return [
    `## The roadmap (${data?.roadmap?.state || 'planned'})\n${stages.join('\n\n') || '(empty)'}`,
    `## Planned items you reorganize\n${planned.map((p) => `- stage ${p.n}, \`${p.item.workflow}\`: ${numbersOf(p.item).map((n) => issueLine(n, data, p.item)).join(', ')}`).join('\n')}`,
    ...(attached.length ? [`## Issues the owner attached\nThe question is about these planned issues: rearrange them; keep every other planned issue in a group as it is planned now (its issues, its workflow, its stage).\n${attached.map((n) => `- ${issueLine(n, data, planned.find((p) => numbersOf(p.item).includes(n))?.item)}`).join('\n')}`] : []),
    `## Workflows\n${(workflows || []).map((w) => `- \`${w.file}\`: ${w.name || w.file}`).join('\n')}`,
  ].join('\n\n');
}

// the planned items a group takes, its id when it is exactly one of them, and the workflows they were on
function sourcesOf(issues, planned) {
  const set = new Set(issues);
  const sources = planned.filter((p) => numbersOf(p.item).some((n) => set.has(n))).map((p) => p.item);
  const one = sources.length === 1 && numbersOf(sources[0]).length === issues.length ? sources[0].id : null;
  return { sources, itemId: one, workflows: [...new Set(sources.map((x) => path.basename(String(x.workflow || ''))))] };
}

const keptLine = (workflow, from) => `Keeps ${workflow}: its issues were planned on ${from.join(', ')}, and one run takes one workflow.`;

/** The model's answer kept to the planned issues (see the header). */
function normalize(raw, { data, workflows = [], defaultWorkflow = null, runDefaults = null }) {
  const planned = plannedItems(data?.roadmap);
  if (!planned.length) return { summary: NOTHING_PLANNED, groups: [], nothingPlanned: true };
  const open = new Set(planned.flatMap((p) => numbersOf(p.item)));
  const files = (workflows || []).map((w) => w.file);
  const fallback = DefaultWorkflow.resolve(defaultWorkflow, files).file;
  const keyOf = plannedKeyOf(planned);
  const kept = (Array.isArray(raw?.groups) ? raw.groups : []).map((g, k) => {
    const issues = [...new Set((Array.isArray(g?.issues) ? g.issues : []).map(keyOf))].filter((n) => open.delete(n));
    if (!issues.length) return null;
    const { sources, itemId, workflows: from } = sourcesOf(issues, planned);
    const asked = path.basename(String(g.workflow || ''));
    const workflow = !files.length || files.includes(asked) ? asked || sources[0]?.workflow : fallback;
    const defs = workflowInputs(workflows, workflow);
    const model = g.inputs && typeof g.inputs === 'object' && !Array.isArray(g.inputs) ? g.inputs : {};
    const { inputs, dropped } = validGroupInputs(groupInputs(model, {}, defs, runDefaults), defs, workflow);
    const why = String(g.workflow_reason || '').trim() || (from.length > 1 || (from.length && from[0] !== workflow) ? keptLine(workflow, from) : '');
    return {
      name: String(g.name || '').trim(), issues, workflow, stage: Number.isInteger(g.stage) && g.stage > 0 ? g.stage : k + 1, reason: String(g.reason || '').trim(),
      ...(why ? { workflowReason: why } : {}), inputs, ...(dropped.length ? { warnings: dropped } : {}), sources: sources.map((x) => x.id), ...(itemId ? { itemId } : {}),
    };
  }).filter(Boolean);
  // stages numbered 1..n in the model's order
  const order = [...new Set(kept.map((g) => g.stage))].sort((a, b) => a - b);
  const groups = kept.map((g) => ({ ...g, stage: order.indexOf(g.stage) + 1 })).sort((a, b) => a.stage - b.stage);
  // `seen`: the planned items this turn read; Apply sends them (the engine refuses one planned since)
  return { summary: String(raw?.summary || '').trim(), groups, seen: planned.map((p) => p.item.id), ...(open.size ? { left: [...open] } : {}) };
}

/** The simulated answer (see the header), in the shape the model answers. */
function mock({ data, calibration = null, cost = null }) {
  const planned = plannedItems(data?.roadmap);
  if (!planned.length) return { summary: NOTHING_PLANNED, groups: [], nothingPlanned: true };
  const cap = poCalibration.groupCap(calibration ?? poCalibration.DEFAULT, cost);
  const size = (n, item) => complexityOf(issueOf(n, data, item)) ?? 1;
  const bins = [];
  for (const { item } of planned) {
    for (const n of numbersOf(item)) {
      const last = bins[bins.length - 1];
      if (last && last.size + size(n, item) <= cap) Object.assign(last, { size: last.size + size(n, item), issues: [...last.issues, n] });
      else bins.push({ size: size(n, item), issues: [n] });
    }
  }
  const groups = bins.map((b, k) => {
    const on = b.issues.map((n) => path.basename(String(planned.find((p) => numbersOf(p.item).includes(n))?.item.workflow || '')));
    const count = (w) => on.filter((x) => x === w).length;
    const workflow = [...new Set(on)].sort((a, c) => count(c) - count(a))[0];
    const mixed = new Set(on).size > 1;
    return {
      name: `Planned work ${k + 1}`, issues: b.issues, workflow, stage: k + 1,
      reason: `Simulated: merged in roadmap order while the size stays within the cap (complexity ${b.size} of ${cap}).`,
      ...(mixed ? { workflow_reason: `Most of its issues (${count(workflow)} of ${on.length}) were planned on this workflow; the others join the same run.` } : {}),
    };
  });
  return { summary: `Simulated: ${planned.length} planned item(s) rearranged into ${groups.length} item(s); what has started stays where it is.`, groups };
}

// in ask(): a reorganize turn with nothing planned is answered without a model call; its messages' tag
const nothingToDo = (mode, data) => mode === 'reorganize' && !plannedItems(data?.roadmap).length;
const tagOf = (mode) => (mode === 'reorganize' ? { mode: 'reorganize' } : {});
// in ask(): turnMode's `planned` (see the header)
function turnPlanned(data, selection = []) {
  const numbers = new Set(plannedItems(data?.roadmap).flatMap((p) => numbersOf(p.item)));
  const known = new Set((data?.issues || []).map(issueKey));
  return numbers.size > 0 && (selection || []).map((n) => issueKeyOf(n, { issues: data?.issues })).filter((n) => known.has(n)).every((n) => numbers.has(n));
}

const TURN = {
  skills: ['backlog-product-owner'], rules: RULES, schema: REORGANIZE_SCHEMA, stepId: 'product-owner-reorganize',
  fallback: (prose) => ({ summary: prose, groups: [] }),
};

module.exports = {
  mock,
  normalize,
  nothingToDo,
  plannedItems,
  REORGANIZE_SCHEMA,
  report,
  tagOf,
  TURN,
  turnPlanned,
};
