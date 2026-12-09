// #237: a `type: screenshots` step with `derive_views: true` captures the screens of the changed
// views/<view>/ folders when its `from` step listed none, and logs `from`'s no_screens_reason; the
// loader accepts `derive_views` only as a boolean on a screenshots step.
// Seams: WorkflowRun#runScreenshots with the machine's capture stubbed (nothing spawned), and
// loadWorkflow on a workflow file in a temp folder.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun, loadWorkflow } = require('../../engine/workflow');

// a run state whose capture records the entries it receives (as child-env-470.test.js does)
function stepState(t, develop, inputs = { ui_folders: ['fronts/'] }) {
  const runDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'derive-views-237-')), 'runs', 'run-237');
  fs.mkdirSync(path.join(runDir, 'logs'), { recursive: true });
  t.after(() => fs.rmSync(path.dirname(path.dirname(runDir)), { recursive: true, force: true, maxRetries: 3 }));
  const events = [];
  const captured = [];
  const state = Object.create(WorkflowRun.prototype);
  Object.assign(state, {
    mock: false, mockSequences: {}, runDir, runId: 'run-237', worktree: null, abort: new AbortController(), wf: {},
    machine: { simulated: false, captureScreenshots: async (opts) => { captured.push(opts.entries); return { status: 'skipped', screenshots: [], reason: 'stub' }; } },
    ctx: { worktree_dir: os.tmpdir(), inputs, steps: { dev: { output: develop } } },
    watchMemory: () => ({ stop() {} }), emitEvent: (type, data) => events.push({ type, ...data }),
  });
  return { state, events, captured };
}
const SHOTS = { id: 'shots', type: 'screenshots', from: 'dev' };
const views = (entries) => (entries || []).map((e) => e.args[e.args.indexOf('--view') + 1]).sort();
const logs = (events) => events.filter((e) => e.type === 'log').map((e) => String(e.message));

test('#237 runScreenshots: with derive_views, no screen listed and files in views folders, the derived screens reach the capture', async (t) => {
  const { state, captured } = stepState(t, { screenshots: [], files_changed: ['fronts/build/views/run/run.js', 'fronts/build/views/run/run.css', 'fronts/plan/views/board/board.js', 'packages/engine/engine/workflow.js'] });
  await state.runScreenshots({ ...SHOTS, derive_views: true }, { visits: 1 });
  assert.equal(captured.length, 1);
  assert.deepEqual(views(captured[0]), ['board', 'run'], 'one screen per changed view, no duplicate');
});

test('#237 runScreenshots: without derive_views, an empty list stays empty (nothing derived)', async (t) => {
  const { state, captured } = stepState(t, { screenshots: [], files_changed: ['fronts/build/views/run/run.js'] });
  await state.runScreenshots(SHOTS, { visits: 1 });
  assert.equal(captured.length, 1);
  assert.equal((captured[0] || []).length, 0);
});

test('#237 runScreenshots: screens listed by develop are captured as listed, none derived', async (t) => {
  const listed = [{ name: '237-backlog-default', caption: 'c', args: ['--view', 'backlog'] }];
  const { state, captured } = stepState(t, { screenshots: listed, files_changed: ['fronts/build/views/run/run.js'] });
  await state.runScreenshots({ ...SHOTS, derive_views: true }, { visits: 1 });
  assert.deepEqual(views(captured[0]), ['backlog']);
});

test('#237 runScreenshots: develop\'s no_screens_reason goes to the run log; a blank one does not', async (t) => {
  const reason = 'Only a data-testid was added: nothing a person sees changes.';
  const a = stepState(t, { screenshots: [], files_changed: ['packages/ui-kit/helpers.js'], no_screens_reason: `  ${reason} ` });
  await a.state.runScreenshots({ ...SHOTS, derive_views: true }, { visits: 1 });
  assert.ok(logs(a.events).some((m) => m.includes('shots') && m.includes(reason)), logs(a.events).join('\n'));
  const b = stepState(t, { screenshots: [], files_changed: ['packages/ui-kit/helpers.js'], no_screens_reason: '   ' });
  await b.state.runScreenshots({ ...SHOTS, derive_views: true }, { visits: 1 });
  assert.equal(logs(b.events).some((m) => /no screens:/.test(m)), false);
});

// ---- the loader ---------------------------------------------------------------------------------
function workflowWith(t, shotsExtra, otherExtra = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'derive-views-wf-237-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, [
    'agents:', '  dev:', '    provider: mock',
    'steps:',
    '  - id: build', '    agent: dev', '    prompt: Build it.', otherExtra, '    transitions:', '      - goto: shots',
    '  - id: shots', '    type: screenshots', '    from: build', shotsExtra, '    transitions:', '      - goto: gate',
    '  - id: gate', '    type: human_approval', '    transitions:', '      - when: approved', '        goto: end',
    '',
  ].filter((l) => l !== '').join('\n'));
  return file;
}

test('#237 loader: derive_views true or false on a screenshots step loads', (t) => {
  assert.equal(loadWorkflow(workflowWith(t, '    derive_views: true')).steps.find((s) => s.id === 'shots').derive_views, true);
  assert.equal(loadWorkflow(workflowWith(t, '    derive_views: false')).steps.find((s) => s.id === 'shots').derive_views, false);
});

test('#237 loader: a derive_views that is not a boolean is refused', (t) => {
  assert.throws(() => loadWorkflow(workflowWith(t, '    derive_views: "yes"')), /derive_views must be true or false/);
  assert.throws(() => loadWorkflow(workflowWith(t, '    derive_views: 1')), /derive_views must be true or false/);
});

test('#237 loader: derive_views on a step that is not a screenshots step is refused', (t) => {
  assert.throws(() => loadWorkflow(workflowWith(t, '', '    derive_views: true')), /derive_views/);
});
