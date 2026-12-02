// #228 internals (the developer's tests, next to the acceptance tests pull-threads-228 / pulls-review-228):
// - pull-files.js hunksOf maps the shared parser's hunks (packages/shared/unified-patch.js): a patch ending in a
//   newline adds no line, a CRLF line loses its '\r';
// - pull-detail.js isAccessDenied: one rule for a refused read and a refused write;
// - pull-drafts.js removeDraftComments: only the sent ids leave the draft;
// - pr-fix.js prFixFromApp past the limit calls onQueued once the owner allows the round, never when refused.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { hunksOf } = require('../../domains/run/pull-files');
const { isAccessDenied } = require('../../domains/run/pull-detail');
const pullDrafts = require('../../domains/run/pull-drafts');
const { prFixMethods, MAX_FIX_ROUNDS } = require('../../engine/run/pr-fix');

test('#228 isAgentReply recognises the run\'s own reply text, with or without a commit, and not a person\'s comment', () => {
  const { isAgentReply, replyText } = require('../../domains/run/run-pr');
  assert.deepEqual(
    [isAgentReply(replyText('abcdef1234567')), isAgentReply(replyText('')), isAgentReply(`${replyText('e2e226f')} (#301)`),
      isAgentReply('Thanks, addressed in abcdef1 by hand'), isAgentReply(''), isAgentReply(null)],
    [true, true, true, false, false, false],
  );
});

test('#228 hunksOf: a patch ending in a newline adds no empty line', () => {
  const [h] = hunksOf('@@ -1,2 +1,2 @@\n a\n-b\n+c\n');
  assert.deepEqual(h.lines, [
    { kind: 'context', old: 1, new: 1, text: 'a' },
    { kind: 'del', old: 2, new: null, text: 'b' },
    { kind: 'add', old: null, new: 2, text: 'c' },
  ]);
});

test('#228 hunksOf: CRLF lines lose their carriage return', () => {
  const [h] = hunksOf('@@ -1 +1 @@\r\n-x\r\n+y\r\n');
  assert.deepEqual(h.lines.map((l) => l.text), ['x', 'y']);
});

test('#228 isAccessDenied: the read\'s and the write\'s refusals', () => {
  for (const msg of ['gh: HTTP 403', 'Resource not accessible by integration', 'must have push access', '403 Forbidden', 'permission denied']) assert.equal(isAccessDenied(msg), true, msg);
  assert.equal(isAccessDenied('Validation Failed: line must be part of the diff'), false);
});

test('#228 removeDraftComments: only the given ids leave the draft', (t) => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'drafts-228-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = { root };
  const url = 'https://github.com/o/r/pull/1';
  pullDrafts.addDraftComment(ws, url, { path: 'a.js', line: 3, body: 'one', to: 'github' });
  pullDrafts.addDraftComment(ws, url, { body: 'no line', to: 'github' });
  const [first] = pullDrafts.readDraft(ws, url).comments;
  const d = pullDrafts.removeDraftComments(ws, url, [first.id]);
  assert.deepEqual(d.comments.map((c) => c.body), ['no line']);
});

// a run waiting in its PR monitor, past the limit, whose gate answers `answer`
function runAtLimit(answer) {
  const queued = [];
  const run = {
    ...prFixMethods,
    prFixRounds: MAX_FIX_ROUNDS,
    prMonitorTarget: () => ({ stepId: 'pr_monitor', url: 'https://github.com/o/r/pull/1', card: null }),
    requestApproval: async () => ({ answer }),
    emitEvent: () => {},
    queuePrFix(target, round) { queued.push(round); return { queued: true, round }; },
  };
  return { run, queued };
}

test('#228 prFixFromApp past the limit: onQueued once the owner allows the round', async () => {
  const { run, queued } = runAtLimit('allow');
  let calls = 0;
  const out = run.prFixFromApp({ prompt: 'fix it', onQueued: () => { calls++; } });
  assert.equal(out.limit, true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([queued.length, calls], [1, 1]);
});

test('#228 prFixFromApp past the limit: no onQueued when the owner refuses', async () => {
  const { run, queued } = runAtLimit('stop');
  let calls = 0;
  run.prFixFromApp({ prompt: 'fix it', onQueued: () => { calls++; } });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([queued.length, calls], [0, 0]);
});
