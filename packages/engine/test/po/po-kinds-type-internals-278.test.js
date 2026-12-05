// #278 (developer's own, review round 1): typeOfKind is kindOfType's inverse and the one kind → type map;
// labelTypeOf reads only an explicit `type:<t>` label (a native type never picks a kind); kindOf keeps a
// model's accepted reasonKey with its reasonParams; groupTypes proposes a docs issue's type as `docs`.
const test = require('node:test');
const assert = require('node:assert/strict');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');
const IssueTypes = require('@craftorio/shared/issue-types');
const poKinds = require('../../domains/po/po-kinds');
const poIssueType = require('../../domains/po/po-issue-type');

test('typeOfKind maps every kind to its issue type and back', () => {
  for (const kind of DefaultWorkflow.KINDS) assert.equal(DefaultWorkflow.kindOfType(DefaultWorkflow.typeOfKind(kind)) ?? 'feature', kind);
  assert.equal(DefaultWorkflow.typeOfKind('feature'), 'feat');
  assert.equal(DefaultWorkflow.typeOfKind('docs'), 'docs');
  assert.equal(DefaultWorkflow.typeOfKind('nope'), null);
});

test('labelTypeOf reads the explicit type label only', () => {
  assert.equal(IssueTypes.labelTypeOf({ labels: [{ name: 'Type:Docs' }] }), 'docs');
  assert.equal(IssueTypes.labelTypeOf({ labels: ['bug'], issueType: 'Task' }), null);
  assert.equal(IssueTypes.labelTypeOf(null), null);
});

test('a native issue type with no type label keeps the kind of before #278', () => {
  assert.equal(poKinds.kindOf({ number: 1, labels: [], issueType: 'Task' }).kind, 'feature');
  assert.equal(poKinds.kindOf({ number: 2, labels: [], issueType: 'Bug' }).kind, 'feature');
  assert.equal(poKinds.kindOf({ number: 3, labels: ['bug'], issueType: 'Task' }).kind, 'fix');
});

test("the model's accepted reasonKey keeps its reasonParams", () => {
  const given = [{ issue: 4, kind: 'docs', reason: 'Type `docs`.', reasonKey: 'po.kind.reason_type', reasonParams: { type: 'docs' } }];
  const out = poKinds.kindOf({ number: 4, labels: [] }, given);
  assert.deepEqual(out.reasonParams, { type: 'docs' });
  const unknown = poKinds.kindOf({ number: 4, labels: [] }, [{ ...given[0], reasonKey: 'x.y' }]);
  assert.equal(unknown.reasonKey, undefined);
  assert.equal(unknown.reasonParams, undefined);
});

test('groupTypes proposes the type of a docs kind, not feat', () => {
  const issue = { number: 5, labels: [] };
  const out = poIssueType.groupTypes([5], { byNumber: new Map([[5, issue]]), keyOf: Number, kindsOf: new Map([[5, { kind: 'docs', reason: 'Docs only.' }]]) });
  assert.deepEqual(out, [{ issue: 5, type: 'docs', reason: 'Docs only.' }]);
});
