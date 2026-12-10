// #299 sdlc-record in a documents repository (craftorio-docs, #290): its documents write the per-document stage
// as `doc_stage:` (`stage` is the initiative's stage, only in the lead file intent.md), and a lint problem ends
// the run cleanly. The first real run (20261205-140418-b842b421) returned `invalid` on "the front matter has no
// stage", then failed with "No transition matched in step \"record\"". Acceptance tests written before the code.
//
// The interface these tests assume:
// - the record_docs step (machine-steps.js runRecordDocsStep, inputs docs_repo / docs_folder as #290) records an
//   item whose plan.md / test.md carry `doc_stage:` and no `stage:` (DocModel's lint accepts it);
// - in a documents repository (inputs.docs_repo set) a test.md / test.pt-BR.md the record creates from the
//   skeleton carries `doc_stage: test` and no `stage:` key;
// - sdlc-record.yaml's record step: an output with status `invalid` ends the run (`end`) with status failed and a
//   message that starts "Nothing recorded:" and lists each problem (its file and its message); no
//   "No transition matched". Seam: the engine's transitions (run/transitions.js finishStep) on the loaded
//   workflow, with a fake run as test/run-kernel/pr-no-url-208.test.js.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');

const root = path.join(__dirname, '..', '..', '..', '..');
const ITEM = '2026-12-05-demo';
const ISSUES = [{ number: 12, title: 'Step two', url: 'https://github.com/o/r/issues/12' }];
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;

// craftorio-docs' front matter: `doc_stage`, never `stage`, in every document but the lead file
function plan({ pt = false } = {}) {
  const h = pt
    ? ['# Plano: demo', '## Arquivos que mudam', '## Ordem do trabalho', '## Riscos\n\nNenhum.', '## Prova\n\nOs testes.', '## Progresso', '| Passo | Status | Run | Commit / PR |', 'feito', 'pendente']
    : ['# Plan: demo', '## Files that change', '## Order of work', '## Risks\n\nNone found.', '## Proof\n\nThe unit tests.', '## Progress', '| Step | Status | Run | Commit / PR |', 'done', 'pending'];
  return `${fm({ item: ITEM, doc_stage: 'build', status: 'accepted', date: '2026-12-05', ...(pt ? { source: 'plan.md' } : { translation: 'plan.pt-BR.md' }) })}
${h[0]}

${h[1]}

- \`src/app.js\`: the code.

${h[2]}

1. Step one.
2. Step two.

${h[3]}

${h[4]}

${h[5]}

${h[6]}
|---|---|---|---|
| 1. Step one (#11) | ${h[7]} | run-1 | aaaaaaa |
| 2. Step two (#12) | ${h[8]} | — | — |
`;
}
const testDoc = ({ pt = false } = {}) => `${fm({ item: ITEM, doc_stage: 'test', status: 'not started', date: '2026-12-05', ...(pt ? { source: 'test.md' } : { translation: 'test.pt-BR.md' }) })}
${pt ? '# Teste: evidências do demo\n\n## Suíte e testes\n\n| Run | Unit | E2E | Screenshots | Axe | Resultado |' : '# Test: demo evidence\n\n## Suite and tests\n\n| Run | Unit | E2E | Screenshots | Axe | Result |'}
|---|---|---|---|---|---|
| — | — | — | — | — | ${pt ? 'nada ainda' : 'nothing yet'} |

${pt ? '## Screenshots de antes e depois\n\nNenhum ainda.' : '## Before and after screenshots\n\nNone yet.'}
`;
function intent({ pt = false } = {}) {
  const heads = pt
    ? ['# Intenção: Demo', '## Problema', '## Resultado proposto', '## Usuários e sistemas afetados', '## Restrições', '## Perguntas em aberto']
    : ['# Intent: Demo', '## Problem', '## Proposed outcome', '## Affected users and systems', '## Constraints', '## Open questions'];
  return `${fm({ item: ITEM, stage: 'planned', doc_stage: 'plan', status: 'accepted', date: '2026-12-05', issues: '[o/r#11, o/r#12]', ...(pt ? { source: 'intent.md' } : { translation: 'intent.pt-BR.md' }) })}
${heads[0]}

${heads.slice(1).map((x) => `${x}\n\nText.\n`).join('\n')}`;
}

// the documents repository: intents/<ITEM>/ (test.md and test.pt-BR.md left out with noTest)
function docsRepo(t, { noTest = false } = {}) {
  const at = (f) => `intents/${ITEM}/${f}`;
  const r = makeRepo(t, {
    [at('plan.md')]: plan(), [at('plan.pt-BR.md')]: plan({ pt: true }),
    ...(noTest ? {} : { [at('test.md')]: testDoc(), [at('test.pt-BR.md')]: testDoc({ pt: true }) }),
    [at('intent.md')]: intent(), [at('intent.pt-BR.md')]: intent({ pt: true }),
  });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}
function productRepo(t) {
  const r = makeRepo(t, { 'src/app.js': 'module.exports = 1;\n' });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  r.write({ 'src/app.js': 'module.exports = 2;\n' });
  return { ...r, merged: r.commit('feat: step two (#12)') };
}
const read = (r, rel) => fs.readFileSync(path.join(r.dir, ...rel.split('/')), 'utf8');
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const rowOf = (text, needle) => text.split('\n').find((l) => /^\s*\|/.test(l) && l.includes(needle)) || '';
const evidence = () => ({ suite: { status: 'pass', passed: 120, failed: 0 }, e2e: { status: 'pass', passed: 3, failed: 0 }, screenshots: [], axe: [] });

// the engine's record_docs step on the documents worktree, inputs as sdlc-record.yaml passes them (#290)
async function runRecordStep(t, docs, product) {
  const machineActions = require('../../engine/machine-actions');
  const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-299-'));
  t.after(() => fs.rmSync(runs, { recursive: true, force: true }));
  docs.git('checkout', '-q', '--detach'); // a run's worktree is detached
  const inputs = {
    item: ITEM, run: 'cb-run-299', merged_commit: product.merged, pr_url: '', issues: ISSUES, evidence: evidence(),
    project_path: product.dir, base_branch: 'main', docs_repo: docs.dir, docs_folder: 'intents', docs_branch: 'main', docs_push: 'yes',
  };
  const state = {
    mock: false, machine: machineActions.real(), runId: 'sdlc-run-299', runDir: path.join(runs, 'sdlc-run-299'),
    worktree: { repo: docs.dir, base: 'main' }, ctx: { worktree_dir: docs.dir, inputs },
    emitEvent: () => {},
  };
  const { WorkflowRun } = require('../../engine/workflow');
  return WorkflowRun.prototype.runRecordDocsStep.call(state, { id: 'record', type: 'record_docs' });
}

// ---- doc_stage in a documents repository ---------------------------------------------------------------

test('#299 record_docs in a documents repository records an item whose plan.md and test.md carry doc_stage (no stage)', async (t) => {
  const docs = docsRepo(t);
  const out = await runRecordStep(t, docs, productRepo(t));
  assert.deepEqual([
    out.status,
    cells(rowOf(read(docs, `intents/${ITEM}/plan.md`), 'Step two'))[1],
    rowOf(read(docs, `intents/${ITEM}/test.md`), 'cb-run-299') !== '',
  ], ['recorded', 'done', true], JSON.stringify(out.problems || out.message));
});

test('#299 a test.md the record creates in a documents repository uses doc_stage: test, never stage', async (t) => {
  const docs = docsRepo(t, { noTest: true });
  const out = await runRecordStep(t, docs, productRepo(t));
  const en = DocModel.frontMatter(read(docs, `intents/${ITEM}/test.md`));
  const pt = DocModel.frontMatter(read(docs, `intents/${ITEM}/test.pt-BR.md`));
  assert.deepEqual(
    [out.status, en.doc_stage, Object.hasOwn(en, 'stage'), pt.doc_stage, Object.hasOwn(pt, 'stage')],
    ['recorded', 'test', false, 'test', false],
    JSON.stringify(out.problems || out.message),
  );
});

// ---- a lint problem ends the run cleanly ---------------------------------------------------------------

function fakeRun(wf) {
  const events = [];
  const run = {
    ...require('../../engine/run/transitions').methods,
    runId: 'sdlc-run-299',
    wf,
    ctx: { inputs: { item: ITEM, docs_push: 'yes', base_branch: 'main' }, steps: {}, vars: {}, worktree_dir: '' },
    inputs: {},
    probeStats: {},
    abort: new AbortController(),
    machine: { transitionFault: () => {}, simulated: false },
    orchestrator: {},
    setStatus: () => {},
    emitEvent: (type, data) => events.push({ type, ...data }),
    runAction: async () => {},
    mergeWorktreeLocally: async () => { throw new Error('nothing may be merged after an invalid record'); },
    loopWait: async (s) => s.id,
    notePreexistingFailures: () => {},
    recordEvidence: () => {},
    saveScenarios: () => {},
    logDecisions: () => {},
  };
  return { run, events };
}
const outcome = (p) => p.then((n) => `next:${n}`, (e) => `error:${e?.message || e}`);
const recordStepOf = (id = 'record') => {
  const { loadWorkflow } = require('../../engine/workflow');
  const wf = loadWorkflow(path.join(root, 'workflows', 'sdlc-record.yaml'));
  return { wf, step: wf.steps.find((s) => s.id === id) };
};
async function finishRecord(output, id = 'record') {
  const { wf, step } = recordStepOf(id);
  assert.ok(step, `sdlc-record has a ${id} step`);
  const { run, events } = fakeRun(wf);
  const r = await outcome(run.finishStep(step, { visits: 1, iteration: 0, outputs: [] }, output, { ...run.ctx, output }, Date.now()));
  return { r, endStatus: run.endStatus || null, said: `${r} ${JSON.stringify(run.endStatus || null)} ${JSON.stringify(events)}` };
}

const INVALID = {
  kind: 'record_docs', item: ITEM, run: 'cb-run-299', built: false, notes: [], status: 'invalid', commit: null, files: [],
  problems: [
    { file: `intents/${ITEM}/plan.md`, rule: 'front-matter', message: 'the front matter has no stage', line: 1 },
    { file: `intents/${ITEM}/plan.md`, rule: 'section', message: 'the plan has no "Proof" section' },
  ],
  message: `Nothing recorded: DocModel's lint found 2 problem(s) in the documents of ${ITEM}.`,
};

test('#299 sdlc-record: a lint problem (record status invalid) ends the run failed, never "No transition matched"', async () => {
  const { r, endStatus, said } = await finishRecord(INVALID);
  assert.equal(r, 'next:end', said);
  assert.equal(endStatus?.status, 'failed', said);
});

test('#299 sdlc-record: the end message of an invalid record says "Nothing recorded:" and lists each problem', async () => {
  const { endStatus, said } = await finishRecord(INVALID);
  const message = String(endStatus?.message || '');
  assert.match(message, /^Nothing recorded:/, said);
  assert.deepEqual(
    [message.includes('the front matter has no stage'), message.includes('the plan has no "Proof" section'), message.includes(`intents/${ITEM}/plan.md`)],
    [true, true, true],
    message,
  );
});

// the step's own refusal (recordDocs threw: no plan, not a work item) has no problems list: it ends the same way
test('#299 sdlc-record: an invalid record without a problems list (no plan) ends failed with "Nothing recorded:"', async () => {
  const output = { kind: 'record_docs', status: 'invalid', message: `Nothing recorded: No plan for ${ITEM}: intents/${ITEM}/plan.md is missing.` };
  const { r, endStatus, said } = await finishRecord(output);
  assert.deepEqual([r, endStatus?.status], ['next:end', 'failed'], said);
  assert.match(String(endStatus?.message || ''), /^Nothing recorded:.*plan\.md is missing/, said);
});

// a guard that stays green: a recorded item still goes on to the push (merge) or to the end
test('#299 sdlc-record: a skipped record still ends the run without a failure', async () => {
  const { r, endStatus, said } = await finishRecord({ kind: 'record_docs', status: 'skipped', message: 'simulated' });
  assert.deepEqual([r, endStatus?.status ?? null], ['next:end', null], said);
});

// #290: the push never fails the run (the commit stays local, the log says why); #299 its transition must match
for (const status of ['pushed', 'waiting', 'blocked', 'rejected', 'failed', 'skipped']) {
  test(`#299 sdlc-record: push_docs with status ${status} ends the run without a failure, never "No transition matched"`, async () => {
    const { r, endStatus, said } = await finishRecord({ kind: 'push_docs', status, message: `push ${status}` }, 'push_docs');
    assert.deepEqual([r, endStatus?.status ?? null], ['next:end', null], said);
  });
}
