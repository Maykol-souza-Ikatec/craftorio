// #288: a breaking issue shown and marked in the Backlog. Contract the developer provides (chosen here):
// - views/backlog/backlog-issue-type.js typeChip(issue) also renders a breaking badge,
//   data-testid="issue-breaking-badge", for an issue IssueTypes.isBreakingIssue reads as breaking (Backlog rows
//   and roadmap items already draw typeChip, #277); none for another issue.
// The New issue form's "Breaking change" checkbox is the issue workflow's input `breaking` (checked in
// packages/engine/test/po/breaking-change-288.test.js and the backlog-local E2E scenario).
// backlog-issue-type.js runs alone in a vm with the real IssueTypes (as renderer-issue-type-277.test.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('@craftorio/ui-kit/test/page-registries');
const fs = require('fs');
const path = require('path');

const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
function loadIssueType() {
  const vm = require('vm');
  const ctx = {
    window: { Select: { markup: (attrs) => `<select ${attrs}></select>` } },
    IssueTypes: require('@craftorio/shared/issue-types'),
    esc: (s) => String(s ?? ''),
    t: (k) => k,
    Element: class {},
    document: { addEventListener: () => {} },
  };
  vm.runInNewContext(fs.readFileSync(pageFileOf('views/backlog/backlog-issue-type.js'), 'utf8'), ctx);
  return ctx.window.BacklogIssueType;
}
const BADGE = /data-testid="issue-breaking-badge"/;

test('#288 a breaking issue (labelled `breaking`) shows the breaking badge beside its type chip', () => {
  const api = loadIssueType();
  const html = String(api.typeChip({ labels: [{ name: 'type:feat' }, { name: 'breaking' }] }));
  assert.deepEqual([/data-type="feat"/.test(html), BADGE.test(html)], [true, true]);
});

// The run screen's title row (views/run/run-header.js renderRunTitle, beside the Simulated badge) shows a breaking
// badge, data-testid="run-breaking-badge", for a breaking run (the run's `breaking`, recorded in summary.json and
// workflow.started).
// run-header.js runs in a vm with the app.js globals it reads stubbed and the real English catalog; renderRunTitle
// writes the title into a stub #run-screen-title, whose innerHTML (a string) is checked.
function runTitleHtmlOf(run) {
  const vm = require('vm');
  const en = require('@craftorio/shared/i18n/en.json');
  const box = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const ctx = {
    $: (sel) => (sel === '#run-screen-title' ? box : null),
    document: { activeElement: {} },
    esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    t: (k) => en[k] ?? k,
    selectedView: () => ({ past: false }),
    runTitleHtml: (r) => String(r.id),
    resumedOfRun: new Map(),
    StatusPill: { resumedLink: () => '' },
    prBadge: () => '',
    testedPillHtml: () => '',
  };
  vm.runInNewContext(`${fs.readFileSync(pageFileOf('views/run/run-header.js'), 'utf8')}\nrenderRunTitle(${JSON.stringify(run)});`, ctx);
  return String(box.innerHTML);
}
const RUN_BADGE = /<span[^>]*data-testid="run-breaking-badge"[^>]*>Breaking change<\/span>/;

test('#288 the run screen\'s title shows a breaking badge (run-breaking-badge, "Breaking change") for a breaking run', () => {
  const html = runTitleHtmlOf({ id: 'r1', workflow: 'Refactor', mock: true, breaking: true });
  assert.deepEqual([RUN_BADGE.test(html), /title="Breaking change: users must change/.test(html), /p-mock/.test(html)], [true, true, true]);
});

test('#288 the run screen\'s title shows no breaking badge for a run that is not breaking', () => {
  assert.deepEqual(
    [runTitleHtmlOf({ id: 'r1', workflow: 'Refactor', breaking: false }), runTitleHtmlOf({ id: 'r2', workflow: 'Refactor' })].map((h) => /run-breaking-badge/.test(h)),
    [false, false],
  );
});

// The badge's data path: runInfo (packages/ui-kit/app.js) builds state.runs' run, the `r` renderRunTitle draws,
// from a runs:active entry (camelCase) or a workflow.started event (snake_case); it keeps the source's `breaking`
// (runs:active's from the live run, workflow.started's recorded at start: test/slow/breaking-change-288.slow.test.js).
// runInfo is taken out of app.js into a vm, as packages/ui-kit/test/frame/nav-runs-attempts-internals-199.test.js does.
function runInfoOf(x) {
  const vm = require('vm');
  const kit = path.join(__dirname, '..', '..', '..', '..', 'packages', 'ui-kit');
  const src = ['app.js', 'run-meta.js'].map((f) => fs.readFileSync(path.join(kit, f), 'utf8')).join('\n');
  const take = (re) => { const m = re.exec(src); assert.ok(m, `${re} not found`); return m[0]; };
  const sandbox = { state: { projects: [{ id: 'demo', name: 'Demo', folder: '/p' }] }, ChainModel: require('@craftorio/shared/chain-model') };
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(sandbox);
  vm.runInContext(`${take(/const issuesOfRun = [^\n]+/)}\n${take(/function runInfo\(x\) \{[\s\S]*?\n\}/)}\nthis.out = JSON.stringify(runInfo(${JSON.stringify(x)}).breaking);`, sandbox);
  return sandbox.out === undefined ? undefined : JSON.parse(sandbox.out);
}

test('#288 the run object keeps `breaking` from runs:active and from workflow.started, so the run title can show the badge', () => {
  assert.deepEqual([
    runInfoOf({ runId: 'b', workflow: 'Refactor', projectId: 'demo', breaking: true }),
    runInfoOf({ run_id: 'b', type: 'workflow.started', workflow: 'Refactor', project_id: 'demo', breaking: true }),
  ], [true, true]);
});

test('#288 a run whose source is not breaking (false or no field) reads as not breaking', () => {
  assert.deepEqual([
    Boolean(runInfoOf({ runId: 'b', workflow: 'Refactor', projectId: 'demo', breaking: false })),
    Boolean(runInfoOf({ run_id: 'b', type: 'workflow.started', workflow: 'Refactor', project_id: 'demo' })),
  ], [false, false]);
});

test('#288 an issue that is not breaking shows no breaking badge', () => {
  const api = loadIssueType();
  assert.equal(BADGE.test(String(api.typeChip({ labels: [{ name: 'type:feat' }] }))), false);
});
