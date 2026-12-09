// #313 every plan ends with a Progress table, so sdlc-record never loses a run: a plan written without
// `## Progress` (write-doc read plan-writing's "may follow" as "not mine") gets the table from the record step
// (packages/engine/engine/record-docs-step.js), one row per numbered step of `## Order of work`, else one row
// per issue of the run, with the run's row marked, in both languages; the note says it added the table. A
// plan that has the table is recorded as before (#290 the Issue column). plan-writing tells the writer to
// always end the plan with the table.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const DocModel = require('@craftorio/shared/doc-model');
const { recordDocs } = require('../../engine/record-docs-step');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
const STEPS = ['Model the goals (#21)', 'Show the goals (#22)', 'Alert on overspend (#23)'];

function plan({ progress = false } = {}) {
  return `${fm({ item: 'demo', stage: 'plan', status: 'accepted', date: '2026-12-06', translation: 'plan.pt-BR.md' })}
# Plan: demo

## Files that change

- \`src/app.js\`: the code.

## Order of work

${STEPS.map((s, i) => `${i + 1}. ${s}.`).join('\n')}

## Risks

None found.

## Proof

The unit tests.
${progress ? `
## Progress

| Step | Status | Run | Commit / PR | Issue |
|---|---|---|---|---|
${STEPS.map((s, i) => `| ${i + 1}. ${s.replace(/ \(#\d+\)$/, '')} | not started |  |  | #${21 + i} |`).join('\n')}
` : ''}`;
}
function planPt({ progress = false } = {}) {
  return `${fm({ item: 'demo', stage: 'plan', status: 'accepted', date: '2026-12-06', source: 'plan.md' })}
# Plano: demo

## Arquivos que mudam

- \`src/app.js\`: o código.

## Ordem do trabalho

${STEPS.map((s, i) => `${i + 1}. ${s}.`).join('\n')}

## Riscos

Nenhum.

## Prova

Os testes unitários.
${progress ? `
## Progresso

| Passo | Status | Run | Commit / PR | Issue |
|---|---|---|---|---|
${STEPS.map((s, i) => `| ${i + 1}. ${s.replace(/ \(#\d+\)$/, '')} | não iniciado |  |  | #${21 + i} |`).join('\n')}
` : ''}`;
}

const RUN = 'run-313-abc';
const ISSUES = [{ number: 22, title: 'Show the goals', url: 'https://github.com/o/r/issues/22' }];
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
  return { ...r, merged: r.commit('feat: show the goals (#22)') };
}
const read = (r, rel) => fs.readFileSync(path.join(r.dir, ...rel.split('/')), 'utf8');
const record = (r) => recordDocs(r.dir, { item: 'demo', run: RUN, merged_commit: r.merged, pr_url: '', issues: ISSUES, evidence: EVIDENCE });

test('#313 record_docs: a plan with no Progress table gets one, a row per step of the order of work, the run\'s row done', async (t) => {
  const r = repo(t, { progress: false });
  const out = await record(r);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = DocModel.progressRows(read(r, 'docs/work/demo/plan.md'));
  const pt = DocModel.progressRows(read(r, 'docs/work/demo/plan.pt-BR.md'));
  assert.deepEqual([en.length, pt.length], [3, 3], 'one row per step of `## Order of work`, in both languages');
  assert.deepEqual(en.map((row) => row.cells[1]), ['not started', 'done', 'not started']);
  assert.deepEqual(pt.map((row) => row.cells[1]), ['não iniciado', 'feito', 'não iniciado']);
  assert.equal(en[1].cells[2], RUN);
  assert.equal(en[1].cells[3].includes(r.merged.slice(0, 7)), true);
  assert.deepEqual(en.map((row) => row.cells[4]), ['#21', '#22', '#23'], 'the Issue column names the step\'s issue');
  assert.deepEqual([en[0].cells[2], en[0].cells[3]], ['', ''], 'a step not run yet keeps Run and Commit empty');
  assert.equal(out.notes.some((n) => /added/i.test(n) && /Progress/.test(n)), true, `notes: ${out.notes.join('; ')}`);
  assert.equal(out.notes.some((n) => /has no Progress table/.test(n)), false);
});

test('#313 record_docs: a plan with no numbered step and no table gets one row per issue of the run, done', async (t) => {
  const r = repo(t, { progress: false });
  for (const file of ['plan.md', 'plan.pt-BR.md']) {
    fs.writeFileSync(path.join(r.dir, 'docs', 'work', 'demo', file), read(r, `docs/work/demo/${file}`).replace(/^\d+\. .+$/gm, '- A step without a number.'));
  }
  const out = await record(r);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = DocModel.progressRows(read(r, 'docs/work/demo/plan.md'));
  const pt = DocModel.progressRows(read(r, 'docs/work/demo/plan.pt-BR.md'));
  assert.deepEqual(en.map((row) => [row.cells[0], row.cells[1], row.cells[2], row.cells[4]]), [['1. Show the goals', 'done', RUN, '#22']]);
  assert.deepEqual(pt.map((row) => row.cells[1]), ['feito']);
  assert.equal(DocModel.frontMatter(read(r, 'docs/work/demo/plan.md')).status, 'built');
});

test('#313 record_docs: a plan that has the Progress table is recorded as before, the Issue column picks the row', async (t) => {
  const r = repo(t, { progress: true });
  const out = await record(r);
  assert.equal(out.status, 'recorded', JSON.stringify(out.problems));
  const en = DocModel.progressRows(read(r, 'docs/work/demo/plan.md'));
  const pt = DocModel.progressRows(read(r, 'docs/work/demo/plan.pt-BR.md'));
  assert.deepEqual(en.map((row) => row.cells[1]), ['not started', 'done', 'not started']);
  assert.deepEqual(pt.map((row) => row.cells[1]), ['não iniciado', 'feito', 'não iniciado']);
  assert.deepEqual(en[1].cells.slice(2), [RUN, r.merged.slice(0, 7), '#22']);
  assert.equal(out.notes.some((n) => /Progress/.test(n)), false, `notes: ${out.notes.join('; ')}`);
});

test('#313 plan-writing: the writer always ends the plan with the Progress table, Run and Commit left to sdlc-record', () => {
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'plan-writing', 'SKILL.md'), 'utf8');
  assert.equal(skill.includes('| Step | Status | Run | Commit / PR | Issue |'), true, 'the English header');
  assert.equal(skill.includes('| Passo | Status | Run | Commit / PR | Issue |'), true, 'the pt-BR header');
  assert.equal(/not started/.test(skill) && /não iniciado/.test(skill), true, 'the status of a new row');
  assert.equal(/may follow/.test(skill), false, 'no longer optional');
});
