// #38 acceptance, written before the code: the Product Owner's simulated Create (Criar) on a project with NO repository
// adds the draft to the local backlog as a simulated issue (nothing is sent to a platform), so a new user gets a first
// issue. The answer is a filing, not a preview: it names the new issue's number, which "Create + roadmap" (Criar +
// roadmap, fronts/build/views/backlog/backlog-po.js: it plans `out.filed.number` when `!out.preview`) then plans; the
// simulated issue can be planned in simulation. A project WITH a repository still only previews (guard; the existing
// preview tests stay as they are).
// Seams: the service's api['po:ask'] (mock) / api['po:file'] in simulation-only (CRAFTORIO_SIMULATION_ONLY=1 forces
// preview), read back through 'backlog:get' / 'roadmap:get'; the repository guard through productOwner.fileDraft with
// a CLI boundary (`exec`) that must not run.
// Name the developer provides: the issue record's `simulated: true`.
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const productOwner = require('../../domains/po/product-owner');
const local = require('../../domains/backlog/local-backlog');
const { ISSUE_WORKFLOW, makeService } = require('../service/helpers');

const QUESTION = 'Login crashes every time I click save on the settings page';

async function noRepoDraft(t, name) {
  const { service, api } = makeService(t);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), `po-simulated-38-${name}-`));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'field notes', folder });
  const asked = await api['po:ask']({ projectId: p.id, question: QUESTION, mock: true, mode: 'issue', attachments: [], issues: [] });
  const title = asked?.message?.issue?.draft?.title;
  assert.equal(typeof title, 'string', 'the Product Owner drafted an issue');
  return { ws: service.workspace(), api, p, asked, title };
}
const issuesOf = async (api, projectId) => (await api['backlog:get']({ projectId }))?.issues || [];

test('#38 simulated Create on a project with no repository adds the draft to the local backlog, marked simulated', async (t) => {
  const { api, p, asked, title } = await noRepoDraft(t, 'create');
  await api['po:file']({ projectId: p.id, at: asked.message.ts, action: 'create', preview: true });
  const listed = (await issuesOf(api, p.id)).map((i) => [i.title, i.state, i.simulated === true]);
  assert.deepEqual(listed, [[title, 'open', true]]);
});

test('#38 simulated Create on a project with no repository answers a filing (not a preview) naming the new issue', async (t) => {
  const { api, p, asked, title } = await noRepoDraft(t, 'answer');
  const out = await api['po:file']({ projectId: p.id, at: asked.message.ts, action: 'create', preview: true });
  const issue = (await issuesOf(api, p.id)).find((i) => i.title === title);
  assert.equal(Number.isInteger(issue?.number), true, 'the Backlog lists the new issue');
  assert.deepEqual([out?.preview, out?.filed?.number], [false, issue.number]);
});

test('#38 Create + roadmap in simulation: the simulated issue the Product Owner filed is planned in a roadmap stage', async (t) => {
  const { ws, api, p, asked, title } = await noRepoDraft(t, 'roadmap');
  const out = await api['po:file']({ projectId: p.id, at: asked.message.ts, action: 'create', preview: true });
  const number = out?.filed?.number;
  assert.equal(Number.isInteger(number), true, `po:file named the filed issue: ${JSON.stringify(out?.filed)}`);
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  await api['backlog:assign']({ projectId: p.id, numbers: [number], workflow: 'fixture-issue.yaml', mock: true });
  const stages = (await api['roadmap:get']({ projectId: p.id }))?.stages || [];
  const planned = stages.flatMap((s) => s.items || []).flatMap((item) => (item.issues || [item]).map((i) => i.number));
  assert.deepEqual([stages.length, planned], [1, [number]]);
  assert.equal((await issuesOf(api, p.id)).find((i) => i.number === number)?.title, title);
});

test('#38 simulated Create on a project with a repository still only previews: nothing added to the local backlog (guard)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-simulated-38-repo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const runsDir = path.join(dir, 'runs');
  const asked = await productOwner.ask({ backlogDir: dir, projectId: 'demo', runsDir, question: QUESTION, data: { projectId: 'demo', issues: [] }, mock: true, mode: 'issue' });
  const draft = productOwner.currentDraft(asked.messages);
  const exec = async () => { throw new Error('a preview runs no CLI'); };
  const out = await productOwner.fileDraft({
    backlogDir: dir, projectId: 'demo', runsDir, at: draft.message.ts, action: 'create', preview: true,
    platform: 'github', repo: 'https://github.com/example/repo', exec,
  });
  assert.equal(out.preview, true);
  assert.match(String(out.message.text), /Preview/);
  assert.equal(local.readLocalIssues(dir, 'demo'), null, 'no local issue file');
});
