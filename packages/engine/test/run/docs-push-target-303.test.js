// #303: what sdlc-test pushes after its Test stage record in a separate documents repository. pushTarget
// (packages/engine/engine/docs-push.js) picks the repository, branch and files a push_docs step pushes; sdlc-test's
// record_passed / record_failed go to their push step with docs_repo and merge locally without it; and the commit
// the stage record makes is the one the push sends, whichever branch the documents checkout is on.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const { pushTarget } = require('../../engine/docs-push');
const { loadWorkflow, evalExpr, WorkflowRun } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const ITEM = '2026-12-03-demo';
const STAGE_OUT = { kind: 'record_docs', status: 'recorded', status_set: 'passed', files: [`intents/${ITEM}/test.md`, `intents/${ITEM}/test.pt-BR.md`] };

// ---- pushTarget -------------------------------------------------------------------------------------------

test('#303 pushTarget: a stage record (sdlc-test) pushes the documents repository\'s docs_branch with the record\'s files', () => {
  const out = pushTarget({ recorded: STAGE_OUT, inputs: { docs_repo: '/x/docs', docs_branch: 'trunk' }, worktree: { repo: '/x/app', base: 'main' }, localMerge: null });
  assert.deepEqual(out, { repo: '/x/docs', base: 'trunk', files: STAGE_OUT.files });
});

test('#303 pushTarget: a stage record with no docs_branch pushes main', () => {
  const out = pushTarget({ recorded: STAGE_OUT, inputs: { docs_repo: '/x/docs', docs_branch: '' }, worktree: { repo: '/x/app', base: 'develop' } });
  assert.deepEqual([out.repo, out.base], ['/x/docs', 'main']);
});

test('#303 pushTarget: a stage record that wrote no file pushes nothing', () => {
  const out = pushTarget({ recorded: { ...STAGE_OUT, files: [] }, inputs: { docs_repo: '/x/docs', docs_branch: 'main' } });
  assert.deepEqual([typeof out.skip, out.repo], ['string', undefined]);
});

test('#303 pushTarget: without docs_repo nothing is pushed (the product is never pushed), even after a stage record', () => {
  const out = pushTarget({ recorded: STAGE_OUT, inputs: { docs_repo: '', docs_branch: 'main' }, worktree: { repo: '/x/app', base: 'main' }, localMerge: { commit: 'abc' } });
  assert.deepEqual([typeof out.skip, out.repo], ['string', undefined]);
});

// guards: sdlc-record's push (its worktree is the documents checkout, merged locally) is unchanged
test('#303 pushTarget: sdlc-record\'s record (no status_set) pushes the worktree\'s base after the local merge, nothing without it', () => {
  const recorded = { kind: 'record_docs', status: 'recorded', files: [`intents/${ITEM}/plan.md`] };
  const inputs = { docs_repo: '/x/docs', docs_branch: 'main' };
  const merged = pushTarget({ recorded, inputs, worktree: { repo: '/x/docs', base: 'main' }, localMerge: { commit: 'abc' } });
  const notMerged = pushTarget({ recorded, inputs, worktree: { repo: '/x/docs', base: 'main' }, localMerge: null });
  assert.deepEqual([merged, typeof notMerged.skip], [{ repo: '/x/docs', base: 'main', files: recorded.files }, 'string']);
});

// ---- sdlc-test's routes after the record ------------------------------------------------------------------

const wf = () => loadWorkflow(path.join(root, 'workflows', 'sdlc-test.yaml'));
function route(id, inputs) {
  const step = wf().steps.find((s) => s.id === id);
  const tr = step.transitions.find((x) => x.when === undefined || evalExpr(x.when, { inputs, output: { status: 'recorded' }, steps: {}, vars: {} }));
  return tr ? [tr.goto, tr.merge || ''] : null;
}

test('#303 sdlc-test: with a documents repository record_passed / record_failed go to their push step, no local merge', () => {
  const inputs = { docs_repo: '/x/docs', docs_folder: 'intents', docs_branch: 'main' };
  const steps = wf().steps;
  const pushOf = (from) => steps.find((s) => s.type === 'push_docs' && s.from === from)?.id;
  assert.deepEqual(
    [route('record_passed', inputs), route('record_failed', inputs)],
    [[pushOf('record_passed'), ''], [pushOf('record_failed'), '']],
  );
  assert.deepEqual([typeof pushOf('record_passed'), typeof pushOf('record_failed')], ['string', 'string']);
});

test('#303 sdlc-test: the push steps end the run (passed) and go on to file_fixes (failed)', () => {
  const steps = wf().steps;
  const next = (from) => {
    const s = steps.find((x) => x.type === 'push_docs' && x.from === from);
    return s && (s.transitions || []).find((x) => x.when === undefined || evalExpr(x.when, { inputs: {}, output: { status: 'waiting' }, steps: {}, vars: {} }))?.goto;
  };
  assert.deepEqual([next('record_passed'), next('record_failed')], ['end', 'file_fixes']);
});

// guard: documents in the product's own docs/work merge locally as today
test('#303 sdlc-test: without a documents repository record_passed / record_failed merge locally as today', () => {
  const inputs = { docs_repo: '', docs_folder: 'docs/work', docs_branch: '' };
  assert.deepEqual([route('record_passed', inputs), route('record_failed', inputs)], [['end', 'local'], ['file_fixes', 'local']]);
});

// ---- the recorded commit is the pushed one -----------------------------------------------------------------

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
const TEST_MD = `${fm({ item: ITEM, stage: 'test', status: 'collecting', date: '2026-12-03', translation: 'test.pt-BR.md' })}
# Test: demo evidence

## Suite and tests

| Run | Unit | E2E | Screenshots | Axe | Result |
|---|---|---|---|---|---|
| cb-run-1 | 120 passed | 3 passed | none | none | pass |

## Before and after screenshots

None yet.
`;
const TEST_PT = `${fm({ item: ITEM, stage: 'test', status: 'collecting', date: '2026-12-03', source: 'test.md' })}
# Teste: evidências do demo

## Suíte e testes

| Run | Unit | E2E | Screenshots | Axe | Resultado |
|---|---|---|---|---|---|
| cb-run-1 | 120 passed | 3 passed | none | none | pass |

## Screenshots de antes e depois

Nenhum ainda.
`;

function repo(t, files) {
  const r = makeRepo(t, files);
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}

// record_passed then push_passed, as sdlc-test runs them, with the push captured (no remote is touched)
async function recordThenPush(t, docs, product) {
  const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-303-push-'));
  t.after(() => fs.rmSync(runs, { recursive: true, force: true }));
  const pushed = [];
  const state = {
    mock: false, runId: 'sdlc-test-1', runDir: path.join(runs, 'sdlc-test-1'),
    machine: { simulated: false, pushDocs: (args) => { pushed.push(args); return { kind: 'push_docs', status: 'waiting', pushed: false, findings: [], message: 'waiting' }; } },
    worktree: { repo: product.dir, base: 'main' },
    ctx: {
      worktree_dir: product.dir, steps: {}, local_merge: null,
      inputs: { project_path: product.dir, base_branch: 'main', item: ITEM, issues: [], docs_repo: docs.dir, docs_folder: 'intents', docs_branch: 'main', docs_push: 'yes' },
    },
    emitEvent: () => {},
  };
  const recorded = await WorkflowRun.prototype.runRecordDocsStep.call(state, {
    id: 'record_passed', type: 'record_docs', item: '{{ inputs.item }}', branch: `sdlc-test/${ITEM}-sdlc-test-1`, stage: 'passed',
  });
  state.ctx.steps.record_passed = { output: recorded };
  await WorkflowRun.prototype.runPushDocsStep.call(state, { id: 'push_passed', type: 'push_docs', from: 'record_passed', push: '{{ inputs.docs_push }}' });
  return { recorded, pushed };
}
const reaches = (r, commit, branch) => {
  try { r.git('merge-base', '--is-ancestor', commit, `refs/heads/${branch}`); return true; } catch { return false; }
};
const docsFiles = { [`intents/${ITEM}/test.md`]: TEST_MD, [`intents/${ITEM}/test.pt-BR.md`]: TEST_PT };

test('#303 sdlc-test push: the documents checkout on docs_branch: the stage commit is on the branch pushed, with the record\'s files', async (t) => {
  const docs = repo(t, docsFiles);
  const product = repo(t, { 'src/app.js': '1\n' });
  const { recorded, pushed } = await recordThenPush(t, docs, product);
  assert.deepEqual(
    [recorded.status, pushed.length, pushed[0]?.repo, pushed[0]?.base, pushed[0]?.files, !!recorded.commit && reaches(docs, recorded.commit, pushed[0]?.base || 'main')],
    ['recorded', 1, docs.dir, 'main', recorded.files, true],
    recorded.message,
  );
});

test('#303 sdlc-test push: a detached documents checkout: the stage commit is on the branch pushed (docs_branch)', async (t) => {
  const docs = repo(t, docsFiles);
  const product = repo(t, { 'src/app.js': '1\n' });
  docs.git('checkout', '-q', '--detach');
  const { recorded, pushed } = await recordThenPush(t, docs, product);
  assert.deepEqual(
    [recorded.status, pushed.length, !!recorded.commit && reaches(docs, recorded.commit, pushed[0]?.base || 'main')],
    ['recorded', 1, true],
    `pushed ${JSON.stringify(pushed[0]?.base)}; commit on: ${recorded.commit ? docs.git('branch', '--contains', recorded.commit).trim() : '(none)'}`,
  );
});

test('#303 sdlc-test push: a documents checkout on another branch: the stage commit is on the branch pushed (docs_branch)', async (t) => {
  const docs = repo(t, docsFiles);
  const product = repo(t, { 'src/app.js': '1\n' });
  docs.git('switch', '-q', '-c', 'wip');
  const { recorded, pushed } = await recordThenPush(t, docs, product);
  assert.deepEqual(
    [recorded.status, pushed.length, !!recorded.commit && reaches(docs, recorded.commit, pushed[0]?.base || 'main')],
    ['recorded', 1, true],
    `pushed ${JSON.stringify(pushed[0]?.base)}; commit on: ${recorded.commit ? docs.git('branch', '--contains', recorded.commit).trim() : '(none)'}`,
  );
});
