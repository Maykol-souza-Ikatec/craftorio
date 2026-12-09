// #303 (phase 2b of #259): the feature, fix and issue runs and sdlc-test read and record in the project's
// documents location (a separate documents repository, e.g. craftorio-docs with its items under `intents/`),
// not only in the product's own docs/work/. Acceptance tests written before the code.
//
// The interface these tests assume (anything new is reached inside each test, so the file loads today):
// - ui-review-checks.js issueMockups(text, folder = 'docs/work'): the mockups an issue's text names, where the
//   spec's own files (and the only HTML mockups) are the ones under `<folder>/`; the template filter
//   `mockups` takes the folder too, and feature.yaml passes it `inputs.docs_folder`.
// - po-mockups.js: findMockups(dir, item, folder = 'docs/work') reads <dir>/<folder>/<item>/ (paths
//   `<folder>/<item>/<file>`); itemOf(question, folder = 'docs/work'); mockupSection and specProposal take
//   `docs: { repo, folder }` (docsLocation's shape) and read the item there instead of `folder`/docs/work.
// - feature.yaml, fix.yaml, issue.yaml and sdlc-test.yaml declare the inputs docs_repo and docs_folder (the
//   service's withDocsInputs fills them for a workflow that declares docs_folder), and sdlc-test.yaml
//   docs_push too; their prompts name `{{ inputs.docs_folder }}/<item>/` in the documents repository
//   (`inputs.docs_repo`) when there is one, and the agents that read the item get that repository in their
//   `read_dirs` (as write-doc.yaml's writer reads the product).
// - sdlc-test: its worktree stays the product's (the suites run there); its `stage:` record_docs steps write
//   test.md in the documents repository (<docs_repo>/<docs_folder>/<item>/test.md, committed there, the product
//   untouched), and a push_docs step pushes it when `inputs.docs_push` says so.
// Without docs_repo (documents in the product's docs/work), everything renders and records as today.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');

const root = path.join(__dirname, '..', '..', '..', '..');
const loadWorkflowModule = () => require('../../engine/workflow');
const loadUiChecks = () => require('../../engine/ui-review-checks');
const loadPoMockups = () => require('../../domains/po/po-mockups');
const wfPath = (name) => path.join(root, 'workflows', name);

const ITEM = '2026-12-03-demo';
const DOCS = '/x/docs';
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;

// ---- rendering helpers -----------------------------------------------------------------------------------

const external = (inputs = {}) => ({ project_path: '/x/app', repo_path: '/x/app', base_branch: 'main', docs_repo: DOCS, docs_folder: 'intents', docs_branch: 'main', docs_push: 'no', ...inputs });
const own = (inputs = {}) => ({ project_path: '/x/app', repo_path: '/x/app', base_branch: 'main', docs_repo: '', docs_folder: 'docs/work', docs_branch: '', docs_push: 'no', ...inputs });

function ctxOf(wf, inputs) {
  const defaults = {};
  for (const [k, v] of Object.entries(wf.inputs || {})) if (v && Object.hasOwn(v, 'default')) defaults[k] = v.default;
  return { inputs: { issues: [], ...defaults, ...inputs }, steps: {}, vars: {}, run_dir: '/x/run', run_id: 'run-303', worktree_dir: '/x/wt', previous_step: '' };
}
// a step's prompt (or a gate's message) on its first visit
function stepPrompt(file, stepId, inputs) {
  const { loadWorkflow, render } = loadWorkflowModule();
  const wf = loadWorkflow(wfPath(file));
  const step = (wf.steps || []).find((s) => s.id === stepId);
  assert.ok(step, `${file} has a step ${stepId}`);
  return render(String(step.prompt || step.message || ''), { ...ctxOf(wf, inputs), steps: { [stepId]: { visits: 1 } } });
}
function readDirs(file, agent, inputs) {
  const { loadWorkflow, render } = loadWorkflowModule();
  const wf = loadWorkflow(wfPath(file));
  const a = wf.agents?.[agent];
  assert.ok(a, `${file} has an agent ${agent}`);
  const list = [].concat(a.read_dirs || [], a.capabilities?.read_dirs || []);
  return list.map((d) => render(String(d), ctxOf(wf, inputs)).trim()).filter(Boolean);
}

// ---- the workflows declare the documents' location -------------------------------------------------------

test('#303 feature, fix, issue and sdlc-test declare docs_repo and docs_folder (so the service gives them the documents\' location)', () => {
  const { loadWorkflow } = loadWorkflowModule();
  const missing = [];
  for (const file of ['feature.yaml', 'fix.yaml', 'issue.yaml', 'sdlc-test.yaml']) {
    const wf = loadWorkflow(wfPath(file));
    for (const k of ['docs_repo', 'docs_folder']) if (!Object.hasOwn(wf.inputs || {}, k)) missing.push(`${file}: ${k}`);
  }
  assert.deepEqual(missing, []);
});

// ---- issueMockups: the spec's own files under the documents folder ----------------------------------------

test('#303 issueMockups with folder intents: the item\'s images and HTML under intents/<item>/ are its mockups', () => {
  const { issueMockups } = loadUiChecks();
  const text = `Build the editor. See intents/${ITEM}/mock-1.png and [the screen](intents/${ITEM}/screen.html).`;
  assert.deepEqual(issueMockups(text, 'intents').map((m) => m.file).sort(), ['mock-1.png', 'screen.html']);
});

test('#303 issueMockups without a folder reads docs/work/ as today (an HTML elsewhere is not a mockup)', () => {
  const { issueMockups } = loadUiChecks();
  const text = `See docs/work/${ITEM}/mock-1.png and [guide](https://site/page.html).`;
  assert.deepEqual(issueMockups(text).map((m) => m.file), ['mock-1.png']);
});

// ---- feature.yaml ----------------------------------------------------------------------------------------

test('#303 feature develop: a task naming an item of the documents repository is read there, with its mockups', () => {
  const task = `intents/${ITEM}/plan.md\n\nThe screen: intents/${ITEM}/mock-1.png`;
  const out = stepPrompt('feature.yaml', 'develop', external({ task }));
  assert.deepEqual(
    [out.includes('The task is an accepted document\'s path'), out.includes(DOCS), out.includes('mock-1.png')],
    [true, true, true],
    out.slice(0, 1500),
  );
});

test('#303 feature acceptance_tests and warm_up (the mapper): the accepted document\'s path of the documents repository is named', () => {
  const task = `intents/${ITEM}/plan.md`;
  const got = ['acceptance_tests', 'warm_up'].map((id) => {
    const out = stepPrompt('feature.yaml', id, external({ task }));
    return [id, out.includes('The task is an accepted document\'s path'), out.includes(DOCS)];
  });
  assert.deepEqual(got, [['acceptance_tests', true, true], ['warm_up', true, true]]);
});

test('#303 feature developer reads the documents repository (read_dirs), and nothing extra without one', () => {
  assert.deepEqual(
    [readDirs('feature.yaml', 'developer', external()).includes(DOCS), readDirs('feature.yaml', 'developer', own())],
    [true, []],
  );
});

// a guard that stays green: documents in the product's own docs/work render as today
test('#303 feature develop without a documents repository: a docs/work task path reads as today, no other folder named', () => {
  const task = `docs/work/${ITEM}/plan.md\n\nThe screen: docs/work/${ITEM}/mock-1.png`;
  const out = stepPrompt('feature.yaml', 'develop', own({ task }));
  assert.deepEqual([out.includes('The task is an accepted document\'s path'), out.includes('mock-1.png'), out.includes(DOCS)], [true, true, false]);
});

// ---- fix.yaml ---------------------------------------------------------------------------------------------

test('#303 fix reproduce and develop: a task naming an item of the documents repository is read there', () => {
  const got = ['reproduce', 'develop'].map((id) => {
    const out = stepPrompt('fix.yaml', id, external({ task: `intents/${ITEM}/plan.md` }));
    return [id, out.includes(`intents/${ITEM}/plan.md`), out.includes(DOCS)];
  });
  assert.deepEqual(got, [['reproduce', true, true], ['develop', true, true]]);
});

// ---- issue.yaml -------------------------------------------------------------------------------------------

test('#303 issue analyze and write: a spec path of the documents repository is read there', () => {
  const spec = `intents/${ITEM}/spec.md`;
  const got = ['analyze', 'write'].map((id) => stepPrompt('issue.yaml', id, external({ request: 'File the spec', spec })).includes(DOCS));
  assert.deepEqual(got, [true, true]);
});

test('#303 issue code_analyzer and issue_writer read the documents repository (read_dirs), and nothing extra without one', () => {
  assert.deepEqual(
    [
      readDirs('issue.yaml', 'code_analyzer', external()).includes(DOCS), readDirs('issue.yaml', 'issue_writer', external()).includes(DOCS),
      readDirs('issue.yaml', 'code_analyzer', own()), readDirs('issue.yaml', 'issue_writer', own()),
    ],
    [true, true, [], []],
  );
});

// ---- po-mockups: the Product Owner's plan and issue turns -------------------------------------------------

function docsWithMockups(t, folder = 'intents') {
  const spec = `${fm({ item: ITEM, stage: 'spec', status: 'accepted', date: '2026-12-03' })}
# Spec: Demo

## Phases

### Editor

Mockups: mock-1.png

## Later phases

Mockups: mock-2.png
`;
  return makeRepo(t, {
    [`${folder}/${ITEM}/spec.md`]: spec,
    [`${folder}/${ITEM}/mock-1.png`]: 'png 1',
    [`${folder}/${ITEM}/mock-2.png`]: 'png 2',
  });
}
const emptyProduct = (t) => makeRepo(t, { 'src/app.js': 'module.exports = 1;\n' });

test('#303 findMockups with folder intents lists the item\'s mockups under <docs repo>/intents/<item>/', (t) => {
  const docs = docsWithMockups(t);
  const { findMockups } = loadPoMockups();
  assert.deepEqual(findMockups(docs.dir, ITEM, 'intents').map((m) => m.path), [`intents/${ITEM}/mock-1.png`, `intents/${ITEM}/mock-2.png`]);
});

test('#303 itemOf with folder intents finds the item a question names', () => {
  const { itemOf } = loadPoMockups();
  assert.deepEqual([itemOf(`Plan intents/${ITEM}/spec.md`, 'intents'), itemOf(`Plan docs/work/${ITEM}/spec.md`)], [ITEM, ITEM]);
});

test('#303 mockupSection with the documents\' location lists the mockups of the documents repository', (t) => {
  const docs = docsWithMockups(t);
  const product = emptyProduct(t);
  const { mockupSection } = loadPoMockups();
  const out = mockupSection({ folder: product.dir, question: `Plan intents/${ITEM}/spec.md`, docs: { repo: docs.dir, folder: 'intents' } });
  assert.deepEqual([out.includes('mock-1.png'), out.includes(`intents/${ITEM}`), out.includes('docs/work')], [true, true, false], out);
});

test('#303 specProposal with the documents\' location reads the spec of the documents repository and checks its mockups', (t) => {
  const docs = docsWithMockups(t);
  const product = emptyProduct(t);
  const { specProposal } = loadPoMockups();
  const out = specProposal({ folder: product.dir, question: `Issues of intents/${ITEM}/spec.md`, mock: true, docs: { repo: docs.dir, folder: 'intents' } });
  assert.deepEqual(
    [out?.item, out?.issues?.length, out?.coverage?.ok, out?.coverage?.later, (out?.issues?.[0]?.body || '').includes(`intents/${ITEM}/spec.md`)],
    [ITEM, 1, true, ['mock-2.png'], true],
  );
});

// a guard that stays green: documents in the product's docs/work
test('#303 specProposal without the documents\' location reads the product\'s docs/work as today', (t) => {
  const product = docsWithMockups(t, 'docs/work');
  const { specProposal } = loadPoMockups();
  const out = specProposal({ folder: product.dir, question: `Issues of docs/work/${ITEM}/spec.md`, mock: true });
  assert.deepEqual([out?.item, out?.coverage?.ok], [ITEM, true]);
});

// ---- sdlc-test.yaml: reads the item there ------------------------------------------------------------------

test('#303 sdlc-test prompts name the item\'s spec and test.md in the documents repository', () => {
  const inputs = external({ item: ITEM, issues: [] });
  const got = ['ui_review', 'summary', 'approval', 'file_fixes'].map((id) => {
    const out = stepPrompt('sdlc-test.yaml', id, inputs);
    return [id, out.includes(`intents/${ITEM}/`), out.includes(DOCS), out.includes('docs/work/')];
  });
  assert.deepEqual(got, [
    ['ui_review', true, true, false], ['summary', true, true, false], ['approval', true, true, false], ['file_fixes', true, true, false],
  ]);
});

test('#303 sdlc-test ui_reviewer reads the documents repository (read_dirs), and nothing extra without one', () => {
  assert.deepEqual([readDirs('sdlc-test.yaml', 'ui_reviewer', external()).includes(DOCS), readDirs('sdlc-test.yaml', 'ui_reviewer', own())], [true, []]);
});

// a guard that stays green
test('#303 sdlc-test without a documents repository names docs/work/<item>/ as today', () => {
  const out = stepPrompt('sdlc-test.yaml', 'ui_review', own({ item: ITEM, issues: [] }));
  assert.equal(out.includes(`docs/work/${ITEM}/spec.md`), true);
});

test('#303 sdlc-test declares docs_push and pushes the documents repository with it (a push_docs step)', () => {
  const { loadWorkflow, render } = loadWorkflowModule();
  const wf = loadWorkflow(wfPath('sdlc-test.yaml'));
  const push = (wf.steps || []).filter((s) => s.type === 'push_docs');
  const ctx = (v) => ctxOf(wf, external({ item: ITEM, docs_push: v }));
  assert.deepEqual(
    [Object.hasOwn(wf.inputs || {}, 'docs_push'), push.length > 0, push.map((s) => render(String(s.push ?? ''), ctx('yes')).trim()), push.map((s) => render(String(s.push ?? ''), ctx('no')).trim())],
    [true, true, push.map(() => 'yes'), push.map(() => 'no')],
  );
});

// ---- sdlc-test records test.md in the documents repository ---------------------------------------------------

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

function gitRepo(t, files) {
  const r = makeRepo(t, files);
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}

test('#303 sdlc-test\'s stage record (in review): test.md is committed in <docs repo>/intents/<item>/, the product worktree untouched', async (t) => {
  const docs = gitRepo(t, { [`intents/${ITEM}/test.md`]: TEST_MD, [`intents/${ITEM}/test.pt-BR.md`]: TEST_PT });
  const product = gitRepo(t, { 'src/app.js': 'module.exports = 1;\n' });
  const [docsCommits, productCommits] = [docs.git('rev-list', '--all', '--count'), product.git('rev-list', '--all', '--count')];
  product.git('checkout', '-q', '--detach'); // a run's worktree is detached
  const machineActions = require('../../engine/machine-actions');
  const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-303-'));
  t.after(() => fs.rmSync(runs, { recursive: true, force: true }));
  const state = {
    mock: false, machine: machineActions.real(), runId: 'sdlc-test-1', runDir: path.join(runs, 'sdlc-test-1'),
    worktree: { repo: product.dir, base: 'main' },
    ctx: {
      worktree_dir: product.dir, steps: {},
      inputs: { project_path: product.dir, base_branch: 'main', item: ITEM, issues: [], docs_repo: docs.dir, docs_folder: 'intents', docs_branch: 'main', docs_push: 'no' },
    },
    emitEvent: () => {},
  };
  const { WorkflowRun } = loadWorkflowModule();
  const out = await WorkflowRun.prototype.runRecordDocsStep.call(state, {
    id: 'in_review', type: 'record_docs', item: '{{ inputs.item }}', branch: `sdlc-test/${ITEM}-sdlc-test-1`, stage: 'in review', stage_summary: 'Suite 120 passed, E2E 3 passed.',
  });
  const last = docs.git('log', '--all', '-1', '--format=%H', '--', `intents/${ITEM}/test.md`).trim();
  const recorded = last ? docs.git('show', `${last}:intents/${ITEM}/test.md`) : '';
  assert.deepEqual(
    [
      out.status, Number(docs.git('rev-list', '--all', '--count')) > Number(docsCommits),
      /status: in review/.test(recorded), recorded.includes('Suite 120 passed'),
      product.git('rev-list', '--all', '--count'), product.git('status', '--porcelain').trim(), fs.existsSync(path.join(product.dir, 'intents')),
    ],
    ['recorded', true, true, true, productCommits, '', false],
    out.message,
  );
});
