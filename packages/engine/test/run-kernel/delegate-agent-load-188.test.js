// #188: a workflow whose transition delegates to an agent it does not define is refused when it loads (naming
// the step and the agent), instead of failing with "Unknown agent: …" at the end of a run; the bundled
// workflows delegate only to agents they define (Security's CI failure: dependency_fixer / code_fixer, not
// `developer`); feature and fix keep `developer`. Acceptance tests written before the code.
// Seam: loadWorkflow (engine/workflow.js), the loader every Workflows-screen import/copy and every run go through.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWorkflow, render } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PR_PIPELINE_WORKFLOWS = ['feature.yaml', 'fix.yaml', 'mockups-export.yaml', 'refactor.yaml', 'security.yaml'];
const SECURITY_KINDS = ['dependency', 'malicious', 'code', 'secret'];

function withWorkflow(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-188-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, text);
  return file;
}
const errorOf = (file) => { try { loadWorkflow(file); return null; } catch (e) { return String(e.message); } };

const HEADER = [
  'apiVersion: craftorio/v1',
  'kind: Workflow',
  'metadata: { name: fixture-delegate-188 }',
  'inputs:',
  '  base_branch: { type: string, default: main }',
  '  mode: { type: string, default: remote }',
  'providers:',
  '  ai: { type: claude-code, command: claude }',
];

test('#188 a transition that delegates to an agent the workflow does not define is refused at load, naming the step and the agent', (t) => {
  const file = withWorkflow(t, [...HEADER,
    'agents:',
    '  writer: { provider: ai, model: m }',
    'steps:',
    '  - id: write',
    '    agent: writer',
    '    prompt: "Write it."',
    '    transitions:',
    '      - when: "output.failed"',
    '        delegate: { agent: ghost_fixer, prompt: "Fix it." }',
    '        goto: write',
    '      - { when: "true", goto: end }',
    ''].join('\n'));
  const err = errorOf(file);
  assert.notEqual(err, null, 'the workflow must not load');
  assert.match(err, /ghost_fixer/, err);
  assert.match(err, /\bwrite\b/, err);
});

test('#188 a delegate with no agent is refused at load, naming the step (it would fail only at the end of a run)', (t) => {
  const file = withWorkflow(t, [...HEADER,
    'agents:',
    '  writer: { provider: ai, model: m }',
    'steps:',
    '  - id: write',
    '    agent: writer',
    '    prompt: "Write it."',
    '    transitions:',
    '      - when: "output.failed"',
    '        delegate: { prompt: "Fix it." }',
    '        goto: write',
    '      - { when: "true", goto: end }',
    ''].join('\n'));
  const err = errorOf(file);
  assert.notEqual(err, null, 'the workflow must not load');
  assert.match(err, /\bwrite\b/, err);
  assert.match(err, /agent/i, err);
});

test('#188 the same delegation to an agent the workflow defines loads', (t) => {
  const file = withWorkflow(t, [...HEADER,
    'agents:',
    '  writer: { provider: ai, model: m }',
    '  fixer: { provider: ai, model: m }',
    'steps:',
    '  - id: write',
    '    agent: writer',
    '    prompt: "Write it."',
    '    transitions:',
    '      - when: "output.failed"',
    '        delegate: { agent: fixer, prompt: "Fix it." }',
    '        goto: write',
    '      - { when: "true", goto: end }',
    ''].join('\n'));
  assert.equal(errorOf(file), null);
});

test('#188 a workflow using the pr-pipeline fragment with no developer agent and no CI-fix agent of its own is refused at load, naming ci and developer', (t) => {
  const file = withWorkflow(t, [...HEADER,
    'agents:',
    '  pusher: { provider: ai, model: m }',
    'steps:',
    '  - id: ci',
    '    fragment: pr-pipeline',
    '    agent: pusher',
    '  - id: ci_failed',
    '    fragment: pr-pipeline',
    '  - id: pr_monitor',
    '    fragment: pr-pipeline',
    ''].join('\n'));
  const err = errorOf(file);
  assert.notEqual(err, null, 'the workflow must not load');
  assert.match(err, /\bdeveloper\b/, err);
  assert.match(err, /\bci\b/, err);
});

// the agent a delegate names, rendered for each finding kind when it is a template
function delegatedAgents(wf, inputs) {
  const out = [];
  for (const step of wf.steps || []) {
    for (const tr of step.transitions || []) {
      if (!tr.delegate) continue;
      const agent = String(tr.delegate.agent ?? '');
      out.push({ step: step.id, when: tr.when, agent: agent.includes('{') ? render(agent, { inputs, vars: {}, steps: {} }).trim() : agent });
    }
  }
  return out;
}

for (const f of PR_PIPELINE_WORKFLOWS) {
  test(`#188 ${f}: every delegation names an agent the workflow defines`, () => {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', f));
    const agents = Object.keys(wf.agents || {});
    const kinds = f === 'security.yaml' ? SECURITY_KINDS : [''];
    const missing = [];
    for (const kind of kinds) {
      for (const d of delegatedAgents(wf, { mode: 'remote', kind, base_branch: 'main' })) {
        if (!agents.includes(d.agent)) missing.push(`${kind || '-'} ${d.step}: "${d.agent}"`);
      }
    }
    assert.deepEqual(missing, [], `agents: ${agents.join(', ')}`);
  });
}

test('#188 feature.yaml and fix.yaml still send a CI failure to the developer', () => {
  for (const f of ['feature.yaml', 'fix.yaml']) {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', f));
    const ci = wf.steps.find((s) => s.id === 'ci');
    const failed = (ci?.transitions || []).filter((tr) => tr.delegate).map((tr) => render(String(tr.delegate.agent), { inputs: { mode: 'remote' }, vars: {}, steps: {} }).trim());
    assert.deepEqual(failed, ['developer'], f);
  }
});
