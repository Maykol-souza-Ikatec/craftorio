// #290 (phase 2 of #259): sdlc-record records a Code & Build run in the project's documents location (a
// separate documents repository, e.g. craftorio-docs with its items under `intents/`), and finds the work
// item of a run's issue in the items' front matter (`issues:` / `issue:`), not only by a plan path the issue
// names. Acceptance tests written before the code; the push of the documents repository is
// docs-push-290.test.js, the project setting docs-location-push-290.test.js.
//
// The interface these tests assume (new names are loaded inside each test: they do not exist yet):
// - record-docs-step.js recordDocs(repoDir, { ...today's options, folder? }): `folder` the documents folder
//   relative to repoDir with `/` (default 'docs/work', today's); everything it writes, copies and commits is
//   under <repoDir>/<folder>/<item>/ and the output's `files` are repository-relative (`intents/<item>/plan.md`).
//   The `## Progress` row of the run is the one whose Step cell OR a column headed `Issue` names one of the run's
//   issues (`#12`, `o/r#12`), else the first row not done (today).
//   Initiative stage: the item's lead file, intent.md (where `issues:` lives), gets front matter `stage: building`
//   when the first of its issues is recorded, and `state_note: <text>` naming the steps done (the Step cells of
//   the done Progress rows); intent.pt-BR.md follows when it exists. Same single commit.
// - machine-steps.js runRecordDocsStep: passes `folder: inputs.docs_folder` (empty: docs/work) to recordDocs;
//   the worktree is the documents repository's (sdlc-record.yaml's worktree: `{{ inputs.docs_repo or
//   inputs.project_path }}`, base `{{ inputs.docs_branch or inputs.base_branch }}`, as write-doc.yaml).
// - work-item.js findItemByIssue(dir, issue, folder = DOCS_FOLDER) → the item folder name whose front matter
//   (intent.md first, then the item's other .md files) lists the issue under `issues:` (an inline list, e.g.
//   `issues: [o/r#11, "#12"]`) or `issue:` (e.g. `issue: "#40"`), else null. `issue`: a number, '#12',
//   'owner/repo#12' or { number, url }. A bare `#n` entry matches any repository; an `owner/repo#n` entry only
//   matches an issue of that repository (when the issue names one).
// - WorkflowRun option `docs: { repo, folder }` (docsLocation's shape, given by the service for the run's
//   project): a Code & Build run whose issue no plan path names, but which an item of <repo>/<folder> lists in
//   its front matter, starts with the default then to sdlc-record.yaml with `inputs.item` = that item
//   (chain-model defaultThen may take the found `item`).
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');

const root = path.join(__dirname, '..', '..', '..', '..');
const loadRecord = () => require('../../engine/record-docs-step');
const loadWorkItem = () => require('../../engine/work-item');

const ITEM = '2026-12-03-demo';
const RUN = 'run-290-abc';
const ISSUES = [{ number: 12, title: 'Step two', url: 'https://github.com/o/r/issues/12' }];
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;

// a plan whose Progress has `rows` ([step, status, issue?]); `issueColumn` adds an `Issue` column
function plan(rows, { pt = false, issueColumn = false } = {}) {
  const h = pt
    ? { title: '# Plano: demo', files: '## Arquivos que mudam', order: '## Ordem do trabalho', risks: '## Riscos\n\nNenhum.', proof: '## Prova\n\nOs testes.', progress: '## Progresso', head: '| Passo | Status | Run | Commit / PR |', done: 'feito', pending: 'pendente' }
    : { title: '# Plan: demo', files: '## Files that change', order: '## Order of work', risks: '## Risks\n\nNone found.', proof: '## Proof\n\nThe unit tests.', progress: '## Progress', head: '| Step | Status | Run | Commit / PR |', done: 'done', pending: 'pending' };
  const head = issueColumn ? `${h.head} Issue |` : h.head;
  const sep = issueColumn ? '|---|---|---|---|---|' : '|---|---|---|---|';
  const line = ([step, status, issue], i) => `| ${i + 1}. ${step} | ${status === 'done' ? h.done : h.pending} | ${status === 'done' ? 'run-1' : '—'} | ${status === 'done' ? 'aaaaaaa' : '—'} |${issueColumn ? ` ${issue || '—'} |` : ''}`;
  return `${fm({ item: ITEM, stage: 'plan', status: 'accepted', date: '2026-12-03', ...(pt ? { source: 'plan.md' } : { translation: 'plan.pt-BR.md' }) })}
${h.title}

${h.files}

- \`src/app.js\`: the code.

${h.order}

${rows.map(([step], i) => `${i + 1}. ${step}.`).join('\n')}

${h.risks}

${h.proof}

${h.progress}

${head}
${sep}
${rows.map(line).join('\n')}
`;
}

const TEST_MD = `${fm({ item: ITEM, stage: 'test', status: 'not started', date: '2026-12-03', translation: 'test.pt-BR.md' })}
# Test: demo evidence

## Suite and tests

| Run | Unit | E2E | Screenshots | Axe | Result |
|---|---|---|---|---|---|
| — | — | — | — | — | nothing yet |

## Before and after screenshots

None yet.
`;
const TEST_PT = `${fm({ item: ITEM, stage: 'test', status: 'not started', date: '2026-12-03', source: 'test.md' })}
# Teste: evidências do demo

## Suíte e testes

| Run | Unit | E2E | Screenshots | Axe | Resultado |
|---|---|---|---|---|---|
| — | — | — | — | — | nada ainda |

## Screenshots de antes e depois

Nenhum ainda.
`;

// the item's lead file: an initiative whose issues the front matter lists
function intent(issues, { pt = false } = {}) {
  const heads = pt
    ? ['# Intenção: Demo', '## Problema', '## Resultado proposto', '## Usuários e sistemas afetados', '## Restrições', '## Perguntas em aberto']
    : ['# Intent: Demo', '## Problem', '## Proposed outcome', '## Affected users and systems', '## Constraints', '## Open questions'];
  return `${fm({ item: ITEM, stage: 'planned', status: 'accepted', date: '2026-12-03', issues, ...(pt ? { source: 'intent.md' } : { translation: 'intent.pt-BR.md' }) })}
${heads[0]}

${heads.slice(1).map((h) => `${h}\n\nText.\n`).join('\n')}`;
}

const THREE = [['Step one (#11)', 'done'], ['Step two (#12)', 'pending'], ['Step three (#13)', 'pending']];
const LISTED = '[o/r#11, o/r#12, o/r#13]';

// the documents repository: intents/<ITEM>/ with plan, test and intent (EN + pt-BR)
function docsRepo(t, { rows = THREE, issueColumn = false, issues = LISTED, folder = 'intents' } = {}) {
  const at = (f) => `${folder}/${ITEM}/${f}`;
  const r = makeRepo(t, {
    [at('plan.md')]: plan(rows, { issueColumn }),
    [at('plan.pt-BR.md')]: plan(rows, { pt: true, issueColumn }),
    [at('test.md')]: TEST_MD,
    [at('test.pt-BR.md')]: TEST_PT,
    [at('intent.md')]: intent(issues),
    [at('intent.pt-BR.md')]: intent(issues, { pt: true }),
  });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  return r;
}
// the product repository: code only, one merged commit
function productRepo(t) {
  const r = makeRepo(t, { 'src/app.js': 'module.exports = 1;\n' });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  r.write({ 'src/app.js': 'module.exports = 2;\n' });
  const merged = r.commit('feat: step two (#12)');
  return { ...r, merged };
}

const read = (r, rel) => fs.readFileSync(path.join(r.dir, ...rel.split('/')), 'utf8');
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const rowOf = (text, needle) => text.split('\n').find((l) => /^\s*\|/.test(l) && l.includes(needle)) || '';
const evidence = (extra = {}) => ({ suite: { status: 'pass', passed: 120, failed: 0 }, e2e: { status: 'pass', passed: 3, failed: 0 }, screenshots: [], axe: [], ...extra });
const shot = (t, name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-290-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, name);
  fs.writeFileSync(f, `png ${name}`);
  return { path: f, caption: name };
};
const recordIn = (docs, product, extra = {}) => loadRecord().recordDocs(docs.dir, {
  item: ITEM, run: RUN, merged_commit: product.merged, pr_url: '', issues: ISSUES, evidence: evidence(), folder: 'intents', ...extra,
});

// ---- records in the documents location ----------------------------------------------------------------

test('#290 recordDocs with folder intents: the Progress row, the test.md evidence row and the screenshots land under <docs repo>/intents/<item>/', async (t) => {
  const docs = docsRepo(t);
  const product = productRepo(t);
  const out = await recordIn(docs, product, { evidence: evidence({ screenshots: [shot(t, '12-login.modified.png')] }) });
  const progress = cells(rowOf(read(docs, `intents/${ITEM}/plan.md`), 'Step two'));
  assert.deepEqual([
    out.status, progress[1], progress[2],
    rowOf(read(docs, `intents/${ITEM}/test.md`), RUN) !== '',
    fs.existsSync(path.join(docs.dir, 'intents', ITEM, 'images', '12-login.modified.png')),
    fs.existsSync(path.join(docs.dir, 'docs', 'work')),
  ], ['recorded', 'done', RUN, true, true, false], JSON.stringify(out.problems));
});

test('#290 recordDocs in the documents repository: one commit there, `docs(<item>): record run <run>`, the product repository untouched', async (t) => {
  const docs = docsRepo(t);
  const product = productRepo(t);
  const [docsBefore, productBefore] = [docs.head(), product.head()];
  await recordIn(docs, product);
  const files = docs.git('show', '--name-only', '--format=', 'HEAD').split('\n').map((s) => s.trim()).filter(Boolean);
  assert.deepEqual([
    docs.git('rev-list', '--count', `${docsBefore}..HEAD`),
    docs.git('log', '-1', '--format=%s'),
    files.includes(`intents/${ITEM}/plan.md`), files.includes(`intents/${ITEM}/test.md`),
    docs.git('status', '--porcelain'),
    product.head() === productBefore, product.git('status', '--porcelain'),
  ], ['1', `docs(${ITEM}): record run ${RUN}`, true, true, '', true, '']);
});

// a guard that stays green: a project with its documents in its own repository records as today
test('#290 recordDocs without folder still records under docs/work/<item>/ (today)', async (t) => {
  const r = makeRepo(t, {
    [`docs/work/${ITEM}/plan.md`]: plan(THREE), [`docs/work/${ITEM}/plan.pt-BR.md`]: plan(THREE, { pt: true }),
    [`docs/work/${ITEM}/test.md`]: TEST_MD, [`docs/work/${ITEM}/test.pt-BR.md`]: TEST_PT,
  });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  const out = await loadRecord().recordDocs(r.dir, { item: ITEM, run: RUN, merged_commit: r.head(), issues: ISSUES, evidence: evidence() });
  assert.deepEqual([out.status, cells(rowOf(read(r, `docs/work/${ITEM}/plan.md`), 'Step two'))[1]], ['recorded', 'done']);
});

// the engine's step, with a small run state as record-docs-702.test.js builds it
function stepState(t, worktreeDir, inputs) {
  const machineActions = require('../../engine/machine-actions');
  const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-290-'));
  t.after(() => fs.rmSync(runs, { recursive: true, force: true }));
  const events = [];
  return {
    events,
    state: {
      mock: false, machine: machineActions.real(), runId: 'sdlc-run-1', runDir: path.join(runs, 'sdlc-run-1'),
      worktree: { repo: worktreeDir, base: 'main' }, ctx: { worktree_dir: worktreeDir, inputs },
      emitEvent: (type, data) => events.push({ type, ...data }),
    },
  };
}

test('#290 record_docs step: with docs_folder intents it records under intents/<item>/ of the documents worktree, the product untouched', async (t) => {
  const docs = docsRepo(t);
  const product = productRepo(t);
  const productBefore = product.head();
  docs.git('checkout', '-q', '--detach'); // a run's worktree is detached
  const { state } = stepState(t, docs.dir, {
    item: ITEM, run: 'cb-run-1', merged_commit: product.merged, pr_url: '', issues: ISSUES, evidence: evidence(),
    project_path: product.dir, base_branch: 'main', docs_repo: docs.dir, docs_folder: 'intents', docs_branch: 'main',
  });
  const { WorkflowRun } = require('../../engine/workflow');
  const out = await WorkflowRun.prototype.runRecordDocsStep.call(state, { id: 'record', type: 'record_docs' });
  assert.deepEqual([
    out.status, (out.files || []).includes(`intents/${ITEM}/plan.md`),
    cells(rowOf(read(docs, `intents/${ITEM}/plan.md`), 'Step two'))[1],
    product.head() === productBefore, fs.existsSync(path.join(product.dir, 'docs')),
  ], ['recorded', true, 'done', true, false], out.message);
});

test('#290 sdlc-record.yaml declares docs_repo, docs_folder and docs_branch, and its worktree follows them (today\'s without)', () => {
  const { loadWorkflow, render } = require('../../engine/workflow');
  const wf = loadWorkflow(path.join(root, 'workflows', 'sdlc-record.yaml'));
  assert.deepEqual(['docs_repo', 'docs_folder', 'docs_branch'].filter((k) => !Object.hasOwn(wf.inputs || {}, k)), []);
  const ctx = (inputs) => ({ inputs: { project_path: '/x/app', base_branch: 'main', item: ITEM, docs_repo: '', docs_folder: 'docs/work', docs_branch: '', ...inputs } });
  const apart = ctx({ docs_repo: '/x/docs', docs_folder: 'intents', docs_branch: 'trunk' });
  assert.deepEqual(
    [render(wf.orchestrator.worktree.repo, ctx({})), render(wf.orchestrator.worktree.base, ctx({})), render(wf.orchestrator.worktree.repo, apart), render(wf.orchestrator.worktree.base, apart)],
    ['/x/app', 'main', '/x/docs', 'trunk'],
  );
});

// ---- the Progress row of the issue, and the initiative's stage ----------------------------------------

test('#290 the Progress row is the one whose Issue column names the run\'s issue (not the first row not done)', async (t) => {
  const rows = [['Step one', 'pending', 'o/r#11'], ['Step two', 'pending', 'o/r#12'], ['Step three', 'pending', 'o/r#13']];
  const docs = docsRepo(t, { rows, issueColumn: true });
  await recordIn(docs, productRepo(t));
  const text = read(docs, `intents/${ITEM}/plan.md`);
  assert.deepEqual([cells(rowOf(text, 'Step one'))[1], cells(rowOf(text, 'Step two'))[1]], ['pending', 'done']);
});

test('#290 the first issue recorded sets the lead file intent.md to `stage: building` with a state_note naming the steps done', async (t) => {
  const rows = [['Step one (#11)', 'pending'], ['Step two (#12)', 'pending'], ['Step three (#13)', 'pending']];
  const docs = docsRepo(t, { rows });
  const before = docs.head();
  await recordIn(docs, productRepo(t));
  const front = DocModel.frontMatter(read(docs, `intents/${ITEM}/intent.md`));
  const files = docs.git('show', '--name-only', '--format=', 'HEAD').split('\n').map((s) => s.trim());
  assert.deepEqual([
    front.stage, String(front.state_note || '').includes('Step two'), String(front.state_note || '').includes('Step three'),
    files.includes(`intents/${ITEM}/intent.md`), docs.git('rev-list', '--count', `${before}..HEAD`),
  ], ['building', true, false, true, '1'], `state_note: ${front.state_note}`);
});

// ---- the item found by the issue ----------------------------------------------------------------------

test('#290 findItemByIssue: an item whose intent.md lists owner/repo#n under issues: is found by the issue', (t) => {
  const docs = docsRepo(t);
  const { findItemByIssue } = loadWorkItem();
  assert.equal(typeof findItemByIssue, 'function', 'work-item.js exports findItemByIssue');
  assert.deepEqual(
    [findItemByIssue(docs.dir, { number: 12, url: 'https://github.com/o/r/issues/12' }, 'intents'), findItemByIssue(docs.dir, 'o/r#13', 'intents'), findItemByIssue(docs.dir, 12, 'intents')],
    [ITEM, ITEM, ITEM],
  );
});

test('#290 findItemByIssue: `issue: "#40"` in the front matter is found too', (t) => {
  const docs = docsRepo(t, { issues: '[]' });
  docs.write({ [`intents/${ITEM}/intent.md`]: read(docs, `intents/${ITEM}/intent.md`).replace('issues: []', 'issue: "#40"') });
  const { findItemByIssue } = loadWorkItem();
  assert.equal(typeof findItemByIssue, 'function', 'work-item.js exports findItemByIssue');
  assert.equal(findItemByIssue(docs.dir, '#40', 'intents'), ITEM);
});

test('#290 findItemByIssue: an issue no item lists, or listed for another repository, finds nothing', (t) => {
  const docs = docsRepo(t, { issues: '[x/y#12]' });
  const { findItemByIssue } = loadWorkItem();
  assert.equal(typeof findItemByIssue, 'function', 'work-item.js exports findItemByIssue');
  assert.deepEqual([findItemByIssue(docs.dir, 'o/r#12', 'intents'), findItemByIssue(docs.dir, 99, 'intents')], [null, null]);
});

test('#290 findItemByIssue: `issues:` written as a YAML block list is found too', (t) => {
  const docs = docsRepo(t, { issues: '\n  - o/r#11\n  - "#12"' });
  const { findItemByIssue } = loadWorkItem();
  assert.equal(typeof findItemByIssue, 'function', 'work-item.js exports findItemByIssue');
  assert.deepEqual([findItemByIssue(docs.dir, 'o/r#11', 'intents'), findItemByIssue(docs.dir, 12, 'intents')], [ITEM, ITEM]);
});

test('#290 findItemByIssue: a local issue (the local backlog, #105) never matches an item that lists the platform\'s #12', (t) => {
  const docs = docsRepo(t, { issues: '["#12"]' });
  const { findItemByIssue } = loadWorkItem();
  assert.equal(typeof findItemByIssue, 'function', 'work-item.js exports findItemByIssue');
  assert.equal(findItemByIssue(docs.dir, { number: 12, local: true }, 'intents'), null);
});

test('#290 a feature run whose issue an item lists in issues: (no plan path named) chains sdlc-record for that item', (t) => {
  const docs = docsRepo(t);
  const { WorkflowRun } = require('../../engine/workflow');
  const { simInputs } = require('../helpers/sim-inputs');
  const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-290-then-'));
  t.after(() => fs.rmSync(runs, { recursive: true, force: true }));
  const issues = [{ number: 12, title: 'Step two', url: 'https://github.com/o/r/issues/12', body: 'The editor, no document named.' }];
  const run = new WorkflowRun({
    file: path.join(root, 'workflows', 'feature.yaml'), inputs: simInputs({ task: 'Add the editor', repo_path: root }), mock: true, runsDir: runs,
    issues, docs: { repo: docs.dir, folder: 'intents' },
  });
  const then = JSON.parse(JSON.stringify(run.then ?? null));
  assert.deepEqual([then?.workflow, then?.inputs?.item], ['sdlc-record.yaml', ITEM]);
});
