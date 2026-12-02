// #147 through the service seam: a run started with run:start for an issue of the synced backlog gets
// that issue's `complexity:n` label (the start passes only number/url/title), so its context allowance
// follows it ("complexity 8 → 64M" at its start), and a resumed run keeps the issues its
// workflow.started recorded instead of reading the backlog again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService, roadmapIssue } = require('./helpers');

const FLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-allowance-147 }
orchestrator:
  limits:
    context_per_point: 8M
    context_floor: 12M
    context_ceiling: 120M
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do the work"
`;

async function setup(t, complexity) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'allowance-147.yaml'), FLOW);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'service-allowance-147-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  const writeBacklog = (n) => {
    fs.mkdirSync(ws.backlog, { recursive: true });
    const issue = { ...roadmapIssue(8), labels: [{ name: 'enhancement' }, { name: `complexity:${n}` }] };
    fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: 'https://github.com/o/r', issues: [issue] }));
  };
  writeBacklog(complexity);
  const events = [];
  const ends = [];
  let ended = () => {};
  service.events.on('run:event', (ev) => {
    events.push(ev);
    if (ev.type === 'workflow.finished') { ends.push(ev); ended(); }
  });
  const runEnded = (n) => new Promise((resolve) => {
    ended = () => { if (ends.length >= n) resolve(); };
    ended();
  });
  const ref = { number: 8, url: 'https://github.com/o/r/issues/8', title: 'Issue 8' };
  return { api, p, ref, events, ends, runEnded, writeBacklog };
}

const labelsOf = (ev) => (ev?.issues || []).flatMap((i) => (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)));
const saying = (events, text) => events.filter((e) => JSON.stringify(e).includes(text));

test('#147 run:start for a backlog issue labelled complexity:8 records the label and says "complexity 8 → 64M"', async (t) => {
  const { api, p, ref, events, ends, runEnded } = await setup(t, 8);
  await api['run:start']({ file: 'allowance-147.yaml', inputs: {}, mock: true, projectId: p.id, issues: [ref] });
  await runEnded(1);
  assert.equal(ends[0].status, 'success', `the run finished: ${ends[0].status} ${ends[0].error || ''}`);
  const started = events.find((e) => e.type === 'workflow.started');
  assert.deepEqual(labelsOf(started).filter((l) => l.startsWith('complexity:')), ['complexity:8']);
  assert.equal(saying(events, 'complexity 8 → 64M').length > 0, true, 'the start says its allowance');
});

test('#147 run:start for a backlog issue labelled complexity:2 says "complexity 2 → 16M"', async (t) => {
  const { api, p, ref, events, runEnded } = await setup(t, 2);
  await api['run:start']({ file: 'allowance-147.yaml', inputs: {}, mock: true, projectId: p.id, issues: [ref] });
  await runEnded(1);
  assert.equal(saying(events, 'complexity 2 → 16M').length > 0, true, 'the start says its allowance');
  assert.equal(saying(events, 'complexity 8 →').length, 0);
});

test('#147 a resumed run keeps the complexity its start recorded, even when the backlog changed since', async (t) => {
  const { api, p, ref, events, runEnded, writeBacklog } = await setup(t, 8);
  const { runId } = await api['run:start']({ file: 'allowance-147.yaml', inputs: {}, mock: true, projectId: p.id, issues: [ref] });
  await runEnded(1);
  writeBacklog(2);
  await api['supervisor:resume']({ runId, step: 'work' });
  await runEnded(2);
  const started = events.filter((e) => e.type === 'workflow.started');
  assert.equal(started.length, 2);
  assert.deepEqual(labelsOf(started[1]).filter((l) => l.startsWith('complexity:')), ['complexity:8']);
  const after = events.slice(events.indexOf(started[1]));
  assert.equal(saying(after, 'complexity 2 →').length, 0, 'the resumed run did not take the backlog\'s new label');
});
