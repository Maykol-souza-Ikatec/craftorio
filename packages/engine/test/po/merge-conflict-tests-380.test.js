// #380: a merge conflict in a test file must not stop AI Development. Acceptance tests, written first:
// - packages/engine/engine (protect_files): a protected file the turn's rebase had in conflict may change when the
//   resolution only combines the two sides (every line comes from the base's or the branch's
//   version); a resolution that writes a new line is still refused.
// - workflows/feature.yaml: such a resolution goes to the test writer (resolve_merge
//   routes to it), and the developer keeps its protect_files.
// - packages/engine/engine/run/supervision.js: when the supervisor says a retry would fail the same way
//   (`retry_would_fail` in its decision) and names where to go on (`goto`), its gate offers that way
//   forward instead of a blind Retry, and it still waits for the person.
// - packages/engine/domains/po/product-owner.js: two groups of one stage naming the same feature file are flagged as a
//   conflict, as shared hot source files are (#150), and the skill says so.
// Runs are mock runs on a git repository in a temp folder (as test/protect-files.test.js);
// `onTurn` plays the CLI's side effects (the rebase and its resolution) before the turn is answered.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun, loadWorkflow } = require('../../engine/workflow');
const supervisor = require('../../domains/supervisor/supervisor');
const productOwner = require('../../domains/po/product-owner');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.05';
process.env.CRAFTORIO_SIMULATION_ONLY = '1'; // tests never call real models

const root = path.join(__dirname, '..', '..', '..', '..');
const FEATURE = 'features/a.feature';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'core.editor=true', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function write(dir, file, text) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

function commit(dir, message, files) {
  for (const [f, text] of Object.entries(files)) {
    write(dir, f, text);
    git(dir, 'add', f);
  }
  git(dir, 'commit', '-q', '-m', message);
}

const BASE = 'Feature: A\n  Scenario: one\n    Given one\n';
const MAIN_SIDE = '  Scenario: from main\n    Given the other run\n';
const BRANCH_SIDE = '  Scenario: from the branch\n    Given this run\n';

// main and the branch `feat` both appended a scenario to the protected feature file: rebasing
// `feat` onto main conflicts in it. `feat` is checked out.
function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-380-repo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  commit(dir, 'base', { 'src/app.js': 'module.exports = 1;\n', [FEATURE]: BASE });
  git(dir, 'switch', '-q', '-c', 'feat');
  commit(dir, 'branch scenario', { 'src/app.js': 'module.exports = 2;\n', [FEATURE]: BASE + BRANCH_SIDE });
  git(dir, 'switch', '-q', 'main');
  commit(dir, 'another run merged first', { [FEATURE]: BASE + MAIN_SIDE });
  git(dir, 'switch', '-q', 'feat');
  return dir;
}

// The developer's turn: `git rebase main`, the conflicted feature file written as `resolved`, then
// `git rebase --continue`.
function rebaseAndResolve(repo, resolved) {
  try {
    git(repo, 'rebase', 'main');
    assert.fail('the fixture must conflict');
  } catch (e) {
    if (e.code === 'ERR_ASSERTION') throw e;
  }
  write(repo, FEATURE, resolved);
  git(repo, 'add', FEATURE);
  git(repo, 'rebase', '--continue');
}

// A mock run of one step `resolve_merge` (as in ai-development-local-hero: the developer, edits_tests:
// true, protect_files on the agent), on a run whose base branch is the local main.
// `stopOnRefusal` (#456): the run is stopped at the first protected refusal, so a test about it does not
// wait for the two send-backs that follow (each one a full protect_files check, seconds on a busy machine).
// `testWriter` (#252): a test writer and resolve_merge's `test_conflict` route to it, as in
// workflows/feature.yaml; the developer's answer has no `test_conflict` (it did not hand the file over).
// `answer(agent, prompt, send, repo)`: replaces the provider's answer of a turn (the real one is `send()`).
async function runResolve(t, onTurn, { stopOnRefusal = false, testWriter = false, answer = null } = {}) {
  const repo = makeRepo(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-380-wf-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, [
    'inputs:',
    '  repo_path: { type: string, required: true }',
    'orchestrator:',
    '  provider: claude',
    '  model: m',
    '  worktree: { repo: "{{ inputs.repo_path }}", base: main, remote: false }',
    'providers:',
    '  claude: { type: claude-code, command: claude }',
    'defaults:',
    '  working_dir: "{{ inputs.repo_path }}"',
    'agents:',
    `  developer: { provider: claude, model: m, session: handoff, protect_files: ${JSON.stringify([FEATURE])}, capabilities: { tools: [read, edit, write, bash:git] } }`,
    ...(testWriter ? ['  test_writer: { provider: claude, model: m, session: handoff, capabilities: { tools: [read, edit, write, bash:git] } }'] : []),
    'steps:',
    '  - id: resolve_merge',
    '    agent: developer',
    '    edits_tests: true',
    '    prompt: "Rebase onto main and resolve the conflicts."',
    '    output_schema: { type: object, required: [summary], properties: { summary: { type: string } } }',
    '    transitions:',
    ...(testWriter ? [
      '      - when: "output.test_conflict"',
      '        delegate: { agent: test_writer, prompt: "Resolve the test conflict: {{ output.test_conflict }}" }',
      '        goto: resolve_merge',
      '        max_visits: 2',
      '        on_exhausted: end',
    ] : []),
    '      - { when: "true", goto: end }',
    '',
  ].join('\n'));
  const run = new WorkflowRun({ file, inputs: { repo_path: repo }, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [] });
  if (answer) {
    const send = run.sendToAgent.bind(run);
    run.sendToAgent = (agent, prompt, ...rest) => answer(agent, prompt, () => send(agent, prompt, ...rest), repo);
  }
  const events = [];
  let turn = 0;
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'session.message_sent' && String(ev.step_id).startsWith('resolve_merge')) onTurn(repo, ev.step_id === 'resolve_merge' ? ++turn : turn, ev.step_id);
    if (stopOnRefusal && ev.type === 'tests.refused' && ev.protected) run.stop();
  });
  await run.start();
  return { events, finished: events.find((e) => e.type === 'workflow.finished'), repo };
}

// ---- protect_files: a conflicted test file resolved as a pure combination ------------------------------

test('protect_files: a conflicted protected test file resolved by combining both sides is accepted', { timeout: 60000 }, async (t) => {
  const { events, finished, repo } = await runResolve(t, (r, n) => {
    if (n === 1) rebaseAndResolve(r, BASE + MAIN_SIDE + BRANCH_SIDE);
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(events.filter((e) => e.type === 'tests.refused' && e.protected).length, 0, 'a pure combination is not refused');
  assert.equal(events.filter((e) => e.type === 'session.message_sent' && e.step_id === 'resolve_merge').length, 1, 'no send-back');
  assert.equal(fs.readFileSync(path.join(repo, FEATURE), 'utf8'), BASE + MAIN_SIDE + BRANCH_SIDE);
});

test('protect_files: a conflicted protected test file resolved with a new line is still refused, naming the file', { timeout: 60000 }, async (t) => {
  const { events, finished } = await runResolve(t, (r, n) => {
    if (n === 1) rebaseAndResolve(r, BASE + MAIN_SIDE + BRANCH_SIDE + '    And a step neither side wrote\n');
  }, { stopOnRefusal: true });
  // #456: Stop pressed at the refusal ends the run there: no send-back turn, no further check
  assert.equal(finished.status, 'cancelled');
  assert.equal(events.filter((e) => e.type === 'session.message_sent' && e.step_id === 'resolve_merge').length, 1, 'a stopped run sends nothing back');
  const refused = events.filter((e) => e.type === 'tests.refused' && e.protected);
  assert.equal(refused.length, 1, 'the resolution that writes a new test line is refused (the run stops there)');
  assert.deepEqual(refused[0].files, [FEATURE]);
  assert.equal(refused[0].attempt, 1);
});

// ---- #252: the engine routes test conflicts, and a failure never leaves a half rebase ------------------

const rebaseInProgress = (repo) => ['rebase-merge', 'rebase-apply'].some((d) => fs.existsSync(path.join(repo, '.git', d)));

// #228's case: the developer resolved the shared scenario itself (a line neither side wrote, as the
// duplicated tag line), staged it and stopped mid-rebase, without answering `test_conflict`.
test('#252 resolve_merge: a protected test file the developer resolved with new lines goes to the test writer by itself; the developer is not refused', { timeout: 60000 }, async (t) => {
  const { events, finished, repo } = await runResolve(t, (r, n, stepId) => {
    if (stepId === 'resolve_merge' && n === 1) {
      try { git(r, 'rebase', 'main'); } catch { /* the fixture conflicts */ }
      write(r, FEATURE, BASE + MAIN_SIDE + BRANCH_SIDE + '    And a step neither side wrote\n');
      git(r, 'add', FEATURE);
    } else if (stepId === 'resolve_merge:delegate') {
      write(r, FEATURE, BASE + MAIN_SIDE + BRANCH_SIDE); // the test writer combines both sides
      git(r, 'add', FEATURE);
    } else if (stepId === 'resolve_merge' && rebaseInProgress(r)) {
      git(r, 'rebase', '--continue'); // the developer finishes the rebase
    }
  }, { stopOnRefusal: true, testWriter: true });
  assert.deepEqual(events.filter((e) => e.type === 'tests.refused' && e.protected).map((e) => e.files), [], 'the developer is never refused for a test conflict');
  const handed = events.find((e) => e.type === 'session.message_sent' && e.step_id === 'resolve_merge:delegate');
  assert.ok(handed, 'the test writer got the conflict');
  assert.match(handed.prompt, new RegExp(`${FEATURE}: back in conflict`), 'the file is handed over in conflict, named');
  assert.deepEqual(events.filter((e) => e.type === 'tests.handed_over').map((e) => e.files), [[FEATURE]]);
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(fs.readFileSync(path.join(repo, FEATURE), 'utf8'), BASE + MAIN_SIDE + BRANCH_SIDE);
  assert.equal(rebaseInProgress(repo), false);
});

test('#252 resolve_merge: a failed step leaves no rebase in progress; the branch is back on its last commit', { timeout: 60000 }, async (t) => {
  let head = null;
  const { events, finished, repo } = await runResolve(t, () => {}, {
    testWriter: true, // resolve_merge as in workflows/feature.yaml (its test_conflict route marks the rebasing step)
    answer: async (agent, prompt, send, r) => {
      if (agent !== 'developer') return send();
      if (!head) {
        head = git(r, 'rev-parse', 'HEAD');
        try { git(r, 'rebase', 'main'); } catch { /* the fixture conflicts: left mid-rebase */ }
      }
      return { text: 'I could not finish the rebase.' }; // no json: the step fails
    },
  });
  assert.notEqual(finished.status, 'success');
  assert.equal(rebaseInProgress(repo), false, 'the failed resolve_merge aborted the rebase');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head, 'the branch is on its last commit: Retry starts a clean rebase');
  assert.match(finished.error || '', /rebase --abort/, 'the failure says the rebase was aborted');
  assert.ok(events.some((e) => e.type === 'log' && e.kind === 'rebase_aborted'));
});

// #252: leaving resolve_merge for a gate (an exhausted test_conflict route, merge_blocked) never leaves
// the rebase in progress either
test('#252 resolve_merge: an exhausted test_conflict route leaves no rebase in progress', { timeout: 60000 }, async (t) => {
  const { events, finished, repo } = await runResolve(t, (r, n, stepId) => {
    if (stepId === 'resolve_merge' && n === 1) {
      try { git(r, 'rebase', 'main'); } catch { /* the fixture conflicts */ }
    }
    if (stepId === 'resolve_merge') { // the developer keeps writing a line neither side has
      write(r, FEATURE, BASE + MAIN_SIDE + BRANCH_SIDE + `    And a step neither side wrote (${n})\n`);
      git(r, 'add', FEATURE);
    }
  }, { testWriter: true });
  assert.equal(events.filter((e) => e.type === 'tests.refused' && e.protected).length, 0);
  assert.equal(events.filter((e) => e.type === 'tests.handed_over').length, 3, 'two visits of the route, then the third hand-over exhausts it');
  assert.ok(events.some((e) => e.type === 'log' && /max_visits \(2\) reached at resolve_merge->resolve_merge/.test(e.message || '')));
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(rebaseInProgress(repo), false, 'the rebase was aborted when the step was left');
  // #501: the engine's `git rebase --abort` checks the file out with the machine's core.autocrlf (CRLF on Windows)
  assert.equal(fs.readFileSync(path.join(repo, FEATURE), 'utf8').replace(/\r\n/g, '\n'), BASE + BRANCH_SIDE, 'the branch is back on its last commit');
});

// #252: one delegation per conflicted commit: `visits_per` counts the route's visits per commit the
// rebase replays (`rebase_commit`, set by the engine in the answer of a turn that ends mid-rebase)
test('#252 transitions: visits_per counts max_visits per value of its template', { timeout: 30000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visits-per-252-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, [
    'orchestrator: { provider: claude, model: m }',
    'providers:',
    '  claude: { type: claude-code, command: claude }',
    'agents:',
    '  a: { provider: claude, model: m, session: ephemeral }',
    'steps:',
    '  - id: s',
    '    agent: a',
    '    prompt: "go"',
    '    output_schema: { type: object, required: [commit], properties: { commit: { type: string } } }',
    '    transitions:',
    '      - when: "output.commit != \'done\'"',
    '        goto: s',
    '        max_visits: 2',
    '        visits_per: "{{ output.commit }}"',
    '        on_exhausted: end',
    '        status: failed',
    '      - { when: "true", goto: end }',
    '',
  ].join('\n'));
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [] });
  // three commits, each conflicted twice (two visits of the route each), then done
  const answers = ['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'done'];
  let n = 0;
  run.sendToAgent = async () => ({ text: '```json\n' + JSON.stringify({ commit: answers[n++] }) + '\n```' });
  const events = [];
  run.on('event', (e) => events.push(e));
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(n, answers.length, 'every commit got its own two visits');
});

// ---- workflows/feature.yaml: a real test change goes to the test writer --------------

const AI_DEV = path.join(root, 'workflows', 'feature.yaml');

test('ai-development: resolve_merge routes a test conflict that needs new lines to the test writer, with the conflict', () => {
  const wf = loadWorkflow(AI_DEV);
  const step = (id) => wf.steps.find((s) => s.id === id);
  const resolve = step('resolve_merge');
  // either a delegate to the test writer, or a goto to a step the test writer runs
  const routes = (resolve.transitions || []).flatMap((tr) => {
    const out = [];
    if (tr.delegate && tr.delegate.agent === 'test_writer') out.push(String(tr.delegate.prompt || ''));
    for (const target of [tr.goto, tr.on_exhausted]) {
      const s = target && step(target);
      if (s && s.agent === 'test_writer') out.push(String(s.prompt || ''));
    }
    return out;
  });
  assert.ok(routes.length >= 1, 'a transition of resolve_merge leads to the test writer');
  assert.ok(routes.some((p) => /conflict/i.test(p)), 'the test writer gets the conflict');
});

test('#252 ai-development: resolve_merge hands test conflicts over by itself, one route budget per replayed commit', () => {
  const wf = loadWorkflow(AI_DEV);
  const resolve = wf.steps.find((s) => s.id === 'resolve_merge');
  const route = resolve.transitions.find((tr) => /output\.test_conflict/.test(String(tr.when)));
  assert.equal(route.delegate.agent, 'test_writer');
  assert.match(String(route.visits_per), /output\.rebase_commit/);
  assert.ok(resolve.output_schema.properties.rebase_commit, 'the answer carries the replayed commit');
  assert.match(route.delegate.prompt, /tag line/, 'a shared scenario keeps the tags of both issues on one line');
});

test('ai-development: the developer still never writes tests in resolve_merge (protect_files stays on the developer)', () => {
  const wf = loadWorkflow(AI_DEV);
  const resolve = wf.steps.find((s) => s.id === 'resolve_merge');
  assert.equal(resolve.agent, 'developer');
  assert.ok(wf.agents.developer.protect_files, 'the developer keeps its protect_files');
});

// ---- packages/engine/engine/run/supervision.js: the supervisor's gate is not a dead end ------------------------------

const SUP_WF = `
apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-supervisor-380 }
orchestrator:
  provider: claude
  model: m
  supervisor: { enabled: true, max_interventions: 2 }
providers:
  claude: { type: claude-code, command: claude }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: check
    agent: a
    prompt: "check"
    output_schema:
      type: object
      required: [verdict]
      properties: { verdict: { type: string, enum: [pass, issues] } }
    transitions:
      - { when: "true", goto: after }
  - id: after
    agent: a
    prompt: "after"
`;

// `check` never answers valid json; the supervisor answers `decision` once.
function supervisedRun(t, decision) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sup-380-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, SUP_WF);
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs') });
  let asked = 0;
  run.sendToAgent = async (agent, prompt) => {
    if (agent === 'supervisor') {
      asked++;
      const d = asked === 1 ? decision : { explanation: 'give up', action: 'fail' };
      return { text: '```json\n' + JSON.stringify(d) + '\n```' };
    }
    if (prompt.includes('after')) return { text: 'done' };
    return { text: 'no json' };
  };
  return run;
}

test('supervisor: the failure decision can say that a retry would fail the same way', () => {
  assert.equal(supervisor.DECISION_SCHEMA.properties.retry_would_fail?.type, 'boolean');
});

test('supervisor gate: when a retry would fail the same way, the gate offers the supervisor\'s way forward instead of Retry, and waits for the person', { timeout: 30000 }, async (t) => {
  const run = supervisedRun(t, {
    explanation: 'The prompt and the guard contradict each other: a retry would fail the same way.',
    action: 'ask_human', retry_would_fail: true, goto: 'after',
  });
  const events = [];
  let gate = null;
  run.on('event', (e) => {
    events.push(e);
    if (e.type === 'approval.requested' && !gate) {
      gate = { id: e.approval_id, choices: (e.choices || []).map((c) => ({ id: c.id, label: String(c.label || '') })), at: events.length };
      const forward = gate.choices.find((c) => c.id !== 'stop' && c.id !== 'retry');
      setImmediate(() => run.resolveApproval(e.approval_id, forward ? forward.id : 'stop'));
    }
  });
  await run.start();
  assert.ok(gate, 'the supervisor asks the person');
  const ids = gate.choices.map((c) => c.id);
  assert.equal(ids.includes('retry'), false, `no blind Retry: ${ids.join(', ')}`);
  assert.ok(ids.includes('stop'), 'stopping stays possible');
  const forward = gate.choices.find((c) => c.id !== 'stop');
  assert.ok(forward, 'a way forward is offered');
  assert.match(forward.label, /after/, 'the way forward names the step it resumes from');
  // nobody but the person answered the gate: no step started between the question and the answer
  const answeredAt = events.findIndex((e) => e.type === 'approval.resolved');
  assert.ok(answeredAt >= gate.at, 'the gate is answered after it was asked');
  const finished = events.find((e) => e.type === 'workflow.finished');
  assert.equal(finished.status, 'success', finished.error);
  assert.ok(events.some((e) => e.type === 'step.started' && e.step_id === 'after'), 'the run resumed from the step the supervisor named');
  assert.equal(events.filter((e) => e.type === 'step.started' && e.step_id === 'check').length, 1, 'the failing step was not retried');
});

test('supervisor gate: without retry_would_fail, Retry is still offered (control)', { timeout: 30000 }, async (t) => {
  const run = supervisedRun(t, { explanation: 'Needs a person.', action: 'ask_human' });
  let ids = null;
  run.on('event', (e) => {
    if (e.type === 'approval.requested' && !ids) {
      ids = (e.choices || []).map((c) => c.id);
      setImmediate(() => run.resolveApproval(e.approval_id, 'stop'));
    }
  });
  await run.start();
  assert.deepEqual(ids, ['retry', 'stop']);
});

// ---- packages/engine/domains/po/product-owner.js: placement warns about shared test files -----------------------------------

const LONG = ' It needs a few changes in the module, described here in enough words to be implemented without guessing anything.';
// Two to-do issues of different areas (two groups) that both add scenarios to the same feature file.
const SHARED_FEATURE = {
  projectId: 'demo',
  issues: [
    { number: 1, state: 'open', title: 'Show the plan in Architecture', labels: [{ name: 'area:architecture' }], body: `Add scenarios to fronts/analyser/features/architecture.feature for the plan view.${LONG}` },
    { number: 2, state: 'open', title: 'Filter the Architecture tab', labels: [{ name: 'area:filters' }], body: `Add scenarios to fronts/analyser/features/architecture.feature for the filter.${LONG}` },
  ],
};
const SPEED = 1; // every group of a stage runs at once
test('placement: two groups of one stage adding scenarios to the same feature file are flagged as a conflict naming that file', () => {
  // no conflict map: the feature file is not a hot file, it is flagged because both items add to it
  const answer = productOwner.mockAnswer({ data: SHARED_FEATURE, calibration: SPEED });
  const conflict = (answer.conflicts || []).find((c) => [...c.issues].sort().join(',') === '1,2');
  assert.ok(conflict, 'a conflict between #1 and #2');
  assert.ok(conflict.files.includes('fronts/analyser/features/architecture.feature'), `files: ${conflict.files}`);
});

test('the backlog-product-owner skill flags items of one stage that add scenarios to the same feature file', () => {
  const text = fs.readFileSync(path.join(root, 'skills', 'backlog-product-owner', 'SKILL.md'), 'utf8');
  assert.match(text, /\.feature\b/);
  assert.match(text, /scenarios?/i);
});
