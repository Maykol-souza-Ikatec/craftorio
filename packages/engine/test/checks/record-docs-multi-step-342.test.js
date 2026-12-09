// #342 a run that implements several steps of a plan marks every one of them (owner, 2026-12-06): sdlc-record
// (packages/engine/engine/record-docs-step.js) marks the Progress row of each of the run's issues (done, the
// run, the commit or PR), in plan.md and plan.pt-BR.md, and the plan gets `status: built` when its last row
// is. The rows rarely name their issues (the writer writes the table before the issues exist, #313, and
// write-doc's file_issues never writes the numbers back), so with no row naming an issue, the issue is
// matched to its row by the step's short name in its title (file_issues titles each one
// "<item>: <the step's short name>") and its number goes in the Issue cell; an issue that matches no row is
// listed in the record's note, never marking "the first row not done" in its place. One issue in one run is
// recorded as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');
const { recordDocs } = require('../../engine/record-docs-step');

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
// [the step's short name, the rest of the step's text]
const STEPS = [['Model the goals', 'one goal per category'], ['Show the goals', 'a screen and its route'], ['Docs and release 0.3.0', 'the README and the changelog']];
const STEPS_PT = [['Modelar as metas', 'uma meta por categoria'], ['Mostrar as metas', 'uma tela e sua rota'], ['Documentos e release 0.3.0', 'o README e o changelog']];
const NUMBERS = [10, 11, 12];

function table(header, notStarted, steps, numbered) {
  return `| ${header} | Status | Run | Commit / PR | Issue |
|---|---|---|---|---|
${steps.map(([short, rest], i) => `| ${i + 1}. ${short}: ${rest} | ${notStarted} |  |  | ${numbered ? `#${NUMBERS[i]}` : ''} |`).join('\n')}`;
}

function plan({ numbered }) {
  return `${fm({ item: 'demo', stage: 'plan', status: 'accepted', date: '2026-12-06', translation: 'plan.pt-BR.md' })}
# Plan: demo

## Files that change

- \`src/app.js\`: the code.

## Order of work

${STEPS.map(([short, rest], i) => `${i + 1}. ${short}: ${rest}.`).join('\n')}

## Risks

None found.

## Proof

The unit tests.

## Progress

${table('Step', 'not started', STEPS, numbered)}
`;
}
function planPt({ numbered }) {
  return `${fm({ item: 'demo', stage: 'plan', status: 'accepted', date: '2026-12-06', source: 'plan.md' })}
# Plano: demo

## Arquivos que mudam

- \`src/app.js\`: o código.

## Ordem do trabalho

${STEPS_PT.map(([short, rest], i) => `${i + 1}. ${short}: ${rest}.`).join('\n')}

## Riscos

Nenhum.

## Prova

Os testes unitários.

## Progresso

${table('Passo', 'não iniciado', STEPS_PT, numbered)}
`;
}

const RUN = 'run-342-abc';
const PR = 'https://github.com/o/r/pull/13';
// the issues write-doc's file_issues filed, one per step, titled "<item>: <the step's short name>"
const issue = (i) => ({ number: NUMBERS[i], title: `demo: ${STEPS[i][0]}`, url: `https://github.com/o/r/issues/${NUMBERS[i]}` });
const EVIDENCE = { suite: { status: 'pass', passed: 10, failed: 0 }, e2e: { status: 'pass', passed: 1, failed: 0 }, screenshots: [], screenshots_reason: 'no UI', axe: [] };

function repo(t, opts) {
  const r = makeRepo(t, {
    'src/app.js': 'module.exports = 1;\n',
    'docs/work/demo/plan.md': plan(opts),
    'docs/work/demo/plan.pt-BR.md': planPt(opts),
  });
  r.git('config', 'user.name', 't');
  r.git('config', 'user.email', 't@t');
  r.write({ 'src/app.js': 'module.exports = 2;\n' });
  return { ...r, merged: r.commit('feat: the goals (#10, #11, #12)') };
}
const read = (r, file) => fs.readFileSync(path.join(r.dir, 'docs', 'work', 'demo', file), 'utf8');
const rows = (r, file) => DocModel.progressRows(read(r, file));
const record = (r, issues) => recordDocs(r.dir, { item: 'demo', run: RUN, merged_commit: r.merged, pr_url: PR, issues, evidence: EVIDENCE });

test('#342 record_docs: three issues in one run, the Issue column empty: the three rows done, matched by title, numbers filled, built', async (t) => {
  const r = repo(t, { numbered: false });
  const out = await record(r, [issue(0), issue(1), issue(2)]);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = rows(r, 'plan.md');
  const pt = rows(r, 'plan.pt-BR.md');
  assert.deepEqual(en.map((row) => row.cells[1]), ['done', 'done', 'done'], 'every step the run implemented');
  assert.deepEqual(pt.map((row) => row.cells[1]), ['feito', 'feito', 'feito'], 'the translation too');
  assert.deepEqual(en.map((row) => row.cells[2]), [RUN, RUN, RUN]);
  assert.equal(en.every((row) => row.cells[3].includes(r.merged.slice(0, 7)) && row.cells[3].includes(PR)), true, 'the commit and the PR on each row');
  assert.deepEqual(en.map((row) => row.cells[4]), ['#10', '#11', '#12'], 'each issue\'s number in its row\'s Issue cell');
  assert.deepEqual(pt.map((row) => row.cells[4]), ['#10', '#11', '#12']);
  assert.equal(DocModel.frontMatter(read(r, 'plan.md')).status, 'built');
  assert.equal(DocModel.frontMatter(read(r, 'plan.pt-BR.md')).status, 'built');
  assert.equal(out.built, true);
});

test('#342 record_docs: three issues in one run, the numbers already in the Issue column: the three rows done, built', async (t) => {
  const r = repo(t, { numbered: true });
  // titles that do not follow file_issues' convention: the Issue column alone picks the rows
  const out = await record(r, NUMBERS.map((n) => ({ number: n, title: `Issue ${n}`, url: `https://github.com/o/r/issues/${n}` })));
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  assert.deepEqual(rows(r, 'plan.md').map((row) => [row.cells[1], row.cells[2], row.cells[4]]), [['done', RUN, '#10'], ['done', RUN, '#11'], ['done', RUN, '#12']]);
  assert.deepEqual(rows(r, 'plan.pt-BR.md').map((row) => row.cells[1]), ['feito', 'feito', 'feito']);
  assert.equal(DocModel.frontMatter(read(r, 'plan.md')).status, 'built');
});

test('#342 record_docs: one issue in one run marks its own row only, the plan stays accepted', async (t) => {
  const r = repo(t, { numbered: false });
  const out = await record(r, [issue(1)]);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = rows(r, 'plan.md');
  assert.deepEqual(en.map((row) => row.cells[1]), ['not started', 'done', 'not started'], 'the row its title names, not the first row not done');
  assert.deepEqual(en.map((row) => row.cells[4]), ['', '#11', '']);
  assert.deepEqual(rows(r, 'plan.pt-BR.md').map((row) => row.cells[1]), ['não iniciado', 'feito', 'não iniciado']);
  assert.equal(DocModel.frontMatter(read(r, 'plan.md')).status, 'accepted');
  assert.equal(out.built, false);
});

test('#342 record_docs: an issue whose title matches no step is listed in the note, never marking the first row not done', async (t) => {
  const r = repo(t, { numbered: false });
  const stray = { number: 99, title: 'demo: Something the plan does not name', url: 'https://github.com/o/r/issues/99' };
  const out = await record(r, [issue(1), stray]);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = rows(r, 'plan.md');
  assert.deepEqual(en.map((row) => row.cells[1]), ['not started', 'done', 'not started'], 'only the row #11 matches');
  assert.deepEqual(en.map((row) => row.cells[4]), ['', '#11', '']);
  assert.equal(out.notes.some((n) => /#99\b/.test(n)), true, `the note names #99: ${out.notes.join('; ')}`);
});
