// #432: a step's `human_text` fields pass the slop check after the agent's turn; the hits go back to the same agent
// once (slop_found), the rewrite is validated again without counting as a schema retry, and what it still has is
// only logged (slop_left), never sent back a second time. runAgentStep (workflow.js) on a run that is never started,
// its agent a fake that answers from a list.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const { WorkflowRun } = require('../../engine/workflow');

const SLOP = 'Great question! I hope this helps.';
const CLEAN = 'The export skips archived rows: `export.js` filters them before the write.';

function fakeRun(answers) {
  const sent = [];
  const events = [];
  const saved = [];
  const run = Object.create(WorkflowRun.prototype);
  Object.assign(run, {
    ctx: { inputs: {}, vars: {}, steps: {}, feedback: [] },
    runDir: os.tmpdir(),
    mockSequences: {},
    gateImages: [],
    pausing: false,
    prepareRunBranch: async () => {},
    loadSkills: () => [],
    skillNames: () => [],
    stepAttachments: () => [],
    agentsLanguageCode: () => 'en',
    followUpPrompt: (_agent, _prompt, _prev, note) => note,
    retryPrompt: (_agent, _prompt, _prev, _schema, errs) => `retry: ${errs.join('; ')}`,
    emitEvent: (type, payload) => events.push({ type, ...payload }),
    saveOutput: (_step, _scope, _raw, out) => saved.push(out),
    async sendToAgent(agent, prompt, opts) {
      sent.push({ agent, prompt: String(prompt), retry: !!opts?.retry });
      return { text: answers[Math.min(sent.length - 1, answers.length - 1)] };
    },
  });
  return { run, sent, events, saved };
}

const json = (o) => `Done.\n\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;
const schemaStep = {
  id: 'write', agent: 'writer', prompt: 'Write it.', human_text: ['message'],
  output_schema: { type: 'object', required: ['message'], properties: { message: { type: 'string' } } },
};
const kinds = (events) => events.filter((e) => e.kind === 'slop_found' || e.kind === 'slop_left').map((e) => e.kind);

test('#432 a clean human_text field is saved after one turn, with no rewrite', async () => {
  const { run, sent, events, saved } = fakeRun([json({ message: CLEAN })]);
  const out = await run.runAgentStep(schemaStep, { visits: 1 }, 'writer');
  assert.equal(out.message, CLEAN);
  assert.equal(sent.length, 1);
  assert.deepEqual(kinds(events), []);
  assert.equal(saved.length, 1);
});

test('#432 slop in a human_text field goes back to the writer once, and the rewrite is what is saved', async () => {
  const { run, sent, events, saved } = fakeRun([json({ message: SLOP }), json({ message: CLEAN })]);
  const out = await run.runAgentStep(schemaStep, { visits: 1 }, 'writer');
  assert.equal(out.message, CLEAN);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].retry, 'the rewrite is a retry turn');
  assert.match(sent[1].prompt, /Great question/, 'the rewrite prompt quotes the hit');
  assert.deepEqual(kinds(events), ['slop_found']);
  assert.deepEqual(saved, [{ message: CLEAN }]);
});

test('#432 slop left after the rewrite is logged, never sent back a second time', async () => {
  const { run, sent, events, saved } = fakeRun([json({ message: SLOP })]);
  const out = await run.runAgentStep(schemaStep, { visits: 1 }, 'writer');
  assert.equal(out.message, SLOP);
  assert.equal(sent.length, 2);
  assert.deepEqual(kinds(events), ['slop_found', 'slop_left']);
  assert.equal(saved.length, 1);
});

test('#432 a step without human_text is never checked', async () => {
  const { human_text: _h, ...plain } = schemaStep;
  const { run, sent, events } = fakeRun([json({ message: SLOP })]);
  await run.runAgentStep(plain, { visits: 1 }, 'writer');
  assert.equal(sent.length, 1);
  assert.deepEqual(kinds(events), []);
});

test('#432 a text answer (no schema) is checked through `text`', async () => {
  const step = { id: 'analyze', agent: 'retro', prompt: 'Analyze.', human_text: ['text'] };
  const { run, sent, events, saved } = fakeRun([SLOP, CLEAN]);
  const out = await run.runAgentStep(step, { visits: 1 }, 'retro');
  assert.equal(out.text, CLEAN);
  assert.equal(sent.length, 2);
  assert.deepEqual(kinds(events), ['slop_found']);
  assert.deepEqual(saved, [{ text: CLEAN }]);
});
