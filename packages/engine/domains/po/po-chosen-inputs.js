// #785: what a Product Owner plan keeps of a group's inputs, and how the PO decides a recommendation.
// A saved item input outranks the project's run defaults (#735), so a group keeps only what was chosen:
// never a blank string, never a value equal to the one shown anyway (the project's run default when it
// has one, else the workflow's). The Cost step's inputs (#205) are set after this filter, on purpose.
// - chosenInputs(inputs, defs, runDefaults): that filter (packages/shared/run-inputs.js `chosen`, the
//   drawer applies it too); an input the workflow does not declare stays.
// - groupInputs(model, owner, defs, runDefaults): a group's inputs: the model's through that filter, the
//   options the owner sent (they win) only against the workflow's defaults: they are the owner's choice.
// - validGroupInputs(inputs, defs, file): #133: the model's inputs a run's start would take → { inputs,
//   dropped }: the inputs under the names the start reads (run-inputs `startNames`: an old `mode: auto |
//   validated` becomes `validation`, a `was:` name its new one), then an input `defs` (the workflow's,
//   when known) does not declare, or whose value the start refuses (run-inputs `refusal`), is left out
//   with one line in `dropped` saying why. The PO's groups (po-kinds.js) and the live roadmap's refill
//   (domains/roadmap/live-roadmap.js) apply it.
// - workflowInputs(workflows, file): the declared inputs of one workflow of a [{ file, inputs }] list.
// - inputsLine(defs): #133: a workflow's inputs for a plan turn's prompt, each enum with its values.
// - reasonsField(raw): a group's `inputReasons` from the answer's `input_reasons`, the one-line reason of
//   each decision; a reason may outlive its input (one equal to the project's value is not stored).
// - runDefaultsSection(runDefaults, mode): a plan turn's prompt section on the project's configuration.
// - turnMode(mode, ...): what an 'auto' question (the drawer) is before the turn: a draft still open is
//   revised ('issue'); a question asking to reorganize or regroup the roadmap is 'reorganize' (#160, real or
//   simulated) only when the roadmap has planned items and every attached issue is one of them (`planned`,
//   po-reorganize.js turnPlanned; the drawer's pill sends 'reorganize'
//   itself); simulated, the scenario or the message tells; else it stays 'auto'.
// - autoTurn(plan, issue): the real 'auto' turn: the plan's and the issue's rules, an answer of either
//   shape, `intent` saying which (no intent is a plan).
// - costOff(chosen, workflows, byDefault): no Cost step for a plan (#235): the workflow sent with the
//   question, else the default one, the same rule as the drawer's Cost chip (backlog-po.js costOn).
// - retagQuestion(file, asked, tag): an 'auto' question went out before its intent was known; once it is
//   a register, its line in the conversation gets the thread's tag, so the next turn's prompt still
//   has the owner's report (issueThread reads the tagged messages). Returns the tagged message; a
//   conversation cleared during the turn has no line to tag, and the turn's answer still counts.

const fs = require('fs');
const { costApplies } = require('@craftorio/shared/po-calibration');
const {
  blank,
  chosen: chosenInputs,
  refusal,
  startNames,
} = require('@craftorio/shared/run-inputs');

const REGISTER = /regist(rar|re|er)|file an issue/i;
// #160: a question that asks to rearrange the roadmap ("Reorganize the roadmap", "Group these issues", pt-BR too)
const REORGANIZE = /reorgani[sz]|regroup|group these|agrup/i;
// what the prompt names of the project's run defaults, in this order
const PROMPT_KEYS = ['kind', 'variant', 'mode', 'test_order', 'language', 'e2e_tests', 'screenshots', 'test_command', 'check_command', 'e2e_command'];

/** A group's inputs from the model's and the owner's (see the header). */
function groupInputs(model, owner, defs, runDefaults) {
  const fromModel = Object.fromEntries(Object.entries(model).filter(([k]) => !(k in owner)));
  return { ...chosenInputs(fromModel, defs, runDefaults), ...chosenInputs(owner, defs) };
}

/** The inputs a run's start would take, and why each other one was dropped (see the header). */
function validGroupInputs(inputs, defs, file = 'the workflow') {
  const kept = {};
  const dropped = [];
  const given = inputs && typeof inputs === 'object' && !Array.isArray(inputs) ? inputs : {};
  // under the names the start reads first: an old `mode: auto | validated`, an input's `was:` name
  for (const [k, v] of Object.entries(defs ? startNames(defs, given) : given)) {
    const refused = defs && (Object.prototype.hasOwnProperty.call(defs, k) ? refusal(k, defs[k], v) : `${file} does not declare it`);
    if (!refused) kept[k] = v;
    else dropped.push(`Input "${k}" dropped: ${defs[k] ? `the plan set ${JSON.stringify(v)}; ${refused.replace(/^Input "[^"]*" /, '')}` : refused}`);
  }
  return { inputs: kept, dropped };
}

/** The declared inputs of `file` among `workflows` ([{ file, inputs }]), or undefined when it is not listed. */
const workflowInputs = (workflows, file) => (workflows || []).find((w) => w.file === file)?.inputs;

/** A workflow's inputs for the prompt: `a, no_tests (continue | ask), b` (see the header). */
const inputsLine = (defs) => Object.entries(defs || {}).map(([k, d]) => (Array.isArray(d?.enum) ? `${k} (${d.enum.join(' | ')})` : k)).join(', ');

/** The answer's `input_reasons` as a group's field: { inputReasons: { key: non-empty line } }, or {} with none. */
function reasonsField(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const reasons = Object.entries(raw).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()]);
  return reasons.length ? { inputReasons: Object.fromEntries(reasons) } : {};
}

/** The prompt's section on what a run of this project takes by itself; '' without run defaults or outside a plan. */
function runDefaultsSection(runDefaults, mode = 'plan') {
  if (!runDefaults || !['auto', 'plan'].includes(mode)) return '';
  const rows = PROMPT_KEYS.filter((k) => !blank(runDefaults[k])).map((k) => `- ${k}: ${runDefaults[k]}`);
  return [
    '## The project\'s run defaults',
    'A run of this project takes these values by itself (`variant`: Fork + PR, remote or local, code or E2E first, as the owner set it up; `kind`: backend has no UI, E2E or screenshots):',
    ...rows,
    'Deduce each group\'s workflow and inputs from its issues and these values. Put in a group\'s `inputs` only what must differ from them; give the reason of each decision that matters in `input_reasons`, in one short line.',
  ].join('\n');
}

const INTENT_RULE = 'Decide from the owner\'s message what they want and say it in `intent`: `register` when they report a problem or describe one piece of work to file as an issue (answer with the fields of the issue rules below: `reply`, `questions`, `draft`...), `plan` for anything about the backlog, its order or its issues (answer with the plan\'s fields: `summary`, `groups`...). Follow only the rules of that intent.';

/** The mode of a turn (see the header); `scenarioMode`: the mode of the simulated scenario forced, if any. */
function turnMode(mode, { draftOpen, mock, scenarioMode, question, planned = false }) {
  if (mode !== 'auto') return mode;
  if (draftOpen) return 'issue';
  if (planned && REORGANIZE.test(String(question || ''))) return 'reorganize';
  if (!mock) return 'auto';
  return scenarioMode ?? (REGISTER.test(String(question || '')) ? 'issue' : 'plan');
}

/** The turn of a real 'auto' question, from the plan's and the issue's (see the header). */
function autoTurn(plan, issue) {
  return {
    ...plan,
    skills: [...plan.skills, ...issue.skills],
    rules: [plan.rules, INTENT_RULE, issue.rules].join('\n'),
    schema: { type: 'object', required: [], properties: { intent: { type: 'string', enum: ['plan', 'register'] }, ...plan.schema.properties, ...issue.schema.properties } },
  };
}

/** Whether a plan has no Cost step (see the header): `chosen` the workflow sent with the question, or null. */
const costOff = (chosen, workflows, byDefault) => !costApplies(chosen || (workflows || []).find((w) => w.file === byDefault));

/** The question of a turn that became a register: tagged in the conversation's file too (see the header). */
function retagQuestion(file, asked, tag) {
  const message = { ...asked, ...tag };
  let lines;
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n');
  } catch (e) {
    if (e.code === 'ENOENT') return message;
    throw e;
  }
  const at = lines.lastIndexOf(JSON.stringify(asked));
  if (at < 0) return message;
  lines[at] = JSON.stringify(message);
  fs.writeFileSync(file, lines.join('\n'));
  return message;
}

module.exports = {
  autoTurn,
  chosenInputs,
  costOff,
  groupInputs,
  inputsLine,
  reasonsField,
  retagQuestion,
  runDefaultsSection,
  turnMode,
  validGroupInputs,
  workflowInputs,
};
