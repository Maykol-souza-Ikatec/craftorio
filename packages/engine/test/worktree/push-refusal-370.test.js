// #370: one rule tells why git refused a push (packages/engine/engine/push-refusal.js classifyPushRefusal), shared by
// the local base's push (domains/local/local-push.js pushBase) and the documents push (engine/docs-push.js pushDocs):
// origin moving (a non-fast-forward: a rebase fixes it) apart from origin declining it ([remote rejected], another
// [rejected] reason: no rebase fixes it), and from a failure before origin answered (network, credentials).
const test = require('node:test');
const assert = require('node:assert/strict');

const { classifyPushRefusal } = require('../../engine/push-refusal');

// what git prints (stderr) for each case
const FETCH_FIRST = [
  'To github.com:o/r.git',
  ' ! [rejected]        main -> main (fetch first)',
  "error: failed to push some refs to 'github.com:o/r.git'",
  'hint: Updates were rejected because the remote contains work that you do not',
].join('\n');
const NON_FF = ' ! [rejected]        main -> main (non-fast-forward)\nerror: failed to push some refs';
const PROTECTED = [
  'remote: error: GH006: Protected branch update failed for refs/heads/main.',
  'To github.com:o/r.git',
  ' ! [remote rejected] main -> main (protected branch hook declined)',
  "error: failed to push some refs to 'github.com:o/r.git'",
].join('\n');
const OTHER_REJECTED = ' ! [rejected]        main -> main (needs force)\nerror: failed to push some refs';
const AUTH = "fatal: Authentication failed for 'https://github.com/o/r.git/'";

test('#370 classifyPushRefusal: origin moving is moved, never refused', () => {
  for (const said of [FETCH_FIRST, NON_FF]) {
    const r = classifyPushRefusal(said);
    assert.deepEqual([r.moved, r.refused], [true, false], said);
    assert.match(r.line, /^\[rejected\] +main -> main/);
  }
});

test('#370 classifyPushRefusal: origin declining the push is refused, with git\'s line and the remote\'s words', () => {
  const r = classifyPushRefusal(PROTECTED);
  assert.deepEqual([r.moved, r.refused], [false, true]);
  assert.equal(r.line, '[remote rejected] main -> main (protected branch hook declined)');
  assert.deepEqual(r.remote, ['error: GH006: Protected branch update failed for refs/heads/main.']);
  // a [rejected] for another reason than origin being ahead: no rebase fixes it either
  assert.deepEqual([classifyPushRefusal(OTHER_REJECTED).moved, classifyPushRefusal(OTHER_REJECTED).refused], [false, true]);
});

test('#370 classifyPushRefusal: a failure before origin answered is neither', () => {
  for (const said of [AUTH, '', undefined]) {
    const r = classifyPushRefusal(said);
    assert.deepEqual([r.moved, r.refused, r.line], [false, false, ''], String(said));
  }
});

// both callers read git's refusal through it: the same message, the same verdict
test('#370 local-push.js and docs-push.js classify a refusal with the one rule', async (t) => {
  const worktree = require('../../engine/worktree');
  const said = { current: '' };
  // pushDocs reaches `git push` after its content check: no file to check, origin/<base> missing
  t.mock.method(worktree, 'git', async (args) => {
    if (args[0] === 'push') throw new Error(said.current);
    if (args[0] === 'diff') return '';
    return '';
  });
  const docsPath = require.resolve('../../engine/docs-push');
  delete require.cache[docsPath];
  const { pushDocs } = require('../../engine/docs-push');
  t.after(() => { delete require.cache[docsPath]; });
  const docs = async (message) => { said.current = message; return pushDocs('/repo', { base: 'main', push: true }); };

  const moved = await docs(FETCH_FIRST);
  assert.equal(moved.status, 'rejected');
  assert.match(moved.reason, /non-fast-forward/);
  // another [rejected] reason is origin's refusal, not origin moving (it said non-fast-forward before #370)
  const needsForce = await docs(OTHER_REJECTED);
  assert.equal(needsForce.status, 'rejected');
  assert.match(needsForce.reason, /needs force/);
  assert.doesNotMatch(needsForce.reason, /non-fast-forward/);
  const refused = await docs(PROTECTED);
  assert.match(refused.reason, /protected branch hook declined.*GH006/);
  assert.equal((await docs(AUTH)).status, 'failed');
});
