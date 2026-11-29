// #160: the Product Owner's "Reorganize the roadmap" request. Acceptance tests, written before the code.
// Seam: productOwner.ask (the drawer's turn), the model stubbed at providers.runTurn, and the simulated
// answer (mock: true).
// Contract the developer provides (chosen here):
// - ask({ mode: 'reorganize', data: { projectId, issues, roadmap } }) is a turn of its own: its prompt
//   says it reorganizes the roadmap and names the planned items' issues; its question and answer
//   messages carry `mode: 'reorganize'`;
// - the model answers groups, like a plan: { summary, groups: [{ name, issues, workflow, stage, reason,
//   workflow_reason?, inputs? }] } (a group is one roadmap item, `stage` its stage's number, the order);
//   the normalized answer (`message.answer`) keeps `groups` with `issues`, `stage` and `workflow`, and
//   only planned issues: a running, waiting, done, failed or parked item's issue is in no group;
// - a group whose issues sat in items of different workflows says which workflow it keeps and why
//   (`workflowReason`: the model's `workflow_reason`, else a line naming the kept workflow);
// - #133: a group input its workflow would refuse is dropped and named in the group's `warnings`.
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const productOwner = require('../../domains/po/product-owner');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FEATURE = (() => {
  const doc = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'feature.yaml'), 'utf8'));
  return { file: 'feature.yaml', name: doc.metadata.name, inputs: doc.inputs };
})();
const FIX = { file: 'fix.yaml', name: 'fix', inputs: { task: {} } };
const WORKFLOWS = [FEATURE, FIX];

const issue = (number) => ({ number, state: 'open', title: `Issue ${number}`, labels: [{ name: 'complexity:2' }], body: 'x'.repeat(200) });
const item = (number, status, workflow = 'feature.yaml') => ({ id: `it${number}`, workflow, number, issues: [{ number }], status });
// #4 runs in the first stage; #1, #2 and #3 are planned in three stages; #5 is done
const DATA = {
  projectId: 'demo',
  issues: [1, 2, 3, 4, 5].map(issue),
  roadmap: {
    state: 'running',
    stages: [
      { id: 's0', name: 'Shipped', items: [item(5, 'done')] },
      { id: 's1', name: 'Now', items: [item(4, 'running'), item(1, 'planned')] },
      { id: 's2', name: 'Next', items: [item(2, 'planned', 'fix.yaml')] },
      { id: 's3', name: 'Later', items: [item(3, 'planned')] },
    ],
  },
};

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-160-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}
const options = (t, extra = {}) => ({
  backlogDir: tmp(t), runsDir: tmp(t), folder: tmp(t), projectId: 'demo', data: DATA, activeRuns: [], runs: [], workflows: WORKFLOWS,
  skillsDirs: [path.join(ROOT, 'skills')], resolveCommand: () => 'claude', agent: { model: 'claude-opus-5-5', effort: 'high' },
  question: 'Tidy up what is left', mode: 'reorganize', mock: false, ...extra,
});
// a real turn, the model stubbed at the system boundary
async function askModel(t, answer, extra = {}) {
  const providers = require('../../engine/providers');
  const original = providers.runTurn;
  t.after(() => { providers.runTurn = original; });
  const prompts = [];
  providers.runTurn = async ({ prompt }) => { prompts.push(prompt); return { text: `\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``, costUsd: 0, usage: {} }; };
  const out = await productOwner.ask(options(t, extra));
  return { prompt: prompts[0], message: out.message, messages: out.messages };
}
const group = (issues, extra = {}) => ({ name: 'Login', issues, workflow: 'feature.yaml', stage: 1, reason: 'One area.', ...extra });
const answerOf = (groups) => ({ summary: 'Merged the login work.', groups });
const sorted = (list) => [...list].map(Number).sort((a, b) => a - b);

test('#160 a "Reorganize the roadmap" question is a turn of its own: the question and the answer are tagged reorganize', async (t) => {
  const { messages } = await askModel(t, answerOf([group([1, 2, 3])]));
  assert.deepEqual(messages.filter((m) => m.role === 'user' || m.role === 'po').map((m) => `${m.role}:${m.mode}`), ['user:reorganize', 'po:reorganize']);
});

test('#160 the reorganize prompt says it reorganizes the roadmap and names the planned issues', async (t) => {
  const { prompt } = await askModel(t, answerOf([group([1, 2, 3])]));
  assert.match(prompt, /reorganiz/i);
  for (const n of [1, 2, 3]) assert.match(prompt, new RegExp(`#${n}\\b`));
});

test('#160 the answer is an arrangement: groups with their issues, their stage and their workflow', async (t) => {
  const { message } = await askModel(t, answerOf([group([1, 2], { stage: 1 }), group([3], { name: 'Docs', stage: 2 })]));
  const groups = message.answer?.groups || [];
  assert.deepEqual(groups.map((g) => [sorted(g.issues).join(','), g.stage, g.workflow]), [['1,2', 1, 'feature.yaml'], ['3', 2, 'feature.yaml']]);
});

test('#160 an arrangement keeps planned issues only: the running and the done items\' issues are in no group', async (t) => {
  const { message } = await askModel(t, answerOf([group([1, 4]), group([2, 3, 5], { stage: 2 })]));
  const placed = sorted((message.answer?.groups || []).flatMap((g) => g.issues));
  assert.equal(message.mode, 'reorganize');
  assert.deepEqual(placed, [1, 2, 3]);
});

test('#160 a merged group whose issues had different workflows gives the model\'s reason for the one it keeps', async (t) => {
  const why = 'The fix workflow reproduces the crash first.';
  const { message } = await askModel(t, answerOf([group([1, 2, 3], { workflow: 'fix.yaml', workflow_reason: why })]));
  const [g] = message.answer?.groups || [];
  assert.equal(message.mode, 'reorganize');
  assert.deepEqual([g?.workflow, g?.workflowReason], ['fix.yaml', why]);
});

test('#160 without the model\'s reason, a merged group of different workflows still says which workflow it keeps', async (t) => {
  const { message } = await askModel(t, answerOf([group([1, 2], { workflow: 'fix.yaml' })]));
  const [g] = message.answer?.groups || [];
  assert.equal(message.mode, 'reorganize');
  assert.match(String(g?.workflowReason || ''), /fix/);
});

test('#160 #133 a group input its workflow would refuse is dropped and named in the group\'s warnings', async (t) => {
  const { message } = await askModel(t, answerOf([group([1, 3], { inputs: { no_tests: true } })]));
  const [g] = message.answer?.groups || [];
  assert.equal(message.mode, 'reorganize');
  assert.equal('no_tests' in (g?.inputs || {}), false);
  assert.ok((g?.warnings || []).some((w) => String(w).includes('no_tests')), 'a warning names the dropped input');
});

test('#160 a real reorganize turn with nothing planned answers without calling the model or streaming simulated steps', async (t) => {
  const providers = require('../../engine/providers');
  const original = providers.runTurn;
  t.after(() => { providers.runTurn = original; });
  let calls = 0;
  providers.runTurn = async () => { calls += 1; return { text: '{}', costUsd: 0, usage: {} }; };
  const items = [];
  const held = { ...DATA, roadmap: { state: 'running', stages: [DATA.roadmap.stages[0], { id: 's1', name: 'Now', items: [item(4, 'running')] }] } };
  const out = await productOwner.ask(options(t, { data: held, onItem: (x) => items.push(x?.kind || 'item') }));
  assert.equal(calls, 0);
  assert.equal(out.message.mode, 'reorganize');
  assert.equal(out.message.answer?.nothingPlanned, true);
  assert.equal('model' in out.message, false, 'a real project records no model for an answer no model gave');
  assert.equal(items.length, 0, 'no simulated step in a real project');
});

test('#160 a free "group these issues" question is a reorganize turn when every attached issue is planned', async (t) => {
  const out = await productOwner.ask(options(t, { mode: 'auto', mock: true, question: 'Group these issues', selection: [1, 2] }));
  assert.equal(out.message.mode, 'reorganize');
});

test('#160 a free "group these issues" question with an attached issue off the roadmap stays a plan turn', async (t) => {
  const data = { ...DATA, issues: [...DATA.issues, issue(6)] };
  const out = await productOwner.ask(options(t, { data, mode: 'auto', mock: true, question: 'Group these issues', selection: [1, 6] }));
  assert.notEqual(out.message.mode, 'reorganize');
  assert.equal(Array.isArray(out.message.answer?.groups), true, 'a plan answer');
});

test('#160 the simulated reorganize answer arranges exactly the planned issues, with no model call', async (t) => {
  const out = await productOwner.ask(options(t, { mock: true }));
  assert.equal(out.message.mode, 'reorganize');
  assert.deepEqual(sorted((out.message.answer?.groups || []).flatMap((g) => g.issues)), [1, 2, 3]);
});
