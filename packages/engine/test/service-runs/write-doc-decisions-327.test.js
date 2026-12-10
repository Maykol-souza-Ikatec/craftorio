// #327 the Documents editor records every chosen option of a document's open decisions in ONE writer pass, not one
// turn per answer: workflows/write-doc.yaml's edit step (type: human_edit) and the engine's requestEdit
// (packages/engine/engine/run/gates.js) take a batch of decisions; the run:request-edit channel passes it on.
// Acceptance tests written before the code; cheap seams only (the YAML loaded, its template rendered, requestEdit on a
// small run object with a fake agent, the channel's fn on a fake ctx), never a whole simulated run.
//
// The contract (the developer implements exactly this):
// - write-doc.yaml's edit step has `decisions_prompt:` (a template, accepted by loadWorkflow), rendered with the run's
//   scope plus `decisions`: [{ id, question, choice, other }] (other: true for the person's free text). Rendered, it
//   names every decision's id, question and choice, the free text marked as the person's own answer.
// - run.requestEdit(approvalId, text, { images?, decisions? }): with a non-empty `decisions` list, ONE turn of the
//   step's agent whose prompt holds the request text and the rendered decisions_prompt (every decision in it); the
//   answer parsed with the step's output_schema as for any request. A decision without an id or with a blank choice
//   is refused (throws) before any agent turn. Without `decisions`, a request is unchanged (#647).
// - the run:request-edit channel: params ['runId', 'id', 'text', 'images', 'decisions'] (decisions optional); its fn
//   hands the list to run.requestEdit as opts.decisions.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');
const { render } = require('../../engine/run/templates');
const { methods: gates } = require('../../engine/run/gates');
const { root } = require('../engine-helpers');

const wf = () => loadWorkflow(path.join(root, 'workflows', 'write-doc.yaml'));
const editStep = () => wf().steps.find((s) => s.type === 'human_edit');

const DECISIONS = [
  { id: 'D1', question: 'Offline?', choice: 'yes', other: false },
  { id: 'D2', question: 'Where the export lives', choice: 'A toolbar icon', other: true },
  { id: 'D3', question: 'Export format', choice: 'JSON', other: false },
];
const SUBJECT = 'Record the chosen option for D1: yes; D2: A toolbar icon; D3: JSON';
const INPUTS = { document: 'spec', item: '2026-12-06-demo', docs_folder: 'docs/work' };
const REPLY = { source_text: '**D1. Offline?** **Chosen:** yes.', translation_text: '**D1. Offline?** **Escolhido:** sim.', reply: 'Recorded the three decisions.' };

// a run waiting at write-doc's edit gate 'a3', its writer a fake that records each turn
function waiting(workflow = wf()) {
  const sent = [];
  const run = {
    ...gates,
    wf: workflow,
    approvals: new Map([['a3', { stepId: 'edit', gate: { message: 'Edit the spec of `2026-12-06-demo` with the writer.' } }]]),
    ctx: { inputs: INPUTS, vars: {}, steps: {}, feedback: [], bare: true },
    inputs: INPUTS,
    mockSequences: null,
    emitEvent() {},
    copyAttachments: () => [],
    async sendToAgent(agent, prompt) {
      sent.push({ agent, prompt: String(prompt) });
      return { text: `Done.\n\n\`\`\`json\n${JSON.stringify(REPLY)}\n\`\`\`` };
    },
  };
  return { run, sent };
}
const settle = async (p) => { try { return { value: await p }; } catch (e) { return { error: e }; } };

// ---- write-doc.yaml -----------------------------------------------------------------------------------
test('#327 write-doc.yaml\'s edit step has a decisions_prompt the engine loads', () => {
  const step = editStep();
  assert.equal(step?.agent, 'writer');
  assert.equal(typeof step?.decisions_prompt, 'string', 'the human_edit step has no decisions_prompt');
  assert.notEqual(step.decisions_prompt.trim(), '');
});

test('#327 write-doc.yaml\'s decisions_prompt lists every decision with its question and choice, the free text as the person\'s own', () => {
  const step = editStep();
  const out = render(step?.decisions_prompt ?? '', { inputs: INPUTS, steps: {}, vars: {}, decisions: DECISIONS });
  for (const d of DECISIONS) {
    assert.equal(out.includes(d.id), true, `${d.id} missing:\n${out}`);
    assert.equal(out.includes(d.question), true, `${d.question} missing:\n${out}`);
    assert.equal(out.includes(d.choice), true, `${d.choice} missing:\n${out}`);
  }
  const two = render(step?.decisions_prompt ?? '', { inputs: INPUTS, steps: {}, vars: {}, decisions: DECISIONS.slice(0, 1) });
  assert.equal(two.includes('D2') || two.includes('A toolbar icon'), false, 'a decision not given is in the prompt');
  assert.notEqual(out.replace('A toolbar icon', ''), render(step?.decisions_prompt ?? '', { inputs: INPUTS, steps: {}, vars: {}, decisions: DECISIONS.map((d) => ({ ...d, other: false })) }).replace('A toolbar icon', ''),
    'the free text ("Other") reads the same as a listed option');
});

// ---- requestEdit with a batch -------------------------------------------------------------------------
test('#327 requestEdit with N decisions is ONE writer turn whose prompt holds every decision', async () => {
  const { run, sent } = waiting();
  const r = await settle(run.requestEdit('a3', SUBJECT, { images: [], decisions: DECISIONS }));
  assert.equal(r.error, undefined, String(r.error?.message || ''));
  assert.equal(sent.length, 1, `writer turns: ${sent.length}`);
  assert.equal(sent[0].agent, 'writer');
  const missing = DECISIONS.flatMap((d) => [d.id, d.question, d.choice]).filter((w) => !sent[0].prompt.includes(w));
  assert.deepEqual(missing, [], sent[0].prompt);
  assert.deepEqual(r.value?.output, REPLY);
});

test('#327 requestEdit refuses a decision without a choice before any writer turn', async () => {
  const { run, sent } = waiting();
  const blank = DECISIONS.map((d) => (d.id === 'D2' ? { ...d, choice: '   ' } : d));
  const r = await settle(run.requestEdit('a3', SUBJECT, { decisions: blank }));
  const noId = await settle(run.requestEdit('a3', SUBJECT, { decisions: [{ question: 'Offline?', choice: 'yes' }] }));
  assert.deepEqual([r.error instanceof Error, noId.error instanceof Error, sent.length], [true, true, 0]);
});

test('#327 requestEdit without decisions is one request as before, no decisions list in its prompt', async () => {
  const { run, sent } = waiting();
  const r = await settle(run.requestEdit('a3', 'Shorten R2 to one sentence.'));
  assert.equal(r.error, undefined, String(r.error?.message || ''));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].prompt.includes('Shorten R2 to one sentence.'), true);
  assert.equal(/\bD[123]\b/.test(sent[0].prompt), false, sent[0].prompt);
});

// ---- run:request-edit ---------------------------------------------------------------------------------
test('#327 run:request-edit takes the decisions and hands them to requestEdit', async () => {
  const RUN = '20261206-184731-dec327';
  const calls = [];
  const run = { approvals: new Map([['a3', {}]]), requestEdit: async (id, text, opts) => { calls.push({ id, text, opts }); return { output: REPLY }; } };
  const ctx = { active: new Map([[RUN, run]]) };
  const entry = require('../../service/channels/runs')(ctx).find((c) => c.channel === 'run:request-edit') || null;
  assert.equal(entry?.method, 'requestEdit');
  assert.deepEqual(entry?.params, ['runId', 'id', 'text', 'images', 'decisions']);
  const r = await settle(entry.fn({ runId: RUN, id: 'a3', text: SUBJECT, images: null, decisions: DECISIONS }));
  assert.equal(r.error, undefined, String(r.error?.message || ''));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].opts?.decisions, DECISIONS);
});
