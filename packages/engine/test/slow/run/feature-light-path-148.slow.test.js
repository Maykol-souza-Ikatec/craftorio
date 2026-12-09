// #148: Feature (in Local and in Remote mode) takes a light path for a small issue
// without screens. An issue of complexity 1 or 2 whose change touches no UI folder skips warm_up,
// developer_screenshots, build and evidence, and keeps the tests, the rule check, the secret scan,
// the review, the suite and verify_change. The run says at its start which path it takes and why;
// a change that turns out to touch a UI folder goes back to the full path. The `route` input
// (full | light | auto, auto by default) lets the owner force either; the issue's complexity comes
// in the `complexity` input (the backlog's complexity:n label). Whole simulated runs, one per case.
// #306: the repository's own local and remote hero copies (.craftorio/workflows/) are gone; their light-path
// cases run the bundled Feature workflow in the mode each hero became.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
const { root, runSoftwareDevelopment } = require('../../engine-helpers');
const { simInputs } = require('../../helpers/sim-inputs');

const SKIPPED_ON_LIGHT = ['warm_up', 'developer_screenshots', 'build', 'evidence'];
const KEPT_ON_LIGHT = ['rule_check', 'secret_scan', 'code_review', 'suite', 'verify_change'];
const DOCS_CHANGE = { files_changed: [['docs/guide.md']] };
const RENDERER_CHANGE = { files_changed: [['packages/ui-kit/start-drawer.js']] };
const UI_FOLDERS = ['packages/ui-kit', 'fronts'];

const started = (events) => events.filter((e) => e.type === 'step.started').map((e) => e.step_id);
const logs = (events) => events.filter((e) => e.type === 'log').map((e) => String(e.message || ''));
const pathNotice = (events, re) => logs(events).find((m) => re.test(m));

function assertLight(events, finished) {
  assert.equal(finished && finished.status, 'success', finished && finished.error);
  const visited = started(events);
  for (const id of SKIPPED_ON_LIGHT) assert.ok(!visited.includes(id), `light path visited ${id}: ${visited.join(' ')}`);
  for (const id of KEPT_ON_LIGHT) assert.ok(visited.includes(id), `light path skipped ${id}: ${visited.join(' ')}`);
}

async function runMode(mode, inputs, mockSequences) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-'));
  const run = new WorkflowRun({
    file: path.join(root, 'workflows', 'feature.yaml'),
    inputs: simInputs({ task: 'Engine test', repo_path: root, mode, ...inputs }),
    mock: true, runsDir, mockSequences,
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, ev.choices ? ev.choices[0].id : true));
  });
  await run.start();
  fs.rmSync(runsDir, { recursive: true, force: true });
  return { events, finished: events.find((e) => e.type === 'workflow.finished') };
}

test('#148 a complexity-1 docs issue takes the light path: warm-up, screenshots, build and evidence are skipped, the checks, review, suite and verification stay', { timeout: 180000 }, async () => {
  const { events, finished } = await runSoftwareDevelopment({
    inputs: { complexity: 1, ui_folders: UI_FOLDERS, screenshots: 'changed' },
    mockSequences: { verdict: ['approved'], ...DOCS_CHANGE },
  });
  assertLight(events, finished);
});

test('#148 the run says at its start that it takes the light path and why (the complexity)', { timeout: 180000 }, async () => {
  const { events } = await runSoftwareDevelopment({
    inputs: { complexity: 1, ui_folders: UI_FOLDERS },
    mockSequences: { verdict: ['approved'], ...DOCS_CHANGE },
  });
  const notice = pathNotice(events, /light path/i);
  assert.ok(notice, `no light path notice in the run's log: ${logs(events).join(' | ')}`);
  assert.match(notice, /complexity/i);
  // said at the start: before the first developer turn
  const noticeAt = events.findIndex((e) => e.type === 'log' && e.message === notice);
  const developAt = events.findIndex((e) => e.type === 'step.started' && e.step_id === 'develop');
  assert.ok(developAt === -1 || noticeAt < developAt, 'the light path notice comes before develop');
});

test('#148 a complexity-2 change touching a renderer file goes back to the full path: build and evidence run', { timeout: 180000 }, async () => {
  const { events, finished } = await runSoftwareDevelopment({
    inputs: { complexity: 2, ui_folders: UI_FOLDERS, screenshots: 'changed' },
    mockSequences: { verdict: ['approved'], ...RENDERER_CHANGE },
  });
  assert.equal(finished && finished.status, 'success', finished && finished.error);
  const visited = started(events);
  for (const id of ['build', 'evidence', 'developer_screenshots', 'verify_change']) assert.ok(visited.includes(id), `full path skipped ${id}: ${visited.join(' ')}`);
  assert.ok(pathNotice(events, /full path/i), `no full path notice in the run's log: ${logs(events).join(' | ')}`);
});

test('#148 route: full forces the full path on a complexity-1 docs issue', { timeout: 180000 }, async () => {
  const { events, finished } = await runSoftwareDevelopment({
    inputs: { route: 'full', complexity: 1, ui_folders: UI_FOLDERS },
    mockSequences: { verdict: ['approved'], ...DOCS_CHANGE },
  });
  assert.equal(finished && finished.status, 'success', finished && finished.error);
  const visited = started(events);
  for (const id of ['warm_up', 'build', 'evidence']) assert.ok(visited.includes(id), `route full skipped ${id}: ${visited.join(' ')}`);
  assert.equal(pathNotice(events, /light path/i), undefined);
});

test('#148 route: light forces the light path on an issue above complexity 2', { timeout: 180000 }, async () => {
  const { events, finished } = await runSoftwareDevelopment({
    inputs: { route: 'light', complexity: 4, ui_folders: UI_FOLDERS },
    mockSequences: { verdict: ['approved'], ...DOCS_CHANGE },
  });
  assertLight(events, finished);
});

test('#148 auto with no known complexity keeps the full path', { timeout: 180000 }, async () => {
  const { events, finished } = await runSoftwareDevelopment({
    inputs: { route: 'auto', ui_folders: UI_FOLDERS },
    mockSequences: { verdict: ['approved'], ...DOCS_CHANGE },
  });
  assert.equal(finished && finished.status, 'success', finished && finished.error);
  const visited = started(events);
  for (const id of ['warm_up', 'build', 'evidence']) assert.ok(visited.includes(id), `unknown complexity skipped ${id}: ${visited.join(' ')}`);
});

for (const mode of ['local', 'remote']) {
  test(`#148 feature.yaml in ${mode} mode: a complexity-1 docs issue takes the light path too`, { timeout: 180000 }, async () => {
    const { events, finished } = await runMode(mode, { complexity: 1, ui_folders: UI_FOLDERS }, { verdict: ['approved'], ...DOCS_CHANGE });
    assertLight(events, finished);
    assert.ok(pathNotice(events, /light path/i), `no light path notice in the run's log: ${logs(events).join(' | ')}`);
  });
}
