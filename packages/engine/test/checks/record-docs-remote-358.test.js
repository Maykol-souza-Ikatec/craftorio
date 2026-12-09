// #358 two gaps at the end of the demo flow in Remote mode: (1) write-doc's file_issues titles the issues from the
// plan's pt-BR step names ("<item>: Modelar as metas") when the writer writes in Portuguese, while plan.md's
// steps are English: sdlc-record (packages/engine/engine/record-docs-step.js) matches an issue's title against the
// step names of plan.md AND plan.pt-BR.md (same row index), so the row is marked in both and its Issue cell gets
// `#n`; (2) in Remote mode (the run opened a PR: pr_url set) the record's documents commit does not stay a
// local-only commit: push_docs (packages/engine/engine/docs-push.js pushTarget) pushes the local base it merged into,
// whatever docs_push says, first updated on origin/<base> (the merged PR) with a rebase, never a force push.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');
const { recordDocs } = require('../../engine/record-docs-step');
const { pushDocs, pushTarget } = require('../../engine/docs-push');

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
const ITEM = '2026-12-06-resumo-do-mes';
const STEPS = ['Summary arithmetic', 'Resumo screen and route, without the chart', 'Docs and release 0.3.0'];
const STEPS_PT = ['Cálculo do resumo do mês', 'Tela Resumo e rota, sem o gráfico', 'Documentos e release 0.3.0'];
const NUMBERS = [14, 15, 16];

const table = (header, notStarted, steps) => `| ${header} | Status | Run | Commit / PR | Issue |
|---|---|---|---|---|
${steps.map((s, i) => `| ${i + 1}. ${s} | ${notStarted} |  |  |  |`).join('\n')}`;

const plan = () => `${fm({ item: ITEM, stage: 'plan', status: 'accepted', date: '2026-12-06', translation: 'plan.pt-BR.md' })}
# Plan: ${ITEM}

## Files that change

- \`src/app.js\`: the code.

## Order of work

${STEPS.map((s, i) => `${i + 1}. ${s}.`).join('\n')}

## Risks

None found.

## Proof

The unit tests.

## Progress

${table('Step', 'not started', STEPS)}
`;
const planPt = () => `${fm({ item: ITEM, stage: 'plan', status: 'accepted', date: '2026-12-06', source: 'plan.md' })}
# Plano: ${ITEM}

## Arquivos que mudam

- \`src/app.js\`: o código.

## Ordem do trabalho

${STEPS_PT.map((s, i) => `${i + 1}. ${s}.`).join('\n')}

## Riscos

Nenhum.

## Prova

Os testes unitários.

## Progresso

${table('Passo', 'não iniciado', STEPS_PT)}
`;

const RUN = 'run-358-abc';
const PR = 'https://github.com/o/r/pull/18';
const EVIDENCE = { suite: { status: 'pass', passed: 10, failed: 0 }, e2e: { status: 'pass', passed: 1, failed: 0 }, screenshots: [], screenshots_reason: 'no UI', axe: [] };
const read = (r, file) => fs.readFileSync(path.join(r.dir, 'docs', 'work', ITEM, file), 'utf8');

test('#358 record_docs: issues titled with the pt-BR step names mark their rows in both plans, the Issue cells get #n, built', async (t) => {
  const r = makeRepo(t, { 'src/app.js': 'module.exports = 1;\n', [`docs/work/${ITEM}/plan.md`]: plan(), [`docs/work/${ITEM}/plan.pt-BR.md`]: planPt() });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  r.write({ 'src/app.js': 'module.exports = 2;\n' });
  const merged = r.commit('feat: resumo do mês (#14, #15, #16)');
  // write-doc's file_issues titled them "<item>: <the pt-BR step's short name>"
  const issues = NUMBERS.map((n, i) => ({ number: n, title: `${ITEM}: ${STEPS_PT[i]}`, url: `https://github.com/o/r/issues/${n}` }));
  const out = await recordDocs(r.dir, { item: ITEM, run: RUN, merged_commit: merged, pr_url: PR, issues, evidence: EVIDENCE });
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  assert.equal(out.notes.some((n) => /no Progress row is the step/.test(n)), false, `no issue left unmatched: ${out.notes.join('; ')}`);
  const en = DocModel.progressRows(read(r, 'plan.md'));
  const pt = DocModel.progressRows(read(r, 'plan.pt-BR.md'));
  assert.deepEqual(en.map((row) => [row.cells[1], row.cells[4]]), [['done', '#14'], ['done', '#15'], ['done', '#16']]);
  assert.deepEqual(pt.map((row) => [row.cells[1], row.cells[4]]), [['feito', '#14'], ['feito', '#15'], ['feito', '#16']]);
  assert.equal(DocModel.frontMatter(read(r, 'plan.md')).status, 'built');
  assert.equal(out.built, true);
});

const RECORDED = { kind: 'record_docs', status: 'recorded', files: [`docs/work/${ITEM}/plan.md`, `docs/work/${ITEM}/test.md`] };

test('#358 pushTarget: a Remote record (the run opened a PR) in the product repository pushes the local base it merged into', () => {
  const out = pushTarget({ recorded: RECORDED, inputs: { docs_repo: '', docs_branch: '', pr_url: PR }, worktree: { repo: '/x/app', base: 'main' }, localMerge: { commit: 'abc' } });
  assert.equal(out.skip, undefined, `the documents commit is not left local-only: ${out.skip}`);
  assert.deepEqual(out, { repo: '/x/app', base: 'main', files: RECORDED.files, remote: true });
});

test('#358 pushTarget: a Local record (no PR) in the product repository, or one that merged nothing, pushes nothing', () => {
  const local = pushTarget({ recorded: RECORDED, inputs: { docs_repo: '', pr_url: '' }, worktree: { repo: '/x/app', base: 'main' }, localMerge: { commit: 'abc' } });
  const notMerged = pushTarget({ recorded: RECORDED, inputs: { docs_repo: '', pr_url: PR }, worktree: { repo: '/x/app', base: 'main' }, localMerge: null });
  const stage = pushTarget({ recorded: { ...RECORDED, status_set: 'passed' }, inputs: { docs_repo: '', pr_url: PR }, worktree: { repo: '/x/app', base: 'main' }, localMerge: { commit: 'abc' } });
  assert.deepEqual([typeof local.skip, typeof notMerged.skip, typeof stage.skip], ['string', 'string', 'string']);
});

// ---- pushDocs in Remote mode, on real repositories (a bare one as origin) -------------------------------------

function bare(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'record-358-origin-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', dir]);
  return dir;
}
const remoteShow = (dir, file) => { try { return execFileSync('git', ['--git-dir', dir, 'show', `main:${file}`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; } };

// the product with origin; the local main gets the writer's and the record's documents commits while the PR merges
// on origin (another clone pushes `prFile`): the local main has diverged from origin/main, as after #18
function remoteProduct(t, prFile) {
  const r = makeRepo(t, { 'src/app.js': 'module.exports = 1;\n' });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  const origin = bare(t);
  r.git('remote', 'add', 'origin', origin);
  r.git('push', '-q', 'origin', 'main');
  r.write({ [`docs/work/${ITEM}/plan.md`]: plan() });
  r.commit(`docs(${ITEM}): plan`);
  r.write({ [`docs/work/${ITEM}/test.md`]: '# Test\n\nThe evidence.\n' });
  const record = r.commit(`docs(${ITEM}): record run ${RUN}`);
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'record-358-pr-'));
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  const g = (...a) => execFileSync('git', ['-c', 'user.name=o', '-c', 'user.email=o@o', ...a], { cwd: other, stdio: ['ignore', 'pipe', 'pipe'] });
  g('clone', '-q', origin, '.');
  fs.mkdirSync(path.dirname(path.join(other, prFile)), { recursive: true });
  fs.writeFileSync(path.join(other, prFile), 'module.exports = 2;\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'Merge pull request #18');
  g('push', '-q', 'origin', 'main');
  return { ...r, origin, record };
}

test('#358 pushDocs (Remote mode, update): the documents reach origin/main on top of the merged PR, never forced, nothing left local-only', async (t) => {
  const r = remoteProduct(t, 'src/summary.js');
  const out = await pushDocs(r.dir, { base: 'main', files: RECORDED.files, push: true, update: true });
  assert.deepEqual([out.status, out.pushed], ['pushed', true], out.message);
  assert.notEqual(remoteShow(r.origin, `docs/work/${ITEM}/plan.md`), null, 'the plan is on origin/main');
  assert.notEqual(remoteShow(r.origin, `docs/work/${ITEM}/test.md`), null, 'the record is on origin/main');
  assert.notEqual(remoteShow(r.origin, 'src/summary.js'), null, 'the PR\'s merge is kept (no force push)');
  assert.equal(r.git('rev-list', '--count', 'origin/main..main').trim(), '0', 'no local-only documents commit');
});

test('#358 pushDocs (Remote mode, update): a conflict with origin/main leaves the local main as it was and pushes nothing', async (t) => {
  const r = remoteProduct(t, `docs/work/${ITEM}/test.md`);
  const before = r.head();
  const out = await pushDocs(r.dir, { base: 'main', files: RECORDED.files, push: true, update: true });
  assert.deepEqual([out.status, out.pushed, r.head()], ['rejected', false, before], out.message);
  assert.equal(remoteShow(r.origin, `docs/work/${ITEM}/plan.md`), null);
});
