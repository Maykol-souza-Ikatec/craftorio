// #702 `type: record_docs` (the post-flow sdlc-record, docs/agents/engine/machine-steps.md): records
// what a successful Code & Build run produced in its work item's documents, without a model. The
// engine's runRecordDocsStep (run/machine-steps.js) calls it in the run's own worktree.
// - recordDocs(repoDir, { item, run, merged_commit, pr_url, issues, evidence, runDir?, branch?, date?, folder?, docsRepo? })
//   → { kind: 'record_docs', status: recorded | invalid, commit, files, problems, built, notes, message }:
//   #290 `folder` is the documents folder relative to repoDir with `/` (docs/work by default; `intents` in a
//   separate documents repository, docs-location.js): every path below reads <folder>/<item>/ for docs/work/<item>/,
//   and `files` are repository-relative;
//   - docs/work/<item>/plan.md (and plan.pt-BR.md): #342 the `## Progress` row of each of the run's issues
//     (the issue in its Step cell or, #290, in a column headed `Issue`, else the row whose step the issue's
//     title "<item>: <short name>" names, #358 in plan.md or in plan.pt-BR.md (the same row by index), its
//     `#n` then written in the Issue cell of both; an issue no row is goes in
//     `notes`; a run with no issue: the first row not done) gets
//     done / feito, the run and the merged commit (7 characters) or the PR; every row done → `status: built`;
//     #313 a plan with no Progress row first gets the table (`| Step | Status | Run | Commit / PR | Issue |`,
//     `| Passo | … |` in pt-BR), one row per numbered step of `## Order of work` (else per issue of the run),
//     `not started` / `não iniciado`, the Issue cell the `#n` the step names; the note says it was added;
//   - #290 intent.md (and intent.pt-BR.md) of an initiative (its front matter lists `issues:` / `issue:`):
//     `stage: building` at its first recorded issue (building / released stay) and `state_note` naming the
//     steps done, in the same commit;
//   - test.md (and test.pt-BR.md): one row under `## Suite and tests` / `## Suíte e testes` (Run | Unit |
//     E2E | Screenshots | Axe | Result; a 4-column table gets the 6-column header), never an empty cell:
//     0 screenshots → the run's reason (evidence.screenshots_reason); front matter `status: collecting`
//     (and `date` when it has none); an item without test.md gets both from the skeleton first (#299 with
//     `doc_stage: test` when `docsRepo` is set: a documents repository's `stage` is the initiative's, lead file only);
//   - the screenshots (absolute paths, or relative to `runDir`, the Code & Build run's folder) copied
//     to docs/work/<item>/images/ and listed under the screenshots section, each with its run; a name
//     an earlier run's image already has (same screen) becomes `<run>-<name>`, never overwritten;
//   - DocModel's lint (lintDoc, lintTranslation) on every document before anything is written: a
//     problem writes nothing and commits nothing (status invalid, problems listed); else ONE commit
//     `docs(<item>): record run <run>` on `branch` when the checkout is detached (a run's worktree).
// #182 an old undated `item` (an issue filed before the rename) reads its dated folder (work-item.js).
// It reads only those inputs: the run's declared `evidence` output, its merged_commit / pr_url.
// - recordStage(repoDir, { item, status, summary?, branch?, date?, folder?, docsBranch? }) (a step with `stage:`, used by
//   sdlc-test): test.md / test.pt-BR.md get `status` (in review | passed | failed), `date` when they have
//   none, and the summary under `## Summary` / `## Resumo`; the same lint, then ONE commit
//   `docs(<item>): test stage <status>`. #303 with a separate documents repository, repoDir is that
//   repository's checkout (machine-steps.js runRecordDocsStep): committed on `docsBranch` (the branch push_docs
//   pushes; checked out elsewhere or detached: through a temporary worktree of it), the product untouched.
// - recordStep(worktreeDir, { stage, summary, docsRepo, docsBranch, item, run, branch, folder, inputs, runsDir }):
//   the step's choice between the two (runRecordDocsStep's write).
// - #304 recordRelease(repoDir, { item, version, issues, branch?, folder?, docsBranch? }) (sdlc-release's
//   `type: record_release`, runRecordReleaseStep): intent.md / intent.pt-BR.md get `stage: released` and
//   `release: "<version>"` when the release holds the initiative's last issue; else skipped, nothing written.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const DocModel = require('@craftorio/shared/doc-model');
const { git, identityArgs } = require('./worktree');
const { DOCS_FOLDER, listedIssues, workItemFolder } = require('./work-item');

const SUITE = ['## Suite and tests', '## Suíte e testes'];
const SHOTS = ['## Before and after screenshots', '## Screenshots de antes e depois'];
const HEADER = {
  en: ['| Run | Unit | E2E | Screenshots | Axe | Result |', '|---|---|---|---|---|---|'],
  pt: ['| Run | Unit | E2E | Screenshots | Axe | Resultado |', '|---|---|---|---|---|---|'],
};
// #313 the Progress table a plan written without one gets (plan-writing's table)
const ORDER = ['## Order of work', '## Ordem do trabalho'];
const PROGRESS = {
  en: ['## Progress', '| Step | Status | Run | Commit / PR | Issue |', '|---|---|---|---|---|'],
  pt: ['## Progresso', '| Passo | Status | Run | Commit / PR | Issue |', '|---|---|---|---|---|'],
};
const WORDS = {
  en: { notStarted: 'not started', stepsDone: 'Steps done', done: 'done', pass: 'pass', fail: 'fail', notRun: 'not run', passed: 'passed', failed: 'failed', taken: 'taken', none: 'none', noAxe: 'no findings', noReason: 'the run gave no reason' },
  pt: { notStarted: 'não iniciado', stepsDone: 'Passos feitos', done: 'feito', pass: 'passou', fail: 'falhou', notRun: 'não rodou', passed: 'passaram', failed: 'falharam', taken: 'tirados', none: 'nenhum', noAxe: 'nenhum achado', noReason: 'a run não deu o motivo' },
};
const cell = DocModel.tableCell;

// pass | fail | not run of a suite / E2E evidence (an object with a status, or a text)
function verdict(value) {
  const s = String((value && typeof value === 'object' ? value.status : value) || '').toLowerCase();
  if (/\bfail/.test(s)) return 'fail';
  if (/\bpass/.test(s)) return 'pass';
  return 'not run';
}

// the Unit / E2E cell: the runner's counts, else its status (or the text it gave)
function countsCell(value, w) {
  if (value && typeof value === 'object') {
    if (value.passed != null || value.failed != null) return `${value.passed ?? 0} ${w.passed}, ${value.failed ?? 0} ${w.failed}`;
    if (value.message) return cell(value.message);
  }
  const v = verdict(value);
  if (typeof value === 'string' && value.trim() && !['pass', 'fail', 'not run'].includes(value.trim().toLowerCase())) return cell(value);
  return { pass: w.pass, fail: w.fail, 'not run': w.notRun }[v];
}

const axeCell = (axe, w) => {
  if (typeof axe === 'string' && axe.trim()) return cell(axe);
  const list = Array.isArray(axe) ? axe : [];
  if (!list.length) return w.noAxe;
  return cell(list.map((f) => (typeof f === 'string' ? f : `${f.id || f.rule || 'finding'}${f.impact ? ` (${f.impact})` : ''}`)).join(', '));
};

const screensCell = (names, reason, w) => (names.length
  ? cell(`${names.length} ${w.taken}: ${[...new Set(names.map((n) => n.replace(/\.(original|modified)?\.?(png|jpe?g|webp)$/i, '')))].join(', ')}`)
  : cell(`${w.none}: ${reason || w.noReason}`));

function resultCell(evidence, w) {
  const all = [verdict(evidence.suite), verdict(evidence.e2e)];
  if (all.includes('fail')) return w.fail;
  return all[0] === 'pass' ? w.pass : w.notRun;
}

function issueNumbers(issues) {
  return new Set((Array.isArray(issues) ? issues : [issues]).flatMap((x) => {
    const v = x && typeof x === 'object' ? (x.number ?? x.url ?? '') : x;
    const m = String(v ?? '').match(/(\d+)\s*$/);
    return m ? [Number(m[1])] : [];
  }));
}

// #290 the column of the Progress table headed `Issue` (the header two lines above its first body row), else -1
function issueColumn(text, rows) {
  if (!rows.length) return -1;
  const header = String(text).split('\n')[rows[0].index - 2] || '';
  if (!/^\s*\|/.test(header)) return -1;
  return header.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim().toLowerCase()).indexOf('issue');
}

// whether a Progress row is the step of one of `numbers` (a Set): `#n` in its Step cell or (#290) in the column
// headed `Issue`; a `#n` in any other cell (a note, a commit) is not its issue (runRows, recordRelease #304)
function rowNamesIssue(row, numbers, column = -1) {
  const names = (value) => [...String(value ?? '').matchAll(/#(\d+)\b/g)].some((m) => numbers.has(Number(m[1])));
  return names(row.cells[0]) || (column > 0 && names(row.cells[column]));
}

// #342 a step's text or an issue's short name, compared: lowercase, no Markdown emphasis or code marks, one
// space, no trailing period or ellipsis
const stepKey = (text) => String(text ?? '').normalize('NFC').replace(/[*`]/g, '').replace(/\s+/g, ' ')
  .replace(/(?:…|\.{2,}|\.)\s*$/, '').trim().toLowerCase();
// whether a Step cell ("2. Show the goals: a screen") is the step a short name ("Show the goals") names: the
// same text, or one starting with the other up to a word boundary
function stepNamed(stepCell, short) {
  const step = stepKey(String(stepCell ?? '').replace(/^\s*\d+[.)]\s*/, ''));
  if (!step || !short) return false;
  const starts = (a, b) => a.startsWith(b) && !/[\p{L}\p{N}]/u.test(a.charAt(b.length));
  return step === short || starts(step, short) || starts(short, step);
}
// #342 the short names an issue title "<item or its title>: <the step's short name>" (write-doc's
// file_issues) may carry, the longest first: the text after each `: ` (an item title may hold one too), then
// the whole title (an issue filed by hand)
function shortNames(title) {
  const text = String(title ?? '');
  const names = [];
  for (let at = text.indexOf(': '); at >= 0; at = text.indexOf(': ', at + 1)) names.push(stepKey(text.slice(at + 2)));
  return [...names, stepKey(text)].filter(Boolean);
}

// the rows (indexes in progressRows) of the run's steps, #342 one per issue it implemented: the row naming
// the issue in its Step cell or (#290) in the column headed `Issue`, else the row whose step the issue's
// title names (`fill`: the rows whose Issue cell gets the number); `unmatched` the issues no row is. A run
// with no issue marks the first row not done, as before. #358 `rowsPt`: the translation's rows (plan.pt-BR.md),
// the same steps by index: a title carrying the pt-BR step's short name picks that row too.
function runRows(rows, issues, column = -1, rowsPt = []) {
  const list = (Array.isArray(issues) ? issues : [issues]).flatMap((x) => {
    const [n] = issueNumbers([x]);
    return n ? [{ n, title: x && typeof x === 'object' ? x.title : '' }] : [];
  });
  if (!list.length) {
    const k = rows.findIndex((r) => !DocModel.rowDone(r));
    return { rows: k < 0 ? [] : [k], fill: [], unmatched: [] };
  }
  const picked = new Map(); // row → the number its Issue cell gets ('' when it names its issue already)
  const unmatched = [];
  // the translation's Step cells count only when it has the same rows (markProgress marks both by index)
  const translated = Array.isArray(rowsPt) && rowsPt.length === rows.length;
  for (const { n, title } of list) {
    const byNumber = rows.findIndex((r) => rowNamesIssue(r, new Set([n]), column));
    if (byNumber >= 0) {
      if (!picked.has(byNumber)) picked.set(byNumber, '');
      continue;
    }
    // a row another issue claimed, or whose Issue cell names another issue, is not this one's
    const free = (r, k) => !picked.has(k) && !(column > 0 && /#\d+/.test(String(r.cells[column] ?? '')));
    const named = (r, k, short) => stepNamed(r.cells[0], short) || (translated && stepNamed(rowsPt[k].cells[0], short));
    const byTitle = shortNames(title).map((short) => rows.findIndex((r, k) => free(r, k) && named(r, k, short))).find((k) => k >= 0);
    if (byTitle === undefined) unmatched.push(n);
    else picked.set(byTitle, column > 0 ? `#${n}` : '');
  }
  const ks = [...picked.keys()].sort((a, b) => a - b);
  return { rows: ks, fill: ks.filter((k) => picked.get(k)).map((k) => ({ k, issue: picked.get(k) })), unmatched };
}

// #290 the initiative's lead file (intent.md / intent.pt-BR.md, an item whose front matter lists its issues):
// `stage: building` when the first of its issues is recorded (a later stage stays), and `state_note` naming
// the steps done (the Step cells of the done rows of the recorded plan)
const STAGES_AFTER_BUILDING = ['building', 'released'];
function withStage(text, plan, w) {
  if (text === null || plan === null) return text;
  const fm = DocModel.frontMatter(text);
  if (!listedIssues(text).length) return text;
  const done = DocModel.progressRows(plan).filter(DocModel.rowDone).map((r) => r.cells[0]);
  // quoted: a step's `#12` is no YAML comment
  const note = `"${cell(`${w.stepsDone}: ${done.join('; ') || w.none}`).replace(/"/g, "'")}"`;
  const stage = STAGES_AFTER_BUILDING.includes(String(fm.stage || '').trim()) ? {} : { stage: 'building' };
  return DocModel.setFrontMatter(text, { ...stage, state_note: note });
}

// #313 the numbered steps (`1. …`, top level) of the plan's `## Order of work`: [{ step, issue }], `issue` the
// `#n` refs the step names ('' without one)
function orderSteps(text) {
  const lines = String(text ?? '').split('\n');
  const at = lines.findIndex((l) => ORDER.includes(l.trim()));
  if (at < 0) return [];
  const steps = [];
  for (let i = at + 1; i < lines.length && !/^#{1,2}\s/.test(lines[i]); i += 1) {
    const m = /^(\d+)[.)]\s+(.+?)\s*$/.exec(lines[i]);
    if (m) steps.push({ step: `${steps.length + 1}. ${m[2].replace(/\.$/, '')}`, issue: [...m[2].matchAll(/#(\d+)\b/g)].map((x) => `#${x[1]}`).join(', ') });
  }
  return steps;
}

// #313 the rows of the Progress table a plan without one gets: one per numbered step of its order of work,
// else one per issue of the run
function progressSteps(text, issues) {
  const steps = orderSteps(text);
  if (steps.length) return steps;
  return (Array.isArray(issues) ? issues : [issues]).flatMap((x) => {
    const [n] = issueNumbers([x]);
    const title = x && typeof x === 'object' ? String(x.title || '').trim() : '';
    return n ? [{ issue: `#${n}`, title }] : [];
  }).map((s, i) => ({ step: `${i + 1}. ${s.title || s.issue}`, issue: s.issue }));
}

// #313 the plan with a Progress table built from `steps` when it has no row (unchanged when it has rows, or
// when there is no step): at the end of the plan, or under its `## Progress` heading when it has one
function withProgressTable(text, lang, steps) {
  if (text === null || !steps.length || DocModel.progressRows(text).length) return text;
  const [heading, ...head] = PROGRESS[lang];
  const table = [...head, ...steps.map((s) => `| ${cell(s.step)} | ${WORDS[lang].notStarted} |  |  | ${cell(s.issue)} |`)];
  const lines = text.replace(/\n*$/, '').split('\n');
  const at = lines.findIndex((l) => [PROGRESS.en[0], PROGRESS.pt[0]].includes(l.trim()));
  if (at < 0) return `${[...lines, '', heading, '', ...table].join('\n')}\n`;
  // a Progress heading with no rows: its prose stays under the new table, an empty table gives way to it
  let end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
  if (end < 0) end = lines.length;
  const prose = lines.slice(at + 1, end).filter((l) => !/^\s*\|/.test(l)).join('\n').trim();
  lines.splice(at + 1, end - at - 1, '', ...table, ...(prose ? ['', prose] : []), ...(end < lines.length ? [''] : []));
  return `${lines.join('\n')}\n`;
}

// the plan's text with the rows `ks` of Progress done (#342 every step of the run), the number of each `fill`
// in its row's Issue cell, and `status: built` when every row is
function markProgress(text, { rows: ks, fill }, values, w) {
  if (text === null || !ks.length) return text;
  const rows = DocModel.progressRows(text);
  const column = issueColumn(text, rows);
  const lines = text.split('\n');
  for (const k of ks.filter((i) => rows[i])) {
    const c = [...rows[k].cells];
    const issue = fill.find((f) => f.k === k);
    if (issue && column > 0 && column < c.length && !String(c[column] ?? '').trim()) c[column] = issue.issue;
    lines[rows[k].index] = `| ${[c[0], w.done, cell(values.run), cell(values.ref), ...c.slice(4)].join(' | ')} |`;
  }
  const next = lines.join('\n');
  return DocModel.planBuilt(next) ? DocModel.setFrontMatter(next, { status: 'built' }) : next;
}

// the evidence table's header with the Screenshots and Axe columns (a 4-column skeleton gets them)
function widenHeader(text, lang) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => SUITE.includes(l.trim()));
  if (at < 0) return text;
  const head = lines.findIndex((l, i) => i > at && /^\s*\|/.test(l));
  if (head < 0 || lines.slice(at + 1, head).some((l) => /^#{1,2}\s/.test(l))) return text;
  if (lines[head].split('|').length - 2 >= 6) return text;
  lines.splice(head, 2, ...HEADER[lang]);
  return lines.join('\n');
}

// test.md (EN or pt-BR) with the run's row, its images listed and `status: collecting`
function recordTest(text, lang, row, images, run, date) {
  if (text === null) return null;
  let next = widenHeader(text, lang);
  if (!next.includes(`| ${run} |`)) {
    const added = DocModel.addTableRow(next, SUITE, row);
    next = added === next ? `${next.replace(/\n*$/, '\n')}\n${SUITE[lang === 'en' ? 0 : 1]}\n\n${HEADER[lang].join('\n')}\n${row}\n` : added;
  }
  if (images.length) {
    const lines = next.split('\n');
    const at = lines.findIndex((l) => SHOTS.includes(l.trim()));
    const shown = images.filter((img) => !next.includes(`](images/${img.name})`)).map((img) => `- ${run}: ![${cell(img.caption || img.name)}](images/${img.name})`);
    if (at < 0) lines.push('', SHOTS[lang === 'en' ? 0 : 1], '', ...shown);
    else {
      let end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
      if (end < 0) end = lines.length;
      while (end > at + 1 && !lines[end - 1].trim()) end -= 1;
      lines.splice(end, 0, '', ...shown);
    }
    next = lines.join('\n');
  }
  const fm = DocModel.frontMatter(next);
  return DocModel.setFrontMatter(next, { status: 'collecting', ...(fm.date ? {} : { date }) });
}

const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

// test.md / test.pt-BR.md of an item that has none (the pre-flow writes intent, spec and plan only):
// the skeleton of docs/work/<item>/test.md, `status: not started`, titled after the plan
const SKELETON = {
  en: { title: 'Test', evidence: 'evidence', intro: 'The evidence the runs produce: each successful Code & Build run adds its row (sdlc-record); the Test workflow adds the summary and ends at the code owner\'s gate.', evals: ['## Evals', 'Only in the Full work model: the evals\' result.'], shots: 'The original/modified pairs of the runs, with the axe checks.', nothing: 'nothing yet' },
  pt: { title: 'Teste', evidence: 'evidências', intro: 'As evidências que as runs produzem: cada run de Code & Build com sucesso acrescenta sua linha (sdlc-record); o workflow de Test acrescenta o resumo e termina no gate do code owner.', evals: ['## Evals', 'Só no modelo de trabalho Full: o resultado dos evals.'], shots: 'Os pares original/modificado das runs, com as checagens de axe.', nothing: 'nada ainda' },
};
function testSkeleton(name, planText, lang, date, { docsRepo = false } = {}) {
  const s = SKELETON[lang];
  const title = (/^# (?:Plan: |Plano: )?(.+)$/m.exec(planText || '') || [])[1] || name;
  return [
    '---', `item: ${name}`, `${docsRepo ? 'doc_stage' : 'stage'}: test`, 'status: not started', `date: ${date}`,
    lang === 'en' ? 'translation: test.pt-BR.md' : 'source: test.md', '---', '',
    `# ${s.title}: ${title.trim()} ${s.evidence}`, '', s.intro, '',
    SUITE[lang === 'en' ? 0 : 1], '', HEADER[lang][0], HEADER[lang][1], `| — | — | — | — | — | ${s.nothing} |`, '',
    SHOTS[lang === 'en' ? 0 : 1], '', s.shots, '', s.evals[0], '', s.evals[1], '',
  ].join('\n');
}

// the screenshots to copy: absolute paths, or relative to the Code & Build run's folder; a name an earlier
// run's image has already (another content in images/) gets the run's id in front, never overwritten
function collectImages(shots, runDir, notes, { folder, run } = {}) {
  const taken = (name, from) => {
    const there = folder ? path.join(folder, 'images', name) : null;
    return !!there && fs.existsSync(there) && !fs.readFileSync(there).equals(fs.readFileSync(from));
  };
  return (Array.isArray(shots) ? shots : []).map((s) => (typeof s === 'string' ? { path: s } : s || {}))
    .map((s) => ({ ...s, from: path.isAbsolute(String(s.path || '')) ? s.path : (runDir && s.path ? path.join(runDir, s.path) : null) }))
    .filter((s) => {
      const ok = s.from && fs.existsSync(s.from);
      if (!ok && s.path) notes.push(`screenshot not found: ${s.path}`);
      return ok;
    })
    .map((s) => {
      const base = path.basename(s.from);
      return { from: s.from, name: taken(base, s.from) ? `${String(run).replace(/[^\w.-]+/g, '-')}-${base}` : base, caption: s.caption || '' };
    });
}

// DocModel's lint of the documents about to be written (a docs commit runs no tests, #695)
function lintRecorded(next, folder, images, rel) {
  const exists = (target) => images.some((i) => `images/${i.name}` === target) || fs.existsSync(path.join(folder, target));
  const problems = [];
  const lint = (file, kind, source) => {
    if (next[file] === null || next[file] === undefined) return;
    const md = next[file];
    const found = source ? DocModel.lintTranslation(next[source], md) : DocModel.lintDoc({ kind, markdown: md, exists }).problems;
    problems.push(...found.map((p) => ({ file: rel(file), ...p })));
  };
  lint('plan.md', 'plan');
  lint('plan.pt-BR.md', 'plan', 'plan.md');
  lint('test.md', 'test');
  if (next['test.md'] !== null) lint('test.pt-BR.md', 'test', 'test.md');
  return problems;
}

// writes the changed documents, copies the images, then ONE commit (on `branch` when detached)
async function writeAndCommit(repoDir, { folder, rel, next, original, images = [], branch, message }) {
  const files = [];
  for (const [file, text] of Object.entries(next)) {
    if (text === null || text === original[file]) continue;
    fs.writeFileSync(path.join(folder, file), text);
    files.push(rel(file));
  }
  if (images.length) fs.mkdirSync(path.join(folder, 'images'), { recursive: true });
  for (const img of images) {
    fs.copyFileSync(img.from, path.join(folder, 'images', img.name));
    files.push(rel(`images/${img.name}`));
  }
  if (!files.length) return { files, commit: null };
  if (branch && !(await git(['symbolic-ref', '-q', 'HEAD'], repoDir).catch(() => ''))) await git(['switch', '-q', '-c', branch], repoDir);
  await git(['add', '--', ...files], repoDir);
  await git([...(await identityArgs(repoDir)), '-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', message, '--', ...files], repoDir);
  return { files, commit: await git(['rev-parse', 'HEAD'], repoDir) };
}

// recordDocs' plans: #313 a plan written without a Progress table gets one (its order of work, else the run's
// issues), the translation the same rows (its own step texts when it has as many steps); #342 the Progress rows
// of the run's issues (the same rows, by order, in the translation; #358 its step names match titles too).
// `notes` gets what the record says about the table.
function planProgress(original, issues, rel, notes) {
  const steps = progressSteps(original['plan.md'], issues);
  const stepsPt = orderSteps(original['plan.pt-BR.md']);
  const plan = withProgressTable(original['plan.md'], 'en', steps);
  const planPt = withProgressTable(original['plan.pt-BR.md'], 'pt', stepsPt.length === steps.length ? stepsPt : steps);
  const progress = DocModel.progressRows(plan);
  const marked = runRows(progress, issues, issueColumn(plan, progress), planPt === null ? [] : DocModel.progressRows(planPt));
  if (!progress.length) notes.push(`${rel('plan.md')} has no Progress table`);
  else if (plan !== original['plan.md']) notes.push(`${rel('plan.md')} had no Progress table: added it (${progress.length} row(s))`);
  if (progress.length && marked.unmatched.length) notes.push(`no Progress row is the step of ${marked.unmatched.map((n) => `#${n}`).join(', ')}`);
  else if (progress.length && !marked.rows.length) notes.push('every Progress row is done already');
  return { plan, planPt, marked };
}

async function recordDocs(repoDir, { item, run, merged_commit: mergedCommit, pr_url: prUrl, issues, evidence, runDir, branch, date, folder: docsFolder, docsRepo } = {}) {
  const where = String(docsFolder || DOCS_FOLDER).replace(/\\/g, '/').replace(/\/+$/, '');
  const name = workItemFolder(repoDir, item, where); // #182 an issue filed before the rename names the old id
  if (!DocModel.isItemName(name)) throw new Error(`Not a work item of ${where}: ${name}`);
  const runId = String(run ?? '').trim();
  if (!runId) throw new Error('record_docs needs the Code & Build run it records.');
  const folder = path.join(repoDir, ...where.split('/'), name);
  const rel = (f) => `${where}/${name}/${f}`;
  const original = Object.fromEntries(['plan.md', 'plan.pt-BR.md', 'test.md', 'test.pt-BR.md', 'intent.md', 'intent.pt-BR.md'].map((f) => [f, readText(path.join(folder, f))]));
  if (original['plan.md'] === null) throw new Error(`No plan for ${name}: ${rel('plan.md')} is missing.`);
  const ev = evidence && typeof evidence === 'object' ? evidence : {};
  const day = date || new Date().toISOString().slice(0, 10);
  const notes = [];
  const images = collectImages(ev.screenshots, runDir, notes, { folder, run: runId });
  // an item the pre-flow wrote without test.md: both from the skeleton (written with the row, one commit)
  const base = { 'test.md': original['test.md'], 'test.pt-BR.md': original['test.pt-BR.md'] };
  if (base['test.md'] === null) {
    base['test.md'] = testSkeleton(name, original['plan.md'], 'en', day, { docsRepo });
    base['test.pt-BR.md'] = testSkeleton(name, original['plan.md'], 'pt', day, { docsRepo });
    notes.push(`${rel('test.md')} created from the skeleton`);
  }

  const { plan, planPt, marked } = planProgress(original, issues, rel, notes);
  const ref = [mergedCommit ? String(mergedCommit).slice(0, 7) : '', prUrl || ''].filter(Boolean).join(', ') || '—';
  const next = {
    'plan.md': markProgress(plan, marked, { run: runId, ref }, WORDS.en),
    'plan.pt-BR.md': markProgress(planPt, marked, { run: runId, ref }, WORDS.pt),
  };
  // the evidence row, EN and pt-BR
  const row = (w) => `| ${[cell(runId), countsCell(ev.suite, w), countsCell(ev.e2e, w), screensCell(images.map((i) => i.name), ev.screenshots_reason, w), axeCell(ev.axe, w), resultCell(ev, w)].join(' | ')} |`;
  next['test.md'] = recordTest(base['test.md'], 'en', row(WORDS.en), images, runId, day);
  next['test.pt-BR.md'] = recordTest(base['test.pt-BR.md'], 'pt', row(WORDS.pt), images, runId, day);
  // #290 the initiative's stage, in the same commit
  next['intent.md'] = withStage(original['intent.md'], next['plan.md'], WORDS.en);
  next['intent.pt-BR.md'] = withStage(original['intent.pt-BR.md'], next['plan.pt-BR.md'] ?? next['plan.md'], WORDS.pt);

  // DocModel's lint before anything is written (a docs commit runs no tests, #695)
  const problems = lintRecorded(next, folder, images, rel);
  const built = DocModel.frontMatter(next['plan.md']).status === 'built';
  const out = { kind: 'record_docs', item: name, run: runId, built, notes };
  if (problems.length) {
    return { ...out, status: 'invalid', commit: null, files: [], problems, message: `Nothing recorded: DocModel's lint found ${problems.length} problem(s) in the documents of ${name}.` };
  }

  // write, copy the images, ONE commit
  const { files, commit } = await writeAndCommit(repoDir, { folder, rel, next, original, images, branch, message: `docs(${name}): record run ${runId}` });
  if (!commit) return { ...out, status: 'recorded', commit: null, files, problems, message: `Nothing to record for run ${runId}: the documents of ${name} have it already.` };
  return {
    ...out, status: 'recorded', commit, files, problems,
    message: `Recorded run ${runId} in ${name}: ${files.length} file(s)${built ? ', the plan is built' : ''}${notes.length ? ` (${notes.join('; ')})` : ''}.`,
  };
}

// The Test workflow's own record (sdlc-test): test.md and test.pt-BR.md get `status` and the run's
// summary under `## Summary` / `## Resumo` (replaced at each run), DocModel's lint before ONE commit.
const STAGE_STATUSES = ['in review', 'passed', 'failed'];
const SUMMARY = { en: '## Summary', pt: '## Resumo' };

function withSummary(text, lang, summary) {
  const lines = text.replace(/\n*$/, '').split('\n');
  const at = lines.findIndex((l) => l.trim() === SUMMARY[lang]);
  const block = [SUMMARY[lang], '', ...String(summary).trim().split('\n')];
  if (at < 0) return `${[...lines, '', ...block].join('\n')}\n`;
  let end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
  if (end < 0) end = lines.length;
  lines.splice(at, end - at, ...block, ...(end < lines.length ? [''] : []));
  return `${lines.join('\n')}\n`;
}

// #303 the documents checkout on another branch (or detached): a temporary worktree of refs/heads/<docsBranch>,
// so the commit lands on the branch push_docs pushes and the owner's checkout is left as it was
async function onDocsBranch(repoDir, docsBranch, record) {
  const current = await git(['symbolic-ref', '-q', '--short', 'HEAD'], repoDir).catch(() => '');
  if (current.trim() === docsBranch) return record(repoDir);
  if (!(await git(['rev-parse', '-q', '--verify', `refs/heads/${docsBranch}`], repoDir).catch(() => ''))) throw new Error(`The documents repository has no branch ${docsBranch}.`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-docs-'));
  try {
    await git(['worktree', 'add', '-q', tmp, docsBranch], repoDir);
    return await record(tmp);
  } finally {
    await git(['worktree', 'remove', '--force', tmp], repoDir).catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
    await git(['worktree', 'prune'], repoDir).catch(() => {});
  }
}

async function recordStage(repoDir, { item, status, summary, branch, date, folder: docsFolder, docsBranch } = {}) {
  if (docsBranch) return onDocsBranch(repoDir, docsBranch, (dir) => recordStage(dir, { item, status, summary, date, folder: docsFolder }));
  const where = String(docsFolder || DOCS_FOLDER).replace(/\\/g, '/').replace(/\/+$/, '');
  const name = workItemFolder(repoDir, item, where);
  const day = date || new Date().toISOString().slice(0, 10);
  if (!DocModel.isItemName(name)) throw new Error(`Not a work item of ${where}: ${name}`);
  const wanted = String(status ?? '').trim();
  if (!STAGE_STATUSES.includes(wanted)) throw new Error(`Not a Test stage status: ${wanted} (${STAGE_STATUSES.join(', ')})`);
  const folder = path.join(repoDir, ...where.split('/'), name);
  const rel = (f) => `${where}/${name}/${f}`;
  const original = { 'test.md': readText(path.join(folder, 'test.md')), 'test.pt-BR.md': readText(path.join(folder, 'test.pt-BR.md')) };
  if (original['test.md'] === null) throw new Error(`No test document for ${name}: ${rel('test.md')} is missing.`);
  const next = {};
  for (const [file, lang] of [['test.md', 'en'], ['test.pt-BR.md', 'pt']]) {
    if (original[file] === null) continue;
    const text = String(summary ?? '').trim() ? withSummary(original[file], lang, summary) : original[file];
    // DocModel's lint needs a `date`: a skeleton without one gets the day (as recordTest does)
    next[file] = DocModel.setFrontMatter(text, { status: wanted, ...(DocModel.frontMatter(text).date ? {} : { date: day }) });
  }
  const exists = (target) => fs.existsSync(path.join(folder, target));
  const problems = [
    ...DocModel.lintDoc({ kind: 'test', markdown: next['test.md'], exists }).problems.map((p) => ({ file: rel('test.md'), ...p })),
    ...(next['test.pt-BR.md'] ? DocModel.lintTranslation(next['test.md'], next['test.pt-BR.md']).map((p) => ({ file: rel('test.pt-BR.md'), ...p })) : []),
  ];
  const base = { kind: 'record_docs', item: name, status_set: wanted, problems };
  if (problems.length) return { ...base, status: 'invalid', commit: null, files: [], message: `Nothing recorded: DocModel's lint found ${problems.length} problem(s) in the test documents of ${name}.` };
  const { files, commit } = await writeAndCommit(repoDir, { folder, rel, next, original, branch, message: `docs(${name}): test stage ${wanted}` });
  if (!commit) return { ...base, status: 'recorded', commit: null, files, message: `${rel('test.md')} is ${wanted} already.` };
  return { ...base, status: 'recorded', commit, files, message: `The Test stage of ${name} is ${wanted}: ${files.length} file(s).` };
}

// #304 sdlc-release's `type: record_release`: the initiative (intent.md and intent.pt-BR.md, whose front matter lists
// its `issues:`) gets `stage: released` and `release: "<version>"` when the release holds its last issue: every
// listed issue is in `issues` or its Progress row (plan.md) is done, and at least one is in `issues`. Else nothing
// changes (skipped). DocModel's lint first, then ONE commit `docs(<item>): released <version>`.
async function recordRelease(repoDir, { item, version, issues, branch, folder: docsFolder, docsBranch } = {}) {
  if (docsBranch) return onDocsBranch(repoDir, docsBranch, (dir) => recordRelease(dir, { item, version, issues, folder: docsFolder }));
  const where = String(docsFolder || DOCS_FOLDER).replace(/\\/g, '/').replace(/\/+$/, '');
  const name = workItemFolder(repoDir, item, where);
  if (!DocModel.isItemName(name)) throw new Error(`Not a work item of ${where}: ${name}`);
  const released = String(version ?? '').trim();
  const folder = path.join(repoDir, ...where.split('/'), name);
  const rel = (f) => `${where}/${name}/${f}`;
  const original = Object.fromEntries(['intent.md', 'intent.pt-BR.md', 'plan.md'].map((f) => [f, readText(path.join(folder, f))]));
  const base = { kind: 'record_release', item: name, version: released, problems: [] };
  const skipped = (message) => ({ ...base, status: 'skipped', commit: null, files: [], message });
  if (!released) return skipped(`No version shipped ${name} yet: its initiative keeps its stage.`);
  if (original['intent.md'] === null) return skipped(`${rel('intent.md')} is missing: no initiative to mark released.`);
  const listed = listedIssues(original['intent.md']).map((r) => r.number);
  if (!listed.length) return skipped(`${rel('intent.md')} lists no issues: no initiative to mark released.`);
  if (String(DocModel.frontMatter(original['intent.md']).stage || '').trim() === 'released') return skipped(`${name} is released already.`);
  const shipped = issueNumbers(issues);
  const progress = original['plan.md'] === null ? [] : DocModel.progressRows(original['plan.md']);
  const column = issueColumn(original['plan.md'], progress);
  const done = (n) => progress.some((r) => DocModel.rowDone(r) && rowNamesIssue(r, new Set([n]), column));
  const pending = listed.filter((n) => !shipped.has(n) && !done(n));
  if (!listed.some((n) => shipped.has(n))) return skipped(`${released} holds none of ${name}'s issues: its initiative keeps its stage.`);
  if (pending.length) return skipped(`${name} still has ${pending.map((n) => `#${n}`).join(', ')} to ship: its initiative keeps its stage.`);
  // quoted: a version such as 1.10 is no YAML number
  const fields = { stage: 'released', release: `"${released.replace(/"/g, "'")}"` };
  const next = {
    'intent.md': DocModel.setFrontMatter(original['intent.md'], fields),
    'intent.pt-BR.md': original['intent.pt-BR.md'] === null ? null : DocModel.setFrontMatter(original['intent.pt-BR.md'], fields),
  };
  const exists = (target) => fs.existsSync(path.join(folder, target));
  const problems = [
    ...DocModel.lintDoc({ kind: 'intent', markdown: next['intent.md'], exists }).problems.map((p) => ({ file: rel('intent.md'), ...p })),
    ...(next['intent.pt-BR.md'] ? DocModel.lintTranslation(next['intent.md'], next['intent.pt-BR.md']).map((p) => ({ file: rel('intent.pt-BR.md'), ...p })) : []),
  ];
  if (problems.length) return { ...base, status: 'invalid', commit: null, files: [], problems, message: `Nothing recorded: DocModel's lint found ${problems.length} problem(s) in the intent of ${name}.` };
  const { files, commit } = await writeAndCommit(repoDir, { folder, rel, next, original, branch, message: `docs(${name}): released ${released}` });
  return { ...base, status: 'recorded', commit, files, message: `${name} is released in ${released}: ${files.length} file(s).` };
}

// The write of a `type: record_docs` step (runRecordDocsStep): with `stage`, sdlc-test's stage record, #303 in the
// documents checkout `docsRepo` when set (on its branch `docsBranch`, default main); else the run's record in
// worktreeDir, reading the run's `inputs` (merged_commit, pr_url, issues, evidence) and its folder under `runsDir`.
/** @param {string} worktreeDir @param {{ stage?: string, summary?: string, docsRepo?: string, docsBranch?: any, item?: string, run?: string, branch?: string, folder?: string, inputs?: Record<string, any>, runsDir?: string }} [options] */
function recordStep(worktreeDir, { stage, summary, docsRepo, docsBranch, item, run, branch, folder, inputs = {}, runsDir } = {}) {
  if (stage) return recordStage(docsRepo || worktreeDir, { item, status: stage, summary, branch, folder, docsBranch: docsRepo ? String(docsBranch || '').trim() || 'main' : '' });
  return recordDocs(worktreeDir, {
    item, run, branch, folder, docsRepo: !!docsRepo, merged_commit: inputs.merged_commit, pr_url: inputs.pr_url, issues: inputs.issues, evidence: inputs.evidence,
    runDir: run && runsDir ? path.join(runsDir, run) : null,
  });
}

module.exports = {
  recordDocs,
  recordRelease,
  recordStage,
  recordStep,
  STAGE_STATUSES,
};
