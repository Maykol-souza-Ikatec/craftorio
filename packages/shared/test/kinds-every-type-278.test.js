// #278: each issue type runs its default workflow. Acceptance tests, written before the code.
// Seam: packages/shared/default-workflow.js
// - KINDS / KIND_ENTRIES: feature, fix, refactor, docs, test, perf, style, chore, build, ci, revert, each its
//   own entry (entryKind(k) === k);
// - kindOfType(type): an issue type's kind ('feat' → 'feature', any other known type → itself, any case; null
//   for null / unknown);
// - kindEntry(project, manifest, kind): the project's `workflowKinds[kind]`, then the manifest's `kinds[kind]`,
//   then the bundled default (docs → write-doc, build → deps, test, perf, ci, revert, refactor: their own;
//   style / chore: a light workflow of their own, not feature);
// - kindWorkflow(project, manifest, kind, files) → { name, file, inputs, fallback }: a kind whose workflow is
//   not installed runs feature.yaml (revert: fix.yaml) and says so in `fallback` { wanted, reason }.
const test = require('node:test');
const assert = require('node:assert/strict');

const dw = () => require('../default-workflow');

const EVERY_KIND = ['feature', 'fix', 'refactor', 'docs', 'test', 'perf', 'style', 'chore', 'build', 'ci', 'revert'];
const INSTALLED = ['feature.yaml', 'fix.yaml', 'refactor.yaml', 'write-doc.yaml', 'test.yaml', 'perf.yaml', 'deps.yaml', 'ci.yaml', 'revert.yaml'];

// ---- every type has a kind ------------------------------------------------------------------------

test('#278 KINDS holds the kind of every issue type', () => {
  assert.deepEqual([...dw().KINDS].sort(), [...EVERY_KIND].sort());
});

test('#278 every kind has an entry of its own (KIND_ENTRIES holds them all)', () => {
  assert.deepEqual([...dw().KIND_ENTRIES].sort(), [...EVERY_KIND].sort());
});

test('#278 a refactor uses its own entry, no longer the Feature one', () => {
  assert.equal(dw().entryKind('refactor'), 'refactor');
});

test('#278 every kind is served by its own entry', () => {
  const { entryKind } = dw();
  assert.deepEqual(EVERY_KIND.map((k) => entryKind(k)), EVERY_KIND);
});

const TYPE_KINDS = [
  ['feat', 'feature'],
  ['fix', 'fix'],
  ['refactor', 'refactor'],
  ['docs', 'docs'],
  ['test', 'test'],
  ['perf', 'perf'],
  ['style', 'style'],
  ['chore', 'chore'],
  ['build', 'build'],
  ['ci', 'ci'],
  ['revert', 'revert'],
];
for (const [type, kind] of TYPE_KINDS) {
  test(`#278 kindOfType: type ${type} is the kind ${kind}`, () => {
    const { kindOfType } = dw();
    assert.equal(kindOfType(type), kind);
  });
}

test('#278 kindOfType reads a type in any case', () => {
  const { kindOfType } = dw();
  assert.deepEqual([kindOfType('FEAT'), kindOfType('Docs')], ['feature', 'docs']);
});

test('#278 kindOfType of no type or an unknown one is null', () => {
  const { kindOfType } = dw();
  assert.deepEqual([kindOfType(null), kindOfType(undefined), kindOfType('banana')], [null, null, null]);
});

// ---- the bundled default of each kind ----------------------------------------------------------------

const DEFAULTS = [
  ['feature', 'feature'],
  ['fix', 'fix'],
  ['refactor', 'refactor'],
  ['docs', 'write-doc'],
  ['test', 'test'],
  ['perf', 'perf'],
  ['build', 'deps'],
  ['ci', 'ci'],
  ['revert', 'revert'],
];
for (const [kind, name] of DEFAULTS) {
  test(`#278 the bundled default of ${kind} is ${name}, on an entry of its own`, () => {
    const { kindEntry, KIND_ENTRIES } = dw();
    assert.deepEqual([KIND_ENTRIES.includes(kind), kindEntry(null, null, kind).name], [true, name]);
  });
}

for (const kind of ['style', 'chore']) {
  test(`#278 ${kind} has a light workflow of its own, not the Feature one`, () => {
    const { kindEntry, KIND_ENTRIES } = dw();
    const name = kindEntry(null, null, kind).name;
    assert.deepEqual([KIND_ENTRIES.includes(kind), typeof name, name.length > 0, name !== 'feature'], [true, 'string', true, true]);
  });
}

test('#278 a refactor of a project whose Feature is its own still runs the refactor workflow', () => {
  const { kindEntry } = dw();
  assert.equal(kindEntry({ workflowKinds: { feature: { name: 'hero', inputs: {} } } }, null, 'refactor').name, 'refactor');
});

// ---- the order: the project's choice, the manifest's, the bundled default -------------------------------

test('#278 a project\'s own docs workflow wins over the manifest\'s', () => {
  const { kindEntry } = dw();
  const name = kindEntry({ workflowKinds: { docs: { name: 'my-docs', inputs: {} } } }, { kinds: { docs: { name: 'm-docs', inputs: {} } } }, 'docs').name;
  assert.equal(name, 'my-docs');
});

test('#278 the manifest\'s docs workflow wins over the bundled default', () => {
  const { kindEntry } = dw();
  assert.equal(kindEntry({}, { kinds: { docs: { name: 'm-docs', inputs: {} } } }, 'docs').name, 'm-docs');
});

test('#278 a project\'s own refactor workflow is used for a refactor', () => {
  const { kindEntry } = dw();
  assert.equal(kindEntry({ workflowKinds: { refactor: { name: 'my-refactor', inputs: {} } } }, null, 'refactor').name, 'my-refactor');
});

test('#278 the project\'s default workflow does not become its docs workflow', () => {
  const { kindEntry } = dw();
  assert.equal(kindEntry({ defaultWorkflow: 'hero' }, { default: 'hero' }, 'docs').name, 'write-doc');
});

test('#278 a docs entry keeps its inputs', () => {
  const { kindEntry } = dw();
  assert.deepEqual({ ...kindEntry({ workflowKinds: { docs: { name: 'my-docs', inputs: { writers: 2 } } } }, null, 'docs').inputs }, { writers: 2 });
});

// ---- installed or not: kindWorkflow --------------------------------------------------------------------

test('#278 kindWorkflow runs an installed kind\'s workflow, with no fallback', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow(null, null, 'docs', INSTALLED);
  assert.deepEqual([out.name, out.file, out.fallback], ['write-doc', 'write-doc.yaml', null]);
});

test('#278 kindWorkflow runs the build kind on deps.yaml', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow(null, null, 'build', INSTALLED);
  assert.deepEqual([out.file, out.fallback], ['deps.yaml', null]);
});

test('#278 kindWorkflow runs the project\'s chosen workflow when installed', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow({ workflowKinds: { docs: { name: 'my-docs', inputs: {} } } }, null, 'docs', [...INSTALLED, 'my-docs.yaml']);
  assert.deepEqual([out.name, out.file, out.fallback], ['my-docs', 'my-docs.yaml', null]);
});

test('#278 a kind whose workflow is not installed falls back to feature', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow(null, null, 'perf', ['feature.yaml', 'fix.yaml']);
  assert.deepEqual([out.name, out.file], ['feature', 'feature.yaml']);
});

test('#278 the feature fallback says which workflow was wanted and why', () => {
  const { kindWorkflow } = dw();
  const { fallback } = kindWorkflow(null, null, 'perf', ['feature.yaml', 'fix.yaml']);
  assert.deepEqual([fallback?.wanted, typeof fallback?.reason, String(fallback?.reason || '').trim().length > 0], ['perf', 'string', true]);
});

test('#278 a docs kind without write-doc installed falls back to feature, naming write-doc', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow(null, null, 'docs', ['feature.yaml', 'fix.yaml']);
  assert.deepEqual([out.file, out.fallback?.wanted], ['feature.yaml', 'write-doc']);
});

test('#278 a revert whose workflow is not installed falls back to fix, and says so', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow(null, null, 'revert', ['feature.yaml', 'fix.yaml']);
  assert.deepEqual([out.name, out.file, out.fallback?.wanted], ['fix', 'fix.yaml', 'revert']);
});

test('#278 a project\'s chosen workflow that is not installed falls back to feature, naming it', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow({ workflowKinds: { docs: { name: 'my-docs', inputs: {} } } }, null, 'docs', INSTALLED);
  assert.deepEqual([out.file, out.fallback?.wanted], ['feature.yaml', 'my-docs']);
});

test('#278 feature and fix run their own workflows with no fallback', () => {
  const { kindWorkflow } = dw();
  const files = ['feature.yaml', 'fix.yaml'];
  const f = kindWorkflow(null, null, 'feature', files);
  const x = kindWorkflow(null, null, 'fix', files);
  assert.deepEqual([f.file, f.fallback, x.file, x.fallback], ['feature.yaml', null, 'fix.yaml', null]);
});

test('#278 kindWorkflow keeps the entry\'s inputs when it runs it', () => {
  const { kindWorkflow } = dw();
  const out = kindWorkflow({ workflowKinds: { fix: { name: 'fix', inputs: { mode: 'remote' } } } }, null, 'fix', INSTALLED);
  assert.deepEqual({ ...out.inputs }, { mode: 'remote' });
});
