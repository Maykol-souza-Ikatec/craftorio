// #133: the roadmap view marks an item whose inputs its workflow would refuse also when that workflow
// is one only the project's repository declares (#485: no workspace copy, read from the checkout through
// repository-workflows.js projectWorkflowFiles), next to an item of a bundled workflow in the same draw.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService, roadmapIssue } = require('./helpers');
const { repoWithManifest } = require('../repo-workflow-fixtures-485');

const REPO_FLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: repo-flow
inputs:
  task: { type: string, required: true }
  repo_path: { type: string, required: true }
  level: { type: string, enum: [low, mid], default: low }
agents:
  a: { provider: claude, model: m, session: ephemeral, capabilities: { tools: [read] } }
steps:
  - id: committed
    agent: a
    prompt: "do the work"
`;

async function drawn(t, items) {
  const { api, service } = makeService(t);
  const ws = service.workspace();
  const repo = repoWithManifest(t);
  repo.write({ '.multiagent/workflows/repo-flow.yaml': REPO_FLOW });
  repo.commit('the flow takes a level');
  const project = await api['projects:create']({ name: 'demo', folder: repo.dir });
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${project.id}.json`), JSON.stringify({ projectId: project.id, platform: 'github', repo: 'https://github.com/o/r', issues: [roadmapIssue(1), roadmapIssue(2)], pullRequests: [] }));
  await api['roadmap:save']({ projectId: project.id, stages: [{ name: 'One', note: '', items }], label: 'Planned' });
  const view = await api['roadmap:get']({ projectId: project.id });
  const all = view.stages.flatMap((s) => s.items);
  const numberOf = (x) => (x.issues || []).map((i) => (typeof i === 'object' ? i.number : i))[0] ?? x.number;
  return (n) => all.find((x) => numberOf(x) === n);
}

test('#133 an item of a repository-only workflow whose input is outside its enum is marked, naming the input', async (t) => {
  const item = await drawn(t, [{ workflow: 'repo-flow.yaml', issues: [1], mock: true, inputs: { level: 'high' } }]);
  const errors = (item(1).inputErrors || []).map(String);
  assert.ok(errors.some((e) => e.includes('level') && e.includes('low') && e.includes('mid')), `inputErrors: ${JSON.stringify(item(1).inputErrors)}`);
});

test('#133 in one draw, a repository-only item and a bundled-workflow item are each judged by their own workflow', async (t) => {
  const item = await drawn(t, [
    { workflow: 'repo-flow.yaml', issues: [1], mock: true, inputs: { level: 'mid' } },
    { workflow: 'feature.yaml', issues: [2], mock: true, inputs: { no_tests: true } },
  ]);
  assert.equal((item(1).inputErrors || []).length, 0);
  assert.ok((item(2).inputErrors || []).map(String).some((e) => e.includes('no_tests')), `inputErrors: ${JSON.stringify(item(2).inputErrors)}`);
});
