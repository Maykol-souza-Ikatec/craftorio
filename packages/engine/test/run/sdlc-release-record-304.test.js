// #304 (phase 3 of #259 / #302): the release recorded in the project's documents location. sdlc-release.yaml writes
// deploy.md where the documents live (a separate documents repository, e.g. craftorio-docs/intents/<item>/, or the
// local folder; docs/work/<item>/ in the project's own repository as today), and the initiative (the item's lead
// file intent.md, whose front matter lists its `issues:`) moves to `stage: released` with `release: <version>` when
// the release that contains its last issue ships. Acceptance tests written before the code.
//
// The interface these tests assume:
// - sdlc-release.yaml declares the docs inputs sdlc-record.yaml has (docs_repo, docs_folder, docs_branch, filled at
//   the run's start from the project, docs-location.js docsRunInputs); its worktree is
//   `{{ inputs.docs_repo or inputs.project_path }}`; the recorder's prompts name `<docs_folder>/<item>/deploy.md`;
//   one of its steps sets the initiative released: a machine step `type: record_release`, or the recorder's prompt
//   naming `stage: released` and `release:`.
// - record-docs-step.js recordRelease(repoDir, { item, version, issues, folder?, branch?, date? }) →
//   { status: 'recorded' | 'skipped' | 'invalid', commit, files }: intent.md (and intent.pt-BR.md) of the item get
//   `stage: released` and `release: <version>` when every issue the front matter lists is in `issues` or its
//   Progress row is done and only `issues` leave none pending (the release contains its last issue); else nothing
//   changes. One commit, DocModel's lint first (as recordStage). A Progress row counts as an issue shipped only
//   when it is done and names the issue in its Step cell (the first column), never in another cell.
// - WorkflowRun runRecordReleaseStep(step) (run/record-release-step.js): version and issues from `from`'s output (default `record`),
//   status `skipped` in a simulated run (nothing written), `invalid` when the released intent fails DocModel's lint.
// - the approval gate's message shows the release step's result (steps.release.output.message).
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');
const { loadWorkflow, render } = require('../../engine/workflow');

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'sdlc-release.yaml');
const loadRecord = () => require('../../engine/record-docs-step');

const ITEM = '2026-12-03-demo';
const ctx = (inputs = {}) => ({
  inputs: { project_path: '/x/app', base_branch: 'main', item: ITEM, docs_repo: '', docs_folder: 'docs/work', docs_branch: '', ...inputs },
  worktree_dir: '/wt', run_id: 'run-304',
});
const APART = { docs_repo: '/x/docs', docs_folder: 'intents', docs_branch: 'main' };
const recorderPrompts = (wf) => [wf.agents.recorder.system_prompt, ...wf.steps.filter((s) => s.agent === 'recorder').map((s) => s.prompt)];

// ---- the workflow definition -------------------------------------------------------------------------

test('#304 sdlc-release declares the documents location inputs (docs_repo, docs_folder, docs_branch)', () => {
  const wf = loadWorkflow(WORKFLOW);
  assert.deepEqual(['docs_repo', 'docs_folder', 'docs_branch'].map((k) => !!wf.inputs?.[k]), [true, true, true]);
});

test('#304 sdlc-release works in the documents repository when the documents live apart', () => {
  const wf = loadWorkflow(WORKFLOW);
  assert.equal(render(wf.orchestrator.worktree.repo, ctx(APART)), '/x/docs');
});

test('#304 sdlc-release still works in the project\'s own repository without a documents location', () => {
  const wf = loadWorkflow(WORKFLOW);
  assert.equal(render(wf.orchestrator.worktree.repo, ctx()), '/x/app');
});

test('#304 sdlc-release\'s record step writes deploy.md in the documents folder', () => {
  const wf = loadWorkflow(WORKFLOW);
  const record = wf.steps.find((s) => s.id === 'record');
  assert.match(render(record.prompt, ctx(APART)), /intents\/2026-12-03-demo\/deploy\.md/);
});

test('#304 sdlc-release\'s recorder never names docs/work when the documents live apart', () => {
  const wf = loadWorkflow(WORKFLOW);
  const texts = recorderPrompts(wf).map((p) => render(p, ctx(APART)));
  assert.deepEqual(texts.map((s) => s.includes('docs/work/')), texts.map(() => false));
});

test('#304 sdlc-release\'s deploy.md stays docs/work/<item>/deploy.md in the project\'s own repository (existing behaviour)', () => {
  const wf = loadWorkflow(WORKFLOW);
  const record = wf.steps.find((s) => s.id === 'record');
  assert.match(render(record.prompt, ctx()), /docs\/work\/2026-12-03-demo\/deploy\.md/);
});

test('#304 sdlc-release has a step that moves the initiative to stage: released with its release', () => {
  const wf = loadWorkflow(WORKFLOW);
  const marks = wf.steps.some((s) => s.type === 'record_release'
    || (s.agent && /stage: released/.test(String(s.prompt)) && /release:/.test(String(s.prompt).replace(/stage: released/g, ''))));
  assert.equal(marks, true);
});

// ---- the initiative's stage (recordRelease) ------------------------------------------------------------

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;

function intent(issues, { pt = false } = {}) {
  const heads = pt
    ? ['# Intenção: Demo', '## Problema', '## Resultado proposto', '## Usuários e sistemas afetados', '## Restrições', '## Perguntas em aberto']
    : ['# Intent: Demo', '## Problem', '## Proposed outcome', '## Affected users and systems', '## Constraints', '## Open questions'];
  return `${fm({ item: ITEM, stage: 'building', status: 'accepted', date: '2026-12-03', issues, ...(pt ? { source: 'intent.md' } : { translation: 'intent.pt-BR.md' }) })}
${heads[0]}

${heads.slice(1).map((h) => `${h}\n\nText.\n`).join('\n')}`;
}

// the documents repository: intents/<ITEM>/intent.md (EN + pt-BR) listing issues #11 and #12
function docsRepo(t) {
  const at = (f) => `intents/${ITEM}/${f}`;
  const r = makeRepo(t, { [at('intent.md')]: intent('[o/r#11, o/r#12]'), [at('intent.pt-BR.md')]: intent('[o/r#11, o/r#12]', { pt: true }) });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}
const front = (r, file) => DocModel.frontMatter(fs.readFileSync(path.join(r.dir, 'intents', ITEM, file), 'utf8'));
const ISSUE = (n) => ({ number: n, url: `https://github.com/o/r/issues/${n}` });

test('#304 recordRelease: the release with the initiative\'s last issue sets stage: released', async (t) => {
  const r = docsRepo(t);
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11), ISSUE(12)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  assert.equal(String(front(r, 'intent.md').stage), 'released');
});

test('#304 recordRelease: the released initiative records the release\'s version', async (t) => {
  const r = docsRepo(t);
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11), ISSUE(12)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  assert.equal(String(front(r, 'intent.md').release).replace(/^["']|["']$/g, ''), '1.4.0');
});

test('#304 recordRelease: the translation intent.pt-BR.md follows', async (t) => {
  const r = docsRepo(t);
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11), ISSUE(12)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  const pt = front(r, 'intent.pt-BR.md');
  assert.deepEqual([String(pt.stage), String(pt.release).replace(/^["']|["']$/g, '')], ['released', '1.4.0']);
});

test('#304 recordRelease: a release without the initiative\'s last issue leaves its stage unchanged', async (t) => {
  const r = docsRepo(t);
  const before = r.head();
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  const f = front(r, 'intent.md');
  assert.deepEqual([String(f.stage), f.release ?? null, r.git('rev-list', '--count', `${before}..HEAD`)], ['building', null, '0']);
});

test('#304 recordRelease: the release is one commit in the documents repository', async (t) => {
  const r = docsRepo(t);
  const before = r.head();
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11), ISSUE(12)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  const files = r.git('show', '--name-only', '--format=', 'HEAD').split('\n').map((s) => s.trim()).filter(Boolean).sort();
  assert.deepEqual([r.git('rev-list', '--count', `${before}..HEAD`), files.includes(`intents/${ITEM}/intent.md`)], ['1', true]);
});

// ---- an issue shipped earlier: the plan's Progress (review of #304) ---------------------------------------

// plan.md with a Progress table (Step | Status | Run | Commit / PR), committed in the documents repository
function withPlan(r, rows) {
  const table = rows.map(([step, status, run, commit]) => `| ${step} | ${status} | ${run} | ${commit} |`).join('\n');
  fs.writeFileSync(path.join(r.dir, 'intents', ITEM, 'plan.md'), `${fm({ item: ITEM, stage: 'plan', status: 'accepted', date: '2026-12-03' })}
# Plan: Demo

## Progress

| Step | Status | Run | Commit / PR |
|---|---|---|---|
${table}
`);
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'plan');
}

test('#304 recordRelease: an issue outside the release whose Progress row is done counts as shipped', async (t) => {
  const r = docsRepo(t);
  withPlan(r, [['1. #12 the importer', 'done', 'cb-run-1', 'abc1234']]);
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  assert.equal(String(front(r, 'intent.md').stage), 'released');
});

test('#304 recordRelease: a done row that cites the issue only outside its Step cell does not ship it', async (t) => {
  const r = docsRepo(t);
  // #12 appears only in the Commit / PR cell of a done row about another step: #12 is still to ship
  withPlan(r, [['1. #11 the reader', 'done', 'cb-run-1', 'abc1234 (see #12)']]);
  const before = r.head();
  const { recordRelease } = loadRecord();
  assert.equal(typeof recordRelease, 'function', 'record-docs-step.js exports recordRelease');
  await recordRelease(r.dir, { item: ITEM, version: '1.4.0', issues: [ISSUE(11)], folder: 'intents', branch: 'sdlc-release/demo-run-304' });
  assert.deepEqual([String(front(r, 'intent.md').stage), r.git('rev-list', '--count', `${before}..HEAD`)], ['building', '0']);
});

// ---- the machine step `type: record_release` (runRecordReleaseStep) ---------------------------------------

function releaseRun(r, { simulated = false, recordOutput = {} } = {}) {
  const machineActions = require('../../engine/machine-actions');
  // WorkflowRun.prototype, whichever run module owns the step (#250: one owner per name).
  const { WorkflowRun } = require('../../engine/workflow');
  const methods = WorkflowRun.prototype;
  assert.equal(typeof methods.runRecordReleaseStep, 'function', 'WorkflowRun has runRecordReleaseStep');
  const events = [];
  const run = Object.assign(Object.create(methods), {
    runId: 'run-304', mock: simulated, machine: simulated ? machineActions.simulated() : machineActions.real(),
    worktree: { repo: r.dir, base: 'main' },
    ctx: { worktree_dir: r.dir, inputs: { item: ITEM, docs_folder: 'intents' }, steps: { record: { output: { summary: 'Recorded.', file: `intents/${ITEM}/deploy.md`, ...recordOutput } } } },
    emitEvent: (type, ev) => events.push({ type, ...ev }),
  });
  return { run, events, step: (s = {}) => methods.runRecordReleaseStep.call(run, { id: 'release', type: 'record_release', from: 'record', ...s }) };
}

test('#304 the record_release step takes the version and the issues from the record step\'s output', async (t) => {
  const r = docsRepo(t);
  const { step } = releaseRun(r, { recordOutput: { version: '1.4.0', issues: [11, 12] } });
  const out = await step();
  const f = front(r, 'intent.md');
  assert.deepEqual([out.status, String(f.stage), String(f.release).replace(/^["']|["']$/g, '')], ['recorded', 'released', '1.4.0']);
});

test('#304 the record_release step writes nothing in a simulated run', async (t) => {
  const r = docsRepo(t);
  const before = r.head();
  const { step } = releaseRun(r, { simulated: true, recordOutput: { version: '1.4.0', issues: [11, 12] } });
  const out = await step();
  assert.deepEqual([out.status, String(front(r, 'intent.md').stage), r.git('rev-list', '--count', `${before}..HEAD`)], ['skipped', 'building', '0']);
});

test('#304 the record_release step answers invalid when the released intent fails DocModel\'s lint, nothing written', async (t) => {
  // an intent without its required sections: marking it released would commit a document the lint refuses
  const r = makeRepo(t, { [`intents/${ITEM}/intent.md`]: `${fm({ item: ITEM, stage: 'building', status: 'accepted', date: '2026-12-03', issues: '[o/r#11]' })}\n# Intent: Demo\n` });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  const before = r.head();
  const { step } = releaseRun(r, { recordOutput: { version: '1.4.0', issues: [11] } });
  const out = await step();
  assert.deepEqual([out.status, r.git('rev-list', '--count', `${before}..HEAD`)], ['invalid', '0']);
});

// ---- after the accept: the separate documents repository pushed only with docs_push yes ------------------------

test('#304 sdlc-release pushes the documents after the local merge, only with docs_push yes, and never fails the run there', () => {
  const wf = loadWorkflow(WORKFLOW);
  const gate = wf.steps.find((s) => s.type === 'human_approval');
  const push = wf.steps.find((s) => s.type === 'push_docs');
  const approved = (gate?.transitions || []).find((tr) => tr.when === 'approved');
  assert.deepEqual([wf.inputs?.docs_push?.default, wf.inputs?.docs_push?.enum, !!push, approved?.merge, approved?.goto === push?.id],
    ['no', ['yes', 'no'], true, 'local', true]);
  assert.deepEqual([render(String(push.push), ctx({ docs_push: 'yes' })), render(String(push.push), ctx({ docs_push: 'no' }))], ['yes', 'no']);
  assert.deepEqual((push.transitions || []).map((tr) => tr.goto), ['end']);
  assert.deepEqual((push.transitions || []).filter((tr) => tr.status === 'failed'), []);
});

// ---- the gate shows the release step's result -------------------------------------------------------------

test('#304 sdlc-release\'s approval gate shows the result of the release step', () => {
  const wf = loadWorkflow(WORKFLOW);
  const gate = wf.steps.find((s) => s.type === 'human_approval');
  const MESSAGE = `${ITEM} is released in 1.4.0: 2 file(s).`;
  const shown = render(String(gate.message || ''), { ...ctx(), steps: {
    record: { output: { summary: 'Recorded the deploy.', file: `docs/work/${ITEM}/deploy.md`, files: [`docs/work/${ITEM}/deploy.md`] } },
    release: { output: { kind: 'record_release', status: 'recorded', version: '1.4.0', message: MESSAGE } },
  } });
  assert.equal(shown.includes(MESSAGE), true, shown);
});
