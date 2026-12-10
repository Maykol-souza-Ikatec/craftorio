// #569 the Documents' failures said and recovered from (packages/engine/fronts/plan/domains/docs.js):
// - a note whose change leaves the document as it was (the lines already say it): applyRequest closes it as already
//   covered ({ commit: null, unchanged: true }), no commit and no raw git error ("Command failed: git ... commit");
// - an undo a later change is in the way of: undoChange answers { commit: null, blockedBy: { commit, subject } }
//   (the screen says it in the interface's language, with the way to that change), never an English error with a hash.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const docs = require('../../fronts/plan/domains/docs');

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-569-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  const created = docs.createDoc(dir, { item: 'covered', doc: 'intent', title: 'Covered', date: '2026-12-10' });
  const lines = fs.readFileSync(path.join(dir, 'docs', 'work', created.item, 'intent.md'), 'utf8').split('\n');
  return { dir, git, item: created.item, lines };
}

test('#569 a note whose change leaves the document unchanged is closed as already covered, not a git error', (t) => {
  const { dir, git, item, lines } = repo(t);
  const at = lines.findIndex((l) => l.startsWith('# ')) + 1;
  const head = git('rev-parse', 'HEAD');
  let out;
  assert.doesNotThrow(() => {
    out = docs.applyRequest(dir, { item, doc: 'intent', messageId: 'note-1', request: 'Keep the title', source: { lines: { start: at, end: at }, text: lines[at - 1] } });
  }, 'the same text again is not an error');
  assert.equal(out.commit, null, 'nothing to commit: no commit');
  assert.equal(out.unchanged, true, 'the request is covered');
  assert.equal(git('rev-parse', 'HEAD'), head, 'HEAD unchanged');
  assert.deepEqual(docs.listChanges(dir, { item }), [], 'no change to review');
});

test('#569 an undo a later change is in the way of names that change, no error and the files as they were', (t) => {
  const { dir, git, item, lines } = repo(t);
  const at = lines.findIndex((l) => l === 'To be written with the writer.') + 1;
  const first = docs.applyRequest(dir, { item, doc: 'intent', messageId: 'req-1', request: 'Say the problem', source: { lines: { start: at, end: at }, text: 'The export is slow.' } }).commit;
  const second = docs.applyRequest(dir, { item, doc: 'intent', messageId: 'req-2', request: 'Say it shorter', source: { lines: { start: at, end: at }, text: 'Export is slow.' } }).commit;
  const head = git('rev-parse', 'HEAD');
  let out;
  assert.doesNotThrow(() => { out = docs.undoChange(dir, { commit: first }); }, 'a refused undo is an answer, not an error');
  assert.equal(out.commit, null, 'nothing undone');
  assert.deepEqual(out.blockedBy, { commit: second, subject: 'Say it shorter' }, 'the later change in the way');
  assert.equal(git('rev-parse', 'HEAD'), head, 'no commit');
  assert.equal(git('status', '--porcelain'), '', 'the files as they were');
});

test('#569 the change named is the one that rewrote the same lines, not a later one elsewhere in the document', (t) => {
  const { dir, git, item, lines } = repo(t);
  const at = lines.indexOf('To be written with the writer.') + 1;
  const far = lines.lastIndexOf('To be written with the writer.') + 1;
  assert.ok(far - at > 3, 'two sections apart');
  const ask = (messageId, request, line, text) => docs.applyRequest(dir, { item, doc: 'intent', messageId, request, source: { lines: { start: line, end: line }, text } }).commit;
  const first = ask('req-1', 'Say the problem', at, 'The export is slow.');
  const second = ask('req-2', 'Say it shorter', at, 'Export is slow.');
  const third = ask('req-3', 'Say who is hurt', far, 'Analysts wait.');
  const out = docs.undoChange(dir, { commit: first });
  assert.equal(out.commit, null, 'nothing undone');
  assert.deepEqual(out.blockedBy, { commit: second, subject: 'Say it shorter' }, 'the change on the same lines, not the newest');
  assert.ok(docs.undoChange(dir, { commit: third }).commit, 'the change elsewhere undoes on its own');
  assert.deepEqual(docs.undoChange(dir, { commit: first }).blockedBy, { commit: second, subject: 'Say it shorter' }, 'still that change');
  assert.ok(docs.undoChange(dir, { commit: second }).commit, 'undoing that change');
  assert.ok(docs.undoChange(dir, { commit: first }).commit, 'unblocks the first');
});
