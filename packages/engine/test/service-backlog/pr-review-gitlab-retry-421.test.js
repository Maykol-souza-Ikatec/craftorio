// #421 posting Craftorio's review on a GitLab MR (service/areas/pulls.js postPrReview / postGitlabReview): when the
// final note fails after the line discussions and the approval were posted, the answer carries `pending` (only the
// note is left), and the retry given it back posts that note alone, never the discussions or the approval twice.
// Seams (as pulls-gitlab-230.test.js): the runs + pulls areas on a small ctx over a scratch service's workspace, glab
// through the host's readPrJson / runPrCommand (../run/pulls-glab-fake-230.js records every call).
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { REPO, fakeGlab, urlOf } = require('../run/pulls-glab-fake-230');

async function setup(t, glabOpts) {
  const glab = fakeGlab(glabOpts);
  const { service, api } = makeService(t, { readPrJson: (cli, args) => glab.reader(cli, args), runPrCommand: (cli, args) => glab.runner(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-review-gitlab-retry-421-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  const ws = service.workspace();
  projects.updateProject(ws.projects, p.id, { repo: REPO });
  const ctx = { ws, events: new EventEmitter(), host: { readPrJson: (cli, args) => glab.reader(cli, args), runPrCommand: (cli, args) => glab.runner(cli, args) } };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/pulls')(ctx));
  return { glab, ctx, projectId: p.id };
}

const REVIEW = { head: 'bbb2222', score: 90, threshold: 80, summary: 'Looks good.', notes: [{ file: 'src/count.js', line: 12, body: 'Use a const here.' }], findings: [] };
const writesOf = (glab, re) => glab.writes().filter((w) => re.test(w.sent)).length;

test('#421 a failed final note on GitLab is retried alone: no discussion nor approval posted twice', async (t) => {
  const { glab, ctx, projectId } = await setup(t, { failOnce: /mr note/ });
  const first = await ctx.postPrReview({ projectId, url: urlOf(11), review: REVIEW });
  assert.equal(first.ok, false);
  assert.equal(first.pending?.event, 'APPROVE');
  assert.match(String(first.pending?.text), /Looks good\./);
  const discussions = writesOf(glab, /discussions/);
  const approvals = writesOf(glab, /mr approve/);
  assert.equal(approvals, 1);

  const again = await ctx.postPrReview({ projectId, url: urlOf(11), review: { ...REVIEW, pending: first.pending } });
  assert.deepEqual([again.ok, again.event], [true, 'APPROVE']);
  assert.deepEqual([writesOf(glab, /discussions/), writesOf(glab, /mr approve/), writesOf(glab, /mr note/)], [discussions, approvals, 2]);
});
