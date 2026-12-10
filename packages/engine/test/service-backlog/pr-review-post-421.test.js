// #421 posting Craftorio's review of a person's PR (service/areas/pulls.js postPrReview), at the platform's CLI seam:
// - GitHub: a note on a line the PR's diff does not show goes to the review's body, never as a line comment (GitHub
//   refuses the whole review with it); a review GitHub refuses (HTTP 422: approving one's own PR) is posted again once
//   as a COMMENT with no line comments, and the answer says the PR shows a comment (event COMMENT);
// - GitLab: a note on an unchanged (context) line, or on a renamed file, is posted at the position GitLab accepts
//   (old_line too, the file's old path), so no note is refused.
// Seams (as pr-review-gitlab-retry-421.test.js): the runs + pulls areas on a small ctx over a scratch service's
// workspace; gh through a fake built on ../run/pulls-gh-fake-228.js (the PR's files answered, APPROVE refused once);
// glab through ../run/pulls-glab-fake-230.js (it checks each diff position as GitLab does).
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const ghFake = require('../run/pulls-gh-fake-228');
const glFake = require('../run/pulls-glab-fake-230');

// PR 11's files on GitHub: src/count.js with one hunk, new lines 10 to 13
const FILES = [{ filename: 'src/count.js', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -10,3 +10,4 @@\n const list = items || [];\n let n = 0;\n+let itemCount = 0;\n return list.length;' }];
const REFUSED = 'HTTP 422: Unprocessable Entity (Can not approve your own pull request)';

// the fake gh of #228, plus the PR's files and an APPROVE review refused (when refuseApprove)
function fakeGh({ refuseApprove = false } = {}) {
  const gh = ghFake.fakeGh();
  const isFiles = (args) => (args || []).map(String).some((a) => /pulls\/11\/files/.test(a));
  const refused = (args) => refuseApprove && /"event"\s*:\s*"APPROVE"/.test(String(gh.calls.at(-1)?.sent || '')) && (args || []).includes('--input');
  const reader = async (cli, args = []) => {
    if (isFiles(args)) { gh.calls.push({ via: 'reader', cli, args: args.map(String), sent: args.join(' '), write: false }); return FILES; }
    const out = gh.reader(cli, args);
    await out.catch(() => null);
    if (refused(args)) throw new Error(`gh: ${REFUSED}`);
    return out;
  };
  const runner = async (cli, args = []) => {
    if (isFiles(args)) { gh.calls.push({ via: 'runner', cli, args: args.map(String), sent: args.join(' '), write: false }); return { exit_code: 0, output: JSON.stringify(FILES) }; }
    const out = await gh.runner(cli, args);
    return refused(args) ? { exit_code: 1, output: REFUSED } : out;
  };
  return { reader, runner, posts: () => gh.writes().filter((w) => w.args.includes('--input') && /\/reviews/.test(w.args.join(' '))) };
}

async function areasOver(t, host, repo, prefix) {
  const { service, api } = makeService(t, { readPrJson: host.reader, runPrCommand: host.runner });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  const ws = service.workspace();
  projects.updateProject(ws.projects, p.id, { repo });
  const ctx = { ws, events: new EventEmitter(), host: { readPrJson: host.reader, runPrCommand: host.runner } };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/pulls')(ctx));
  return { ctx, projectId: p.id };
}

// the JSON body of a review post (the --input file's content after the args line)
const bodyOf = (w) => JSON.parse(w.sent.slice(w.sent.indexOf('\n') + 1));

const REVIEW = {
  head: 'bbb2222', score: 90, threshold: 80, summary: 'Looks good.', findings: [],
  notes: [
    { file: 'src/count.js', line: 12, severity: 'minor', description: 'Name the counter itemCount everywhere.' },
    { file: 'src/count.js', line: 40, severity: 'major', description: 'This branch never returns.' },
  ],
};

test('#421 GitHub: a note on a line the diff does not show goes to the review body, the one in the diff is a line comment', async (t) => {
  const gh = fakeGh();
  const { ctx, projectId } = await areasOver(t, gh, ghFake.REPO, 'pr-review-post-gh-');
  const res = await ctx.postPrReview({ projectId, url: ghFake.urlOf(11), review: REVIEW });
  assert.deepEqual([res.ok, res.event], [true, 'APPROVE']);
  const posts = gh.posts();
  assert.equal(posts.length, 1);
  const sent = bodyOf(posts[0]);
  assert.deepEqual(sent.comments.map((c) => [c.path, c.line]), [['src/count.js', 12]]);
  assert.match(sent.body, /This branch never returns\./);
});

test('#421 GitHub: a refused review (422) is posted again once as a COMMENT with every note in its body and no line comment', async (t) => {
  const gh = fakeGh({ refuseApprove: true });
  const { ctx, projectId } = await areasOver(t, gh, ghFake.REPO, 'pr-review-post-gh422-');
  const res = await ctx.postPrReview({ projectId, url: ghFake.urlOf(11), review: REVIEW });
  assert.deepEqual([res.ok, res.event], [true, 'COMMENT']);
  const posts = gh.posts();
  assert.equal(posts.length, 2);
  const [first, second] = posts.map(bodyOf);
  assert.equal(first.event, 'APPROVE');
  assert.equal(second.event, 'COMMENT');
  assert.equal(Array.isArray(second.comments) && second.comments.length > 0, false);
  assert.match(second.body, /Name the counter itemCount everywhere\./);
  assert.match(second.body, /This branch never returns\./);
  assert.match(second.body, /90/);
});

test('#421 GitLab: notes on a context line and on a renamed file are posted at positions GitLab accepts (old_line, old_path)', async (t) => {
  const glab = glFake.fakeGlab();
  const { ctx, projectId } = await areasOver(t, { reader: glab.reader, runner: glab.runner }, glFake.REPO, 'pr-review-post-gl-');
  const review = {
    head: 'bbb2222', score: 90, threshold: 80, summary: 'Looks good.', findings: [],
    notes: [
      { file: 'src/count.js', line: 10, description: 'Default the list once.' },
      { file: 'docs/the-guide.md', line: 2, description: 'Say what the intro covers.' },
    ],
  };
  const res = await ctx.postPrReview({ projectId, url: glFake.urlOf(11), review });
  assert.equal(res.ok, true);
  const discussions = glab.writes().filter((w) => /discussions/.test(w.sent) && w.input?.position);
  assert.deepEqual(discussions.map((w) => [w.input.position.new_path, w.failed === true]), [['src/count.js', false], ['docs/the-guide.md', false]]);
  const renamed = discussions[1].input.position;
  assert.deepEqual([renamed.old_path, renamed.old_line, renamed.new_line], ['docs/guide.md', 2, 2]);
  assert.deepEqual([discussions[0].input.position.old_line, discussions[0].input.position.new_line], [10, 10]);
  const note = glab.writes().filter((w) => /mr note/.test(w.sent)).map((w) => w.sent).join('\n');
  assert.doesNotMatch(note, /refused on their line/);
});
