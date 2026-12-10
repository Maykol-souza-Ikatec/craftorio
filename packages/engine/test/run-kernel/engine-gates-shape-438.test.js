// #438 (acceptance tests, written before the code): every gate the engine opens carries its fixed shape.
// The contract these tests assume:
//   - the gate record (pendingGates(), what runs:active and a reloaded window read) and the
//     approval.requested event carry `shape`: the input of checkGateShape (packages/engine/engine/run/gate-shape.js):
//     { what, recommend: { option, reason } | null, no_recommendation?, options: [{ id, label, consequence }],
//       before?, details?: string[] }
//   - the shape passes checkGateShape in the interface language (en, and pt-BR through the engine.* keys);
//   - it recommends one of the gate's own choices (or says what is missing: no_recommendation);
//   - its options are the gate's choices, in button order; a stop choice is always the last one, the option
//     that moves forward first (the stuck-step gate: Continue, then Done: run again, then Stop).
// The 8 gates the engine builds itself, each opened through its own method on a fake run (as
// gate-message-key-165.test.js and stack-parent-807.test.js do), with the real requestApproval of
// run/gates.js: context_limit (run/costs.js askContextLimit), step stuck (run/supervision.js superviseStall,
// user_action), step failed (supervisorAsksHuman), fix_limit and fix_failed (run/pr-fix.js), parent_closed and
// restack_conflict (run/transitions.js followStackParent), needs_human (run/gates.js askHuman); plus a
// workflow gate (YAML) and an escalation gate with the supervisor's diagnosis in the new short fields.
// gate-shape.js is loaded inside each test: it does not exist before the change.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const I18n = require('@craftorio/shared/i18n');

const loadShape = () => require('../../engine/run/gate-shape.js');
const tick = () => new Promise((r) => setTimeout(r, 10));

test.afterEach(() => I18n.setLanguage('en'));

const PARENT = 'https://github.com/acme/widgets/pull/7';
const OWN = 'https://github.com/acme/widgets/pull/9';

// a run that is never started: the module's methods, the real gate methods, and stubs for the rest
function fakeRun(methods = {}, extra = {}) {
  const { methods: gates } = require('../../engine/run/gates');
  const events = [];
  const run = {
    ...methods,
    ...gates,
    pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps: {}, feedback: [] },
    abort: new AbortController(),
    emitEvent: (type, payload) => events.push({ type, ...payload }),
    syncGateClock() {}, setStatus() {}, resolveApproval() {}, stop() {},
    displayNames: () => ({ agents: { dev: 'Developer' } }),
    ...extra,
  };
  return { run, events };
}

// each engine gate, opened the way the run opens it → { gate (the record), event (approval.requested) }
const GATES = {
  context_limit: async () => {
    const { methods } = require('../../engine/run/costs');
    const { run, events } = fakeRun(methods, { contextAllowance: 60e6 });
    run.askContextLimit('develop', 60.4e6, 60e6).catch(() => {});
    return opened(run, events);
  },
  step_stuck: async () => {
    const { methods } = require('../../engine/run/supervision');
    const diagnosis = {
      action: 'user_action',
      explanation: 'The dev server of the last turn still listens on port 3000, so the next start fails with EADDRINUSE.',
      user_action: 'Stop the process listening on port 3000.',
    };
    const { run, events } = fakeRun(methods, {
      onCallBlocked: () => null, resumableSteps: () => ['develop'], askOnCall: async () => diagnosis,
      onCallDecided() {}, onCallGoto: () => true, recordStall() {},
    });
    run.superviseStall({ id: 'develop' }, { visits: 3 }, [{ step: 'develop', kind: 'same_output', detail: '3 visits in a row' }], 'review').catch(() => {});
    return opened(run, events);
  },
  step_failed: async () => {
    const { methods } = require('../../engine/run/supervision');
    const { run, events } = fakeRun(methods);
    const decision = { action: 'ask_human', explanation: 'The agent answered without the json block twice; the schema needs files_changed.', instruction: 'End your answer with the json block the step asks for.' };
    run.supervisorAsksHuman({ id: 'develop' }, decision, () => ({ goto: 'develop' }), []).catch(() => {});
    return opened(run, events);
  },
  fix_limit: async () => {
    const { prFixMethods, MAX_FIX_ROUNDS } = require('../../engine/run/pr-fix');
    const { run, events } = fakeRun(prFixMethods, {
      prFixRounds: MAX_FIX_ROUNDS, prMonitorTarget: () => ({ stepId: 'pr_monitor', url: OWN, card: {} }),
    });
    run.prFixFromApp({ prompt: 'Fix the lint error on line 12.' });
    return opened(run, events);
  },
  fix_failed: async () => {
    const { prFixMethods } = require('../../engine/run/pr-fix');
    const { run, events } = fakeRun(prFixMethods, {
      prFix: { round: 2, ids: [], note: '', requests: [], head: 'abc1234', report: 'I could not reproduce the failing check locally.' },
      machine: { simulated: false },
    });
    run.prFixOutcome({ id: 'pr_monitor' }, { head: 'abc1234' }, { url: OWN }).catch(() => {});
    return opened(run, events);
  },
  parent_closed: async () => {
    const { methods } = require('../../engine/run/transitions');
    const { run, events } = fakeRun(methods, {
      ctx: { inputs: { mode: 'remote', base_branch: 'main', parent_branch: 'parent-1', parent_pr: PARENT }, vars: {}, steps: {}, feedback: [] },
      worktree: null, probeOrError: async () => ({ state: 'closed', detail: 'closed' }),
    });
    run.followStackParent({ id: 'ci' }, { output: { pr_url: OWN }, iteration: 1 }, PARENT, { agent_calls: 0 }).catch(() => {});
    return opened(run, events);
  },
  restack_conflict: async () => {
    const { methods } = require('../../engine/run/transitions');
    // a parent branch name the restack refuses at once: the rebase fails without touching git
    const dir = os.tmpdir();
    const { run, events } = fakeRun(methods, {
      ctx: { inputs: { mode: 'remote', base_branch: 'main', parent_branch: 'bad..branch', parent_pr: PARENT }, vars: {}, steps: {}, feedback: [] },
      worktree: { repo: dir, dir, workDir: dir, base: 'main' }, probeOrError: async () => ({ state: 'pending', detail: 'open' }),
    });
    run.followStackParent({ id: 'ci' }, { output: { pr_url: OWN }, iteration: 1 }, PARENT, { agent_calls: 0 }).catch(() => {});
    return opened(run, events);
  },
  needs_human: async () => {
    const { run, events } = fakeRun();
    run.askHuman({ id: 'plan', agent: 'dev' }, {
      question: 'Which store should the cache use?',
      options: [{ id: 'redis', label: 'Redis' }, { id: 'sqlite', label: 'SQLite' }],
      default: 'sqlite',
    }).catch(() => {});
    return opened(run, events);
  },
};

async function opened(run, events) {
  for (let i = 0; i < 20 && !run.pendingGates().length; i++) await tick();
  const [gate] = run.pendingGates();
  assert.ok(gate, 'the gate opened');
  return { gate: JSON.parse(JSON.stringify(gate)), event: events.find((e) => e.type === 'approval.requested') };
}

const problemsOf = (shape, language) => loadShape().checkGateShape(shape, { language }).problems.map((p) => `${p.rule}: ${p.message}`);
const hasShape = (gate) => !!gate.shape && typeof gate.shape === 'object';

for (const [name, open] of Object.entries(GATES)) {
  test(`#438 ${name}: the gate record carries its shape`, async () => {
    const { gate } = await open();
    assert.equal(hasShape(gate), true);
  });

  test(`#438 ${name}: its shape passes checkGateShape in English`, async () => {
    const { gate } = await open();
    assert.equal(hasShape(gate), true, 'a shape');
    assert.deepEqual(problemsOf(gate.shape, 'en'), []);
  });

  test(`#438 ${name}: in pt-BR its shape passes checkGateShape in pt-BR`, async () => {
    I18n.setLanguage('pt-BR');
    const { gate } = await open();
    assert.equal(hasShape(gate), true, 'a shape');
    assert.deepEqual(problemsOf(gate.shape, 'pt-BR'), []);
  });

  test(`#438 ${name}: its shape recommends one of the gate's choices, or says what is missing`, async () => {
    const { gate } = await open();
    assert.equal(hasShape(gate), true, 'a shape');
    const ids = (gate.choices || []).map((c) => String(c.id));
    const rec = gate.shape.recommend;
    const ok = rec ? ids.includes(String(rec.option)) : String(gate.shape.no_recommendation || '').trim() !== '';
    assert.equal(ok, true, `recommend: ${JSON.stringify(rec)}, choices: ${ids.join(', ')}`);
  });

  test(`#438 ${name}: its shape has one option per button, in the buttons' order`, async () => {
    const { gate } = await open();
    assert.equal(hasShape(gate), true, 'a shape');
    assert.deepEqual((gate.shape.options || []).map((o) => String(o.id)), (gate.choices || []).map((c) => String(c.id)));
  });

  test(`#438 ${name}: a stop choice, when the gate has one, is the last one`, async () => {
    const { gate } = await open();
    const ids = (gate.choices || []).map((c) => String(c.id));
    const at = ids.indexOf('stop');
    assert.equal(at === -1 || at === ids.length - 1, true, ids.join(', '));
  });
}

test('#438 context_limit: approval.requested carries the same shape as the gate record', async () => {
  const { gate, event } = await GATES.context_limit();
  assert.equal(hasShape(gate), true, 'a shape');
  assert.deepEqual(event.shape, gate.shape);
});

test('#438 step stuck: the option that moves forward comes first, the corrective one next, Stop last', async () => {
  const { gate } = await GATES.step_stuck();
  assert.deepEqual(gate.choices.map((c) => c.id), ['continue', 'retry', 'stop']);
});

test('#438 step stuck: the action only the person can take is the shape\'s "before" text', async () => {
  const { gate } = await GATES.step_stuck();
  assert.equal(hasShape(gate), true, 'a shape');
  assert.equal(String(gate.shape.before || '').includes('Stop the process listening on port 3000'), true);
});

test('#438 step failed: the supervisor\'s explanation goes to the details, not to what', async () => {
  const { gate } = await GATES.step_failed();
  assert.equal(hasShape(gate), true, 'a shape');
  const explanation = 'The agent answered without the json block twice';
  assert.equal(gate.shape.what.includes(explanation), false);
  assert.equal((gate.shape.details || []).some((d) => d.includes(explanation)), true);
});

test('#438 needs_human: the agent\'s default is the recommended option', async () => {
  const { gate } = await GATES.needs_human();
  assert.equal(hasShape(gate), true, 'a shape');
  assert.equal(gate.shape.recommend?.option, 'sqlite');
});

// the gate of an agent's question, opened with `question`
async function askGate(question) {
  const { run, events } = fakeRun();
  run.askHuman({ id: 'plan', agent: 'dev' }, {
    question, options: [{ id: 'redis', label: 'Redis' }, { id: 'sqlite', label: 'SQLite' }], default: 'sqlite',
  }).catch(() => {});
  return (await opened(run, events)).gate;
}

test('#438 needs_human: a short question in the interface language is line 1 and is not repeated in Details', async () => {
  const gate = await askGate('Which store should the cache use?');
  assert.equal(gate.shape.what, 'Developer asks: Which store should the cache use?');
  assert.deepEqual(gate.shape.details || [], []);
});

test('#438 needs_human in pt-BR: a short pt-BR question is line 1 and is not repeated in Details', async () => {
  I18n.setLanguage('pt-BR');
  const gate = await askGate('Qual banco o cache deve usar?');
  assert.equal(gate.shape.what, 'Developer pergunta: Qual banco o cache deve usar?');
  assert.deepEqual(gate.shape.details || [], []);
});

test('#438 needs_human: a question over 30 words goes whole to Details, once (Details never repeats a fact)', async () => {
  const question = 'Should the cache use Redis, which the team already runs in production for sessions and queues, or SQLite, which needs no server at all but locks the whole file on every write and may slow the workers down under load?';
  assert.equal(question.split(/\s+/).length > 30, true);
  const gate = await askGate(question);
  const details = gate.shape.details || [];
  assert.equal(details.filter((d) => d.includes(question)).length, 1, details.join(' | '));
});

test('#438 needs_human in pt-BR: an English question stays out of line 1 and goes to Details', async () => {
  I18n.setLanguage('pt-BR');
  const question = 'Which store should the cache use for the sessions?';
  const gate = await askGate(question);
  assert.equal(gate.shape.what.includes(question), false, gate.shape.what);
  assert.deepEqual(gate.shape.details || [], [question]);
});

// ---- a workflow gate (YAML) and an escalation gate with the supervisor's diagnosis --------------------

const yamlGate = () => ({
  id: 'build_failed', type: 'human_approval',
  summary: 'The build failed twice on the same error.',
  message: 'The build failed twice on the same error.\n\nSee the build report.',
  recommend: 'retry: the error comes from the environment, not from the change.',
  choices: [
    { id: 'go_on', label: 'Go on anyway', help: 'the run moves to the tests with a red build.' },
    { id: 'retry', label: 'Retry the build', help: 'the build runs again on the same branch.' },
    { id: 'stop', label: 'Stop the run', help: 'the run ends and the branch keeps the work.' },
  ],
});

function openYaml(step, diagnosis = null, extra = {}) {
  const { run } = fakeRun({}, extra);
  run.requestApproval(step, diagnosis).catch(() => {});
  return JSON.parse(JSON.stringify(run.pendingGates()[0]));
}

test('#438 a workflow gate: its shape recommends the option its recommend: names, with the reason', () => {
  const gate = openYaml(yamlGate());
  assert.equal(hasShape(gate), true, 'a shape');
  assert.deepEqual(gate.shape.recommend, { option: 'retry', reason: 'the error comes from the environment, not from the change.' });
});

test('#438 a workflow gate: its shape passes checkGateShape in English', () => {
  const gate = openYaml(yamlGate());
  assert.equal(hasShape(gate), true, 'a shape');
  assert.deepEqual(problemsOf(gate.shape, 'en'), []);
});

test('#438 a workflow gate: each option\'s consequence is its choice\'s help', () => {
  const gate = openYaml(yamlGate());
  assert.equal(hasShape(gate), true, 'a shape');
  assert.deepEqual(gate.shape.options.map((o) => o.consequence), [
    'the run moves to the tests with a red build.',
    'the build runs again on the same branch.',
    'the run ends and the branch keeps the work.',
  ]);
});

// the supervisor on call's diagnosis in the new short fields (packages/engine/domains/supervisor/supervisor.js onCallSchema)
const DIAGNOSIS = {
  action: 'escalate',
  what: 'The build fails on a missing native module in the CI image.',
  recommend: { option: 'stop', reason: 'no agent can change the CI image.' },
  options: [
    { id: 'go_on', consequence: 'the tests run on a red build and fail the same way.' },
    { id: 'retry', consequence: 'the build fails again on the same module.' },
    { id: 'stop', consequence: 'the run ends; fix the CI image, then resume it.' },
  ],
  details: ['Missing module: better-sqlite3', 'Same error in rounds 1 and 2'],
  explanation: 'Both rounds failed on the same missing native module in the CI image.',
};

test('#438 an escalation gate with the supervisor\'s diagnosis: the shape recommends the supervisor\'s option', () => {
  const gate = openYaml(yamlGate(), DIAGNOSIS);
  assert.equal(hasShape(gate), true, 'a shape');
  assert.equal(gate.shape.recommend?.option, 'stop');
});

test('#438 an escalation gate with the supervisor\'s diagnosis: the shape passes checkGateShape', () => {
  const gate = openYaml(yamlGate(), DIAGNOSIS);
  assert.equal(hasShape(gate), true, 'a shape');
  assert.deepEqual(problemsOf(gate.shape, 'en'), []);
});

test('#438 an escalation gate with the supervisor\'s diagnosis: the supervisor\'s details are in the shape\'s details', () => {
  const gate = openYaml(yamlGate(), DIAGNOSIS);
  assert.equal(hasShape(gate), true, 'a shape');
  const details = gate.shape.details || [];
  assert.deepEqual([details.includes('Missing module: better-sqlite3'), details.includes('Same error in rounds 1 and 2')], [true, true]);
});

// ---- review fixes: consequences from the transitions, a YAML gate in pt-BR, Markdown in the details ----------

// an Approve / Reject gate without approve_help: its options' consequences come from its transitions
const approveGate = (transitions) => ({
  id: 'review_blocked', type: 'human_approval',
  summary: 'The reviewer finds no real gain after 3 rounds.',
  message: 'The reviewer finds no real gain after 3 rounds.',
  recommend: 'reject: the reviewer finds no real gain after 3 rounds.',
  transitions,
});
const consequenceOf = (gate, id) => String((gate.shape.options || []).find((o) => String(o.id) === id)?.consequence || '');

test('#438 an Approve gate whose approval merges the branch does not say "the run ends." for Approve', () => {
  const gate = openYaml(approveGate([
    { when: 'approved', merge: 'local', goto: 'end', on_error: 'merge_blocked' },
    { when: 'rejected', goto: 'end', status: 'failed' },
  ]));
  assert.equal(hasShape(gate), true, 'a shape');
  const approve = consequenceOf(gate, 'approve');
  assert.notEqual(approve, 'the run ends.');
  assert.equal(/merg/i.test(approve), true, approve);
});

test('#438 perf review_blocked in local mode: Approve says the branch is merged, not that the run ends', () => {
  // the transitions of workflows/perf.yaml review_blocked: in local mode only the third one applies (merge: local)
  const gate = openYaml(approveGate([
    { when: "approved and inputs.mode != 'local' and inputs.ci != 'pr+release'", goto: 'pr_open' },
    { when: "approved and inputs.mode != 'local'", goto: 'ci' },
    { when: 'approved', merge: 'local', goto: 'end', on_error: 'merge_blocked' },
    { when: 'rejected', goto: 'end', status: 'failed' },
  ]), null, { ctx: { inputs: { mode: 'local', base_branch: 'main', ci: 'none' }, vars: {}, steps: {}, feedback: [] } });
  assert.equal(hasShape(gate), true, 'a shape');
  const approve = consequenceOf(gate, 'approve');
  assert.notEqual(approve, 'the run ends.');
  assert.equal(/merg/i.test(approve), true, approve);
});

test('#438 an Approve gate: Reject that ends the run as failed says so', () => {
  const gate = openYaml(approveGate([
    { when: 'approved', merge: 'local', goto: 'end', on_error: 'merge_blocked' },
    { when: 'rejected', goto: 'end', status: 'failed' },
  ]));
  assert.equal(hasShape(gate), true, 'a shape');
  assert.equal(/fail/i.test(consequenceOf(gate, 'reject')), true, consequenceOf(gate, 'reject'));
});

test('#438 a workflow gate in pt-BR whose summary is English keeps its fact on line 1, not the generic text', () => {
  I18n.setLanguage('pt-BR');
  const gate = openYaml(yamlGate());
  assert.equal(hasShape(gate), true, 'a shape');
  assert.notEqual(gate.shape.what, 'A etapa build_failed espera a sua resposta.');
  assert.equal(gate.shape.what.includes('The build failed twice on the same error'), true, gate.shape.what);
});

test('#438 a workflow gate in pt-BR with only an English message keeps the message\'s fact on line 1', () => {
  I18n.setLanguage('pt-BR');
  const noSummary = yamlGate();
  delete noSummary.summary;
  const gate = openYaml({ ...noSummary, message: 'The lint found 4 errors in src/app.js.\n\nSee the lint report.' });
  assert.equal(hasShape(gate), true, 'a shape');
  assert.notEqual(gate.shape.what, 'A etapa build_failed espera a sua resposta.');
  assert.equal(gate.shape.what.includes('The lint found 4 errors'), true, gate.shape.what);
});

test('#438 a workflow gate: the details carry no Markdown marks (bold, code, list marks, headings, links)', () => {
  const gate = openYaml({
    ...yamlGate(),
    message: [
      'The build failed twice on the same error.',
      '## Build report',
      '- **Error:** `ENOSPC` on the runner',
      '* Rounds: __2 of 2__',
      'See [the build log](https://ci.example.com/build/42) for the full output.',
    ].join('\n'),
  });
  assert.equal(hasShape(gate), true, 'a shape');
  const details = gate.shape.details || [];
  assert.equal(details.some((d) => d.includes('ENOSPC')), true, details.join(' | '));
  // __ marks emphasis only around words (`__2 of 2__`), never inside a path (src/__tests__, __init__.py)
  const marked = details.filter((d) => /\*\*|(^|\s)__\S|\S__(\s|$)|`|^\s*[-*+#]\s|\]\(/.test(d.replace(/(?:[\w.-]+\/)+[\w.-]+|\b[\w-]*__\w+__\.\w+/g, '')));
  assert.deepEqual(marked, []);
});

test('#438 a workflow gate: a path with double underscores stays intact in the details', () => {
  const gate = openYaml({
    ...yamlGate(),
    message: [
      'The build failed twice on the same error.',
      'Failing test: src/__tests__/a.test.js',
      '- Missing module: pkg/__init__.py',
      '__init__.py is empty in the package.',
    ].join('\n'),
  });
  assert.equal(hasShape(gate), true, 'a shape');
  const details = gate.shape.details || [];
  assert.deepEqual([
    details.includes('Failing test: src/__tests__/a.test.js'),
    details.includes('Missing module: pkg/__init__.py'),
    details.includes('__init__.py is empty in the package.'),
  ], [true, true, true], details.join(' | '));
});
