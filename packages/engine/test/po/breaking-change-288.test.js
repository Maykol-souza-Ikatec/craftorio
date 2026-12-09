// #288: a breaking change as a modifier of feat/fix/refactor/build (`feat!`), checked without a whole run (the
// whole mock run is test/slow/breaking-change-288.slow.test.js). Acceptance tests written before the code: every
// workflow and module is loaded inside each test.
// Contract assumed by these tests (chosen here, the developer implements it):
// - fragments/breaking-pipeline.yaml: the shared step set, used (`fragment: breaking-pipeline`) by feature.yaml,
//   fix.yaml, refactor.yaml, deps.yaml and ci.yaml. Its steps, in each of them:
//   - `migration_notes`: an agent step whose output_schema requires `migration_notes` (what users must change);
//     its prompt also asks for a deprecation where possible, the docs updated and the commit's `!` with a
//     `BREAKING CHANGE:` footer;
//   - `breaking_gate`: a human_approval whose message shows steps.migration_notes.output.migration_notes, always
//     before the run lands (push_main, resolve_merge, ci, pr_open, merge).
//   - the run enters migration_notes only through a transition whose `when` reads `breaking`.
// - each of those workflows has the input `breaking` (boolean, default false); the engine's template context
//   has `breaking`, true when inputs.breaking is or a run issue carries the `breaking` label.
// - commitPrefix (conventional-commits.js, the templates' commit_prefix) adds `!` for an issue labelled `breaking`.
// - review of #288: the label's real path is kept: backlog.js recordedIssues and withComplexityLabels keep an
//   issue's `breaking` label (breakingRun then true, the commit prefix with `!`), and the Product Owner's filing
//   (po-draft-command.js 'create') creates the `breaking` label on a repository that lacks it, as `type:<t>`.
// - issue.yaml: the input `breaking` (boolean, default false, label "Breaking change": the New issue form's
//   checkbox in the Start panel); the writer's prompt
//   then asks for the `breaking` label.
// - Product Owner triage (domains/po/po-issue-type.js): DRAFT_SCHEMA has `breaking` (boolean), RULE names it,
//   draftType returns `breaking: true` for a draft marked breaking or labelled `breaking`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const loadWorkflow = (name) => require('../../engine/workflow').loadWorkflow(path.join(root, 'workflows', `${name}.yaml`));
const { render } = require('../../engine/workflow');
const CARRIERS = ['feature', 'fix', 'refactor', 'deps', 'ci'];
// the steps where the change lands (resolve_merge is not one: it resolves a refused merge and may send the run
// back to the developer, so the run meets the gate again, review finding of #288)
const LANDING = ['push_main', 'ci', 'pr_open', 'merge'];
const stepOf = (wf, id, name) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/${name}.yaml`);
  return step;
};
const targets = (step) => [
  ...(step.transitions || []).flatMap((tr) => [tr.goto, tr.on_error, tr.on_exhausted]),
  step.on_error, step.on_exhausted,
].filter((id) => typeof id === 'string');
function reachable(wf, from) {
  const byId = new Map(wf.steps.map((s) => [s.id, s]));
  const seen = new Set();
  const todo = [from];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    todo.push(...targets(byId.get(id)));
  }
  return seen;
}
const textOf = (step) => [step.message, step.summary, step.prompt].filter(Boolean).join('\n');

// ---- the shared step set ----------------------------------------------------------------------------------

test('#288 the breaking steps are one shared step set (fragments/breaking-pipeline.yaml) used by feature, fix, refactor, deps and ci', () => {
  assert.equal(fs.existsSync(path.join(root, 'fragments', 'breaking-pipeline.yaml')), true, 'fragments/breaking-pipeline.yaml');
  const using = CARRIERS.filter((n) => /fragment:\s*breaking-pipeline\b/.test(fs.readFileSync(path.join(root, 'workflows', `${n}.yaml`), 'utf8')));
  assert.deepEqual(using, CARRIERS);
});

for (const name of CARRIERS) {
  test(`#288 ${name}.yaml: the input \`breaking\` is a boolean, off by default`, () => {
    const wf = loadWorkflow(name);
    const input = wf.inputs?.breaking;
    assert.deepEqual([input?.type, input?.default], ['boolean', false]);
  });

  test(`#288 ${name}.yaml: a breaking run writes migration notes (deprecation, docs, the commit's ! and BREAKING CHANGE: footer)`, () => {
    const wf = loadWorkflow(name);
    const step = stepOf(wf, 'migration_notes', name);
    assert.equal(step.type === undefined || step.type === 'agent', true, `migration_notes type: ${step.type}`);
    assert.equal((step.output_schema?.required || []).includes('migration_notes'), true, 'output_schema requires migration_notes');
    const text = textOf(step);
    assert.deepEqual(
      [/deprecat/i.test(text), /docs|documentation/i.test(text), /BREAKING CHANGE:/.test(text)],
      [true, true, true],
    );
  });

  test(`#288 ${name}.yaml: migration notes are added only when the run is breaking (every way in reads \`breaking\`)`, () => {
    const wf = loadWorkflow(name);
    stepOf(wf, 'migration_notes', name);
    const into = wf.steps.flatMap((s) => (s.transitions || []).filter((tr) => tr.goto === 'migration_notes').map((tr) => ({ from: s.id, when: String(tr.when || '') })));
    assert.notDeepEqual(into, [], 'some step leads to migration_notes');
    assert.deepEqual(into.filter((tr) => !/\bbreaking\b/.test(tr.when)).map((tr) => tr.from), []);
  });

  test(`#288 ${name}.yaml: a human gate shows the migration notes and comes before the run lands`, () => {
    const wf = loadWorkflow(name);
    const gate = stepOf(wf, 'breaking_gate', name);
    assert.equal(gate.type, 'human_approval');
    assert.match(textOf(gate), /steps\.migration_notes\.output\.migration_notes/);
    assert.equal(reachable(wf, 'migration_notes').has('breaking_gate'), true, 'migration_notes leads to breaking_gate');
    const landing = LANDING.filter((id) => wf.steps.some((s) => s.id === id));
    assert.notDeepEqual(landing, [], 'the workflow has a landing step');
    const after = reachable(wf, 'breaking_gate');
    assert.equal(landing.some((id) => after.has(id)), true, `breaking_gate leads to one of ${landing.join(', ')}`);
    // (a second pass through the gate after a refused merge or a red CI is allowed: the order is checked by the
    // whole mock run, test/slow/breaking-change-288.slow.test.js)
  });
}

// ---- the commit's `!` -------------------------------------------------------------------------------------

test('#288 the commit prefix of a run whose issue is labelled breaking carries the `!`', () => {
  const { commitPrefix } = require('../../engine/conventional-commits');
  assert.deepEqual(
    [
      commitPrefix({ issues: [{ labels: ['type:feat', 'breaking'] }], workflow: 'feature' }),
      commitPrefix({ issues: [{ labels: [{ name: 'type:refactor' }, { name: 'area:engine' }, { name: 'Breaking change' }] }], workflow: 'refactor' }),
      commitPrefix({ issues: [{ labels: ['type:fix'] }, { labels: ['breaking'] }], workflow: 'fix' }),
    ],
    ['feat!', 'refactor(engine)!', 'fix!'],
  );
});

test('#288 the commit prefix of a run with no breaking issue has no `!`', () => {
  const { commitPrefix } = require('../../engine/conventional-commits');
  assert.deepEqual(
    [commitPrefix({ issues: [{ labels: ['type:feat', 'area:ui'] }], workflow: 'feature' }), commitPrefix({ issues: ['https://github.com/o/r/issues/1'], workflow: 'fix' })],
    ['feat(ui)', 'fix'],
  );
});

// ---- the label's real path: backlog → the run's recorded issues → ctx.breaking and the commit's `!` -----------
// (domains/backlog/backlog.js recordedIssues / withComplexityLabels keep the labels a run reads, #147/#279; the
// run's `breaking` is conventional-commits.js breakingRun, the templates' `breaking`)

const tmpDir = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

test('#288 a run started from an issue labelled breaking records the label, so the run is breaking and its commits carry the `!`', () => {
  const backlog = require('../../domains/backlog/backlog');
  const { breakingRun, commitPrefix } = require('../../engine/conventional-commits');
  const [recorded] = backlog.recordedIssues([
    { number: 7, url: 'https://github.com/o/r/issues/7', title: 'Rename the run API', labels: [{ name: 'type:feat' }, { name: 'breaking' }, { name: 'impact:3' }] },
  ]);
  assert.deepEqual(
    [(recorded.labels || []).includes('breaking'), breakingRun({ inputs: {}, issues: [recorded] }), commitPrefix({ issues: [recorded], workflow: 'feature' })],
    [true, true, 'feat!'],
  );
});

test('#288 a ref without labels takes its synced issue\'s `breaking` label, even when it already has a type and a complexity', (t) => {
  const backlog = require('../../domains/backlog/backlog');
  const { breakingRun } = require('../../engine/conventional-commits');
  const dir = tmpDir(t, 'breaking-288-');
  fs.writeFileSync(path.join(dir, 'p1.json'), JSON.stringify({ issues: [
    { number: 1, url: 'https://x/1', title: 'a', labels: [{ name: 'type:feat' }, { name: 'breaking' }, { name: 'complexity:2' }] },
    { number: 2, url: 'https://x/2', title: 'b', labels: [{ name: 'type:refactor' }, { name: 'breaking' }] },
  ] }));
  const out = backlog.withComplexityLabels(dir, 'p1', [
    { number: 1, url: 'https://x/1', title: 'a' },
    { number: 2, url: 'https://x/2', title: 'b', labels: ['type:refactor', 'complexity:1'] },
  ]);
  assert.deepEqual(
    out.map((r) => [(r.labels || []).includes('breaking'), breakingRun({ inputs: {}, issues: [r] })]),
    [[true, true], [true, true]],
  );
});

test('#288 a run whose issues are not breaking (and no input) is not breaking', () => {
  const backlog = require('../../domains/backlog/backlog');
  const { breakingRun } = require('../../engine/conventional-commits');
  const recorded = backlog.recordedIssues([{ number: 3, url: 'u3', title: 'Add a filter', labels: [{ name: 'type:feat' }] }]);
  assert.deepEqual([breakingRun({ inputs: { breaking: false }, issues: recorded }), breakingRun({ inputs: {}, issues: [] })], [false, false]);
});

// ---- filed by the Product Owner: the `breaking` label exists on the repository ------------------------------
// (po-draft-command.js draftCommand 'create', gh faked at the exec boundary as po-issue-type-277.test.js does)

function fakeGh(labels) {
  const calls = [];
  const exec = async (cli, args) => {
    calls.push(`${cli} ${args.join(' ')}`);
    if (args[0] === 'label' && args[1] === 'list') return JSON.stringify(labels.map((name) => ({ name })));
    if (args[0] === 'issue' && args[1] === 'create') return 'https://github.com/example/repo/issues/42\n';
    return '';
  };
  return { exec, calls };
}
const labelsOf = (command) => command.args.flatMap((a, i) => (command.args[i - 1] === '--label' ? String(a).split(',') : []));

test('#288 GitHub, the repository lacks `breaking`: filing a breaking draft creates the label, the issue carries it', async (t) => {
  const { draftCommand } = require('../../domains/po/po-draft-command');
  const gh = fakeGh(['impact:3', 'type:feat']);
  const dir = tmpDir(t, 'po-288-');
  const out = await draftCommand({
    action: 'create', issue: { draft: { title: 'Rename the run API', body: '## Tasks\n- [ ] Rename', labels: ['impact:3', 'breaking'], related: [], type: 'feat', breaking: true } },
    preview: false, platform: 'github', repo: 'https://github.com/example/repo', backlogDir: dir, projectId: 'demo', dir, stamp: '20261206-1200', issuesLanguage: null, exec: gh.exec,
  });
  assert.deepEqual(
    [gh.calls.filter((c) => /^gh label create breaking\b/.test(c)).length, labelsOf(out.command).includes('breaking'), (out.skippedLabels || []).includes('breaking')],
    [1, true, false],
  );
});

// ---- marked at creation and at triage ----------------------------------------------------------------------

test('#288 issue.yaml: the New issue run takes `breaking` (boolean, off by default) and then asks the writer for the `breaking` label', () => {
  const wf = loadWorkflow('issue');
  assert.deepEqual([wf.inputs?.breaking?.type, wf.inputs?.breaking?.default, wf.inputs?.breaking?.label], ['boolean', false, 'Breaking change']);
  const write = stepOf(wf, 'write', 'issue');
  const scope = (breaking) => ({
    inputs: { ...Object.fromEntries(Object.entries(wf.inputs).map(([k, v]) => [k, v?.default])), request: 'Rename the run API', project_path: '/repos/demo', issue_type: 'feat', breaking },
    steps: Object.fromEntries(wf.steps.map((s) => [s.id, { output: null, outputs: [], visits: 0 }])),
    vars: {}, feedback: [], choice: null, run_dir: '/runs/r', run_id: 'r',
  });
  const on = render(String(write.prompt), scope(true));
  const off = render(String(write.prompt), scope(false));
  assert.deepEqual([/`breaking`/.test(on), /`breaking`/.test(off)], [true, false]);
});

test('#288 Product Owner triage: the draft schema and rule name `breaking`', () => {
  const { DRAFT_SCHEMA, RULE } = require('../../domains/po/po-issue-type');
  assert.deepEqual([DRAFT_SCHEMA.breaking?.type, /`breaking`/.test(RULE)], ['boolean', true]);
});

test('#288 Product Owner triage: a draft marked breaking, or labelled `breaking`, is read as breaking; another is not', () => {
  const { draftType } = require('../../domains/po/po-issue-type');
  assert.deepEqual(
    [
      draftType({ type: 'feat', type_reason: 'New API', breaking: true }, []).breaking,
      draftType({ type: 'fix' }, ['breaking']).breaking,
      Boolean(draftType({ type: 'fix', type_reason: 'Crash' }, ['impact:3']).breaking),
    ],
    [true, true, false],
  );
});
