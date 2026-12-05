// #291 (spec R14): the default workflow of each issue type, and the rows the Settings page and the wizard show.
// Acceptance tests, written before the code.
// Seams (packages/shared/default-workflow.js):
// - TYPE_DEFAULTS: { <type>: <workflow name> }, keys the 11 types of IssueTypes.ISSUE_TYPES in order;
// - typeFallback(type): what runs when the type's workflow is not installed: 'fix' for revert, else 'feature';
// - typeRows(project, manifest, files) → 11 rows in type order { type, name, defaultName, source, installed, runs,
//   inputs }: the project's choice (project.workflowKinds[kindOfType(type)], #278's resolution order: the one the
//   engine's kindEntry / kindWorkflow reads; the clone's copy of the manifest's entry stays the manifest's) → the
//   manifest's kinds[kind] (every kind since #278) → the bundled default; the feat row shows what the Feature entry
//   runs (kindEntry: defaultWorkflow, manifest.default); `name` and `runs` agree with kindEntry / kindWorkflow (a
//   type whose workflow is not installed runs what kindWorkflow falls back to: the project's Feature / Fix entry).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../default-workflow');

const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
// the bundled workflows installed today (perf, style, test, deps, ci, chore and revert are not yet)
const FILES = ['feature.yaml', 'fix.yaml', 'refactor.yaml', 'write-doc.yaml', 'release.yaml', 'analyze-project.yaml'];
const plain = (x) => JSON.parse(JSON.stringify(x));
const rowOf = (rows, type) => plain(rows.find((r) => r.type === type) || null);

test('#291 TYPE_DEFAULTS gives each of the 11 types, in order, its default workflow', () => {
  const { TYPE_DEFAULTS } = load();
  assert.deepEqual(Object.keys(TYPE_DEFAULTS), TYPES);
  assert.deepEqual(plain(TYPE_DEFAULTS), {
    feat: 'feature', fix: 'fix', perf: 'perf', refactor: 'refactor', style: 'style', test: 'test',
    docs: 'write-doc', build: 'deps', ci: 'ci', chore: 'chore', revert: 'revert',
  });
});

test('#291 typeFallback: fix for revert, feature for every other type', () => {
  const { typeFallback } = load();
  assert.deepEqual(TYPES.map((t) => typeFallback(t)), ['feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'fix']);
});

test('#291 typeRows of a project with no choice: the defaults, which are installed, and the fallback that runs for the others', () => {
  const { typeRows } = load();
  const rows = typeRows({ id: 'p1' }, null, FILES);
  assert.deepEqual(Array.from(rows, (r) => r.type), TYPES);
  assert.deepEqual(Array.from(rows, (r) => [r.type, r.name, r.defaultName, r.source, r.installed, r.runs]), [
    ['feat', 'feature', 'feature', 'default', true, 'feature.yaml'],
    ['fix', 'fix', 'fix', 'default', true, 'fix.yaml'],
    ['perf', 'perf', 'perf', 'default', false, 'feature.yaml'],
    ['refactor', 'refactor', 'refactor', 'default', true, 'refactor.yaml'],
    ['style', 'style', 'style', 'default', false, 'feature.yaml'],
    ['test', 'test', 'test', 'default', false, 'feature.yaml'],
    ['docs', 'write-doc', 'write-doc', 'default', true, 'write-doc.yaml'],
    ['build', 'deps', 'deps', 'default', false, 'feature.yaml'],
    ['ci', 'ci', 'ci', 'default', false, 'feature.yaml'],
    ['chore', 'chore', 'chore', 'default', false, 'feature.yaml'],
    ['revert', 'revert', 'revert', 'default', false, 'fix.yaml'],
  ]);
  assert.deepEqual(plain(rowOf(rows, 'feat').inputs), {});
});

// the manifest's kinds take every kind since #278 (project-manifest.js parseKinds); a repository workflow of its own
const REPO_FILES = [...FILES, 'hotfix.yaml'];
const HOTFIX = { name: 'hotfix', inputs: { mode: 'remote' } };

test('#291 typeRows: the manifest\'s kinds name a type\'s workflow over the default', () => {
  const { typeRows } = load();
  const row = rowOf(typeRows({ id: 'p1' }, { kinds: { fix: HOTFIX } }, REPO_FILES), 'fix');
  assert.deepEqual([row.name, row.defaultName, row.source, row.installed, row.runs, row.inputs], ['hotfix', 'fix', 'manifest', true, 'hotfix.yaml', { mode: 'remote' }]);
});

test('#291 typeRows: the copy of the manifest\'s kinds the clone writes in workflowKinds is still the repository\'s, not a project choice', () => {
  const { typeRows } = load();
  // projects.js (clone): workflowKinds = cleanWorkflowKinds(manifest.kinds) when the project had none
  const project = { id: 'p1', workflowKinds: { fix: { ...HOTFIX, inputs: { ...HOTFIX.inputs } } } };
  const row = rowOf(typeRows(project, { kinds: { fix: HOTFIX } }, REPO_FILES), 'fix');
  assert.deepEqual([row.name, row.source, row.runs, row.inputs], ['hotfix', 'manifest', 'hotfix.yaml', { mode: 'remote' }]);
});

test('#291 typeRows: the feat row shows what the Feature entry runs: the project\'s defaultWorkflow with its pick\'s mode', () => {
  const { typeRows } = load();
  const project = { id: 'p1', defaultWorkflow: 'refactor', workflows: [{ name: 'refactor', variant: 'remote-code' }] };
  const row = rowOf(typeRows(project, null, FILES), 'feat');
  assert.deepEqual([row.name, row.installed, row.runs, row.inputs], ['refactor', true, 'refactor.yaml', { mode: 'remote' }]);
});

test('#291 typeRows: the feat row shows the manifest\'s default when the project names none', () => {
  const { typeRows } = load();
  const row = rowOf(typeRows({ id: 'p1' }, { default: 'hotfix' }, REPO_FILES), 'feat');
  assert.deepEqual([row.name, row.installed, row.runs, row.inputs], ['hotfix', true, 'hotfix.yaml', {}]);
});

test('#291 typeRows: a non-feat/fix type the manifest\'s kinds name is the repository\'s, also as the clone\'s copy', () => {
  const { typeRows } = load();
  const manifest = { kinds: { docs: { name: 'hotfix', inputs: {} } } };
  const row = rowOf(typeRows({ id: 'p1' }, manifest, REPO_FILES), 'docs');
  assert.deepEqual([row.name, row.defaultName, row.source, row.installed, row.runs], ['hotfix', 'write-doc', 'manifest', true, 'hotfix.yaml']);
  const copied = rowOf(typeRows({ id: 'p1', workflowKinds: { docs: { name: 'hotfix', inputs: {} } } }, manifest, REPO_FILES), 'docs');
  assert.deepEqual([copied.name, copied.source], ['hotfix', 'manifest']);
});

test('#291 typeRows: a saved workflowKinds entry of a non-feat/fix type is the project\'s choice', () => {
  const { typeRows } = load();
  const row = rowOf(typeRows({ id: 'p1', workflowKinds: { docs: { name: 'feature', inputs: {} } } }, null, FILES), 'docs');
  assert.deepEqual([row.name, row.source, row.installed, row.runs], ['feature', 'project', true, 'feature.yaml']);
});

test('#291 typeRows agrees with the engine: each row names kindEntry\'s workflow and runs kindWorkflow\'s file', () => {
  const { typeRows, kindEntry, kindWorkflow, kindOfType } = load();
  const cases = [
    [{ id: 'p1' }, null, FILES],
    [{ id: 'p1', workflowKinds: { docs: { name: 'feature', inputs: {} }, perf: { name: 'refactor', inputs: {} } } }, null, FILES],
    // a type not installed runs the project's Feature entry (refactor), not the literal feature
    [{ id: 'p1', workflowKinds: { feature: { name: 'refactor', inputs: {} }, fix: { name: 'feature', inputs: {} } } }, null, FILES],
    [{ id: 'p1' }, { kinds: { docs: { name: 'hotfix', inputs: {} }, fix: HOTFIX } }, REPO_FILES],
  ];
  for (const [project, manifest, files] of cases) {
    const rows = typeRows(project, manifest, files);
    const engine = TYPES.map((t) => [t, kindEntry(project, manifest, kindOfType(t)).name, kindWorkflow(project, manifest, kindOfType(t), files).file]);
    assert.deepEqual(Array.from(rows, (r) => [r.type, r.name, r.runs]), engine, JSON.stringify(project));
  }
});

test('#291 typeRows: the project\'s choice (workflowKinds) wins over the manifest\'s', () => {
  const { typeRows } = load();
  const project = { id: 'p1', workflowKinds: { fix: { name: 'write-doc', inputs: {} }, perf: { name: 'refactor', inputs: {} } } };
  const rows = typeRows(project, { kinds: { fix: HOTFIX } }, REPO_FILES);
  assert.deepEqual([rowOf(rows, 'fix').name, rowOf(rows, 'fix').source], ['write-doc', 'project']);
  assert.deepEqual([rowOf(rows, 'perf').name, rowOf(rows, 'perf').source, rowOf(rows, 'perf').installed, rowOf(rows, 'perf').runs], ['refactor', 'project', true, 'refactor.yaml']);
});

test('#291 typeRows: nothing lost, an existing workflowKinds Fix / Feature entry is the fix / feat row\'s project choice with its mode', () => {
  const { typeRows } = load();
  const project = { id: 'p1', workflowKinds: { fix: { name: 'fix', inputs: { mode: 'remote' } }, feature: { name: 'refactor', inputs: { mode: 'local' } } } };
  const rows = typeRows(project, null, FILES);
  assert.deepEqual([rowOf(rows, 'fix').name, rowOf(rows, 'fix').source, rowOf(rows, 'fix').inputs.mode], ['fix', 'project', 'remote']);
  assert.deepEqual([rowOf(rows, 'feat').name, rowOf(rows, 'feat').source, rowOf(rows, 'feat').inputs.mode], ['refactor', 'project', 'local']);
});

test('#291 typeRows: a chosen workflow that is not installed runs the type\'s fallback', () => {
  const { typeRows } = load();
  const rows = typeRows({ id: 'p1', workflowKinds: { revert: { name: 'my-revert', inputs: {} }, chore: { name: 'my-chore', inputs: {} } } }, null, FILES);
  assert.deepEqual([rowOf(rows, 'revert').installed, rowOf(rows, 'revert').runs, rowOf(rows, 'chore').installed, rowOf(rows, 'chore').runs], [false, 'fix.yaml', false, 'feature.yaml']);
});

// kindsPatch(project, manifest, given): the one write of the Feature / Fix entries (Settings, the wizard, the Overview)
const REMOTE = { id: 'p1', repo: 'https://github.com/o/shop.git' };

test('#291 kindsPatch: a Fix given alone writes both entries and leaves the default workflow alone', () => {
  const { kindsPatch } = load();
  const out = plain(kindsPatch(REMOTE, null, { fix: { name: 'refactor', inputs: {} } }));
  assert.equal('defaultWorkflow' in out, false, 'no defaultWorkflow when the Feature is not given');
  assert.deepEqual(out.workflowKinds, {
    feature: { name: 'feature', inputs: { mode: 'remote' } },
    fix: { name: 'refactor', inputs: { mode: 'remote' } },
  });
});

test('#291 kindsPatch: a Feature given is also the project\'s default workflow', () => {
  const { kindsPatch } = load();
  const out = plain(kindsPatch(REMOTE, null, { feature: { name: 'refactor', inputs: {} } }));
  assert.deepEqual([out.defaultWorkflow, out.workflowKinds.feature.name, out.workflowKinds.fix.name], ['refactor', 'refactor', 'fix']);
});

test('#291 kindsPatch: the given inputs win over the entry\'s resolved ones, which are kept otherwise', () => {
  const { kindsPatch } = load();
  const project = { ...REMOTE, workflowKinds: { fix: { name: 'fix', inputs: { mode: 'remote', test_order: 'code_first' } } } };
  const out = plain(kindsPatch(project, null, { fix: { name: 'feature', inputs: { mode: 'local' } } }));
  assert.deepEqual(out.workflowKinds.fix, { name: 'feature', inputs: { mode: 'local', test_order: 'code_first' } });
});

test('#291 kindsPatch: a kind with no entry of its own, or an entry with no name, is ignored', () => {
  const { kindsPatch } = load();
  const out = plain(kindsPatch(REMOTE, null, { refactor: { name: 'fix', inputs: {} }, feature: { name: '', inputs: {} } }));
  assert.deepEqual([Object.keys(out.workflowKinds).sort(), out.workflowKinds.feature.name, 'defaultWorkflow' in out], [['feature', 'fix'], 'feature', false]);
});

test('#291 workflowFiles: the file of each workflow, the broken ones left out, the name\'s file when none is given', () => {
  const { workflowFiles } = load();
  assert.deepEqual(plain(workflowFiles([{ file: 'C:/ws/workflows/feature.yaml' }, { name: 'fix' }, { file: 'bad.yaml', error: 'yaml' }])), ['feature.yaml', 'fix.yaml']);
  assert.deepEqual([plain(workflowFiles(null)), plain(workflowFiles([]))], [[], []]);
});

test('#291 typeChoices: the installed workflows that take a task, then the row\'s choice and its default, flagged when not installed', () => {
  const { typeChoices } = load();
  const workflows = [
    { file: 'feature.yaml', inputs: { task: {} } },
    { file: 'release.yaml', inputs: {} },
    { file: 'broken.yaml', error: 'yaml', inputs: { task: {} } },
    { file: 'refactor.yaml', inputs: { task: {} } },
  ];
  assert.deepEqual(plain(typeChoices({ type: 'chore', name: 'my-chore', defaultName: 'chore' }, workflows)), [
    { name: 'feature', installed: true },
    { name: 'refactor', installed: true },
    { name: 'my-chore', installed: false },
    { name: 'chore', installed: false },
  ]);
  assert.deepEqual(plain(typeChoices({ type: 'refactor', name: 'refactor', defaultName: 'refactor' }, workflows)).map((c) => c.name), ['feature', 'refactor'], 'no duplicate');
});
