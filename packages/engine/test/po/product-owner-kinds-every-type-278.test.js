// #278: a roadmap item made from an issue runs its type's workflow. Acceptance tests, written before the code.
// Seam: productOwner.normalizeAnswer(answer, opts), the groups that become roadmap items (each group's `kind`
// and `workflow`), with `workflowKinds` the project's entry of every kind, already resolved
// (projects.workflowForKind, seed-runs productOwnerWorkflows).
// - an issue's kind comes from its type (IssueTypes.issueTypeOf → DefaultWorkflow.kindOfType): `type:docs` a
//   docs item; with no type label the legacy labels decide as today (`bug` fix, `enhancement` / none feature);
// - a kind whose workflow is not among the workflows runs feature.yaml (revert: fix.yaml) and the item carries
//   `workflowFallback: { wanted, reason }` (wanted: the missing workflow's name); none when it runs its own;
// - the owner's chosen workflow (#235) still wins over the kind, with no fallback note.
const test = require('node:test');
const assert = require('node:assert/strict');
const productOwner = require('../../domains/po/product-owner');

const MODE = { enum: ['local', 'remote', 'fork'], default: 'local' };
const FEATURE = { file: 'feature.yaml', name: 'feature', inputs: { task: {}, mode: MODE } };
const FIX = { file: 'fix.yaml', name: 'fix', inputs: { task: {}, mode: MODE } };
const HERO = { file: 'hero.yaml', name: 'hero', inputs: { task: {}, mode: MODE } };
const WRITE_DOC = { file: 'write-doc.yaml', name: 'write-doc', inputs: { task: {} } };
const MY_DOCS = { file: 'my-docs.yaml', name: 'my-docs', inputs: { task: {} } };
const WORKFLOWS = [FEATURE, FIX, HERO, WRITE_DOC, MY_DOCS];
const e = (name) => ({ name, inputs: {} });
// every kind's entry, as projects.workflowForKind resolves them for a project with no choices
const KINDS = {
  feature: e('feature'), fix: e('fix'), refactor: e('refactor'), docs: e('write-doc'), test: e('test'), perf: e('perf'),
  style: e('style'), chore: e('chore'), build: e('deps'), ci: e('ci'), revert: e('revert'),
};

const issue = (number, ...labels) => ({ number, state: 'open', title: `Issue ${number}`, labels: labels.map((name) => ({ name })), body: 'x'.repeat(200) });
const group = (issues, extra = {}) => ({ name: 'Run', issues, workflow: 'feature.yaml', reason: 'r', stage: 1, ...extra });
const plan = (groups, issues, opts = {}) => productOwner.normalizeAnswer({ summary: 'ok', groups, conflicts: [], enrich: [] }, { issues, history: [], workflows: WORKFLOWS, workflowKinds: KINDS, ...opts }).groups;
const one = (labels, opts) => plan([group([1])], [issue(1, ...labels)], opts)[0];

// ---- the type decides the kind and its workflow -------------------------------------------------------

test('#278 a `type:docs` issue becomes a docs item on write-doc', () => {
  const g = one(['type:docs']);
  assert.deepEqual([g.kind, g.workflow], ['docs', 'write-doc.yaml']);
});

test('#278 a `type:docs` issue runs the project\'s own docs workflow when it chose one', () => {
  const g = one(['type:docs'], { workflowKinds: { ...KINDS, docs: e('my-docs') } });
  assert.deepEqual([g.kind, g.workflow], ['docs', 'my-docs.yaml']);
});

test('#278 a docs item on its own workflow carries no fallback note', () => {
  const g = one(['type:docs']);
  assert.deepEqual([g.kind, g.workflowFallback], ['docs', undefined]);
});

test('#278 a `type:feat` issue is a feature item', () => {
  const g = one(['type:feat']);
  assert.deepEqual([g.kind, g.workflow], ['feature', 'feature.yaml']);
});

test('#278 a type label wins over a legacy `bug` label', () => {
  assert.equal(one(['type:docs', 'bug']).kind, 'docs');
});

test('#278 a group of a docs and a feature issue is split in one item per kind', () => {
  const groups = plan([group([1, 2])], [issue(1, 'type:feat'), issue(2, 'type:docs')]);
  assert.deepEqual(groups.map((g) => `${g.kind}:${g.workflow}`).sort(), ['docs:write-doc.yaml', 'feature:feature.yaml']);
});

test('#278 the model may classify an issue as docs', () => {
  const kinds = [{ issue: 1, kind: 'docs', reason: 'It only changes the README.' }];
  const g = plan([group([1], { issue_kinds: kinds })], [issue(1)])[0];
  assert.deepEqual([g.kind, g.workflow], ['docs', 'write-doc.yaml']);
});

// ---- not installed: fall back, and say so ----------------------------------------------------------------

test('#278 a `type:perf` issue with perf not installed runs feature', () => {
  const g = one(['type:perf']);
  assert.deepEqual([g.kind, g.workflow], ['perf', 'feature.yaml']);
});

test('#278 the perf item says which workflow it wanted and why it runs feature', () => {
  const { workflowFallback: f } = one(['type:perf']);
  assert.deepEqual([f?.wanted, typeof f?.reason, String(f?.reason || '').trim().length > 0], ['perf', 'string', true]);
});

test('#278 a `type:revert` issue with revert not installed runs fix, and says so', () => {
  const g = one(['type:revert']);
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback?.wanted], ['revert', 'fix.yaml', 'revert']);
});

test('#278 a project\'s chosen docs workflow that is not installed falls back to feature, naming it', () => {
  const g = one(['type:docs'], { workflowKinds: { ...KINDS, docs: e('ghost-docs') } });
  assert.deepEqual([g.workflow, g.workflowFallback?.wanted], ['feature.yaml', 'ghost-docs']);
});

// ---- the owner's choice stays ----------------------------------------------------------------------------

test('#278 the owner\'s chosen workflow stays on a docs item', () => {
  const g = one(['type:docs'], { workflow: 'hero.yaml' });
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback], ['docs', 'hero.yaml', undefined]);
});

test('#278 the owner\'s chosen workflow stays on a perf item, with no fallback note', () => {
  const g = one(['type:perf'], { workflow: 'hero.yaml' });
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback], ['perf', 'hero.yaml', undefined]);
});

// ---- projects with no type labels behave as today ----------------------------------------------------------

test('#278 an issue with only a `bug` label still runs fix', () => {
  const g = one(['bug']);
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback], ['fix', 'fix.yaml', undefined]);
});

test('#278 an issue with only an `enhancement` label still runs feature', () => {
  const g = one(['enhancement']);
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback], ['feature', 'feature.yaml', undefined]);
});

test('#278 an issue with no label still runs feature', () => {
  const g = one([]);
  assert.deepEqual([g.kind, g.workflow, g.workflowFallback], ['feature', 'feature.yaml', undefined]);
});
