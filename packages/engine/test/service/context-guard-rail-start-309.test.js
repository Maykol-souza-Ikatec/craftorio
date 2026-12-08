// #309 through the service seam: the context guard rail saved in Settings (settings.contextGuardRail,
// tokens, through the service's own settings:set) reaches the run: run:start of a workflow without any
// context keys gets that guard rail as its allowance, said at its start ("Context allowance: 300M ...").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService } = require('./helpers');

const FLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-guard-rail-309 }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do the work"
`;

test('#309 a guard rail of 300M saved in Settings is the allowance a run without context keys says at its start', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'guard-rail-309.yaml'), FLOW);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'service-guard-rail-309-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  await api['settings:set']({ contextGuardRail: 300000000 });
  const events = [];
  let ended = () => {};
  const finished = new Promise((resolve) => { ended = resolve; });
  service.events.on('run:event', (ev) => {
    events.push(ev);
    if (ev.type === 'workflow.finished') ended(ev);
  });
  await api['run:start']({ file: 'guard-rail-309.yaml', inputs: {}, mock: true, projectId: p.id });
  const end = await finished;
  assert.equal(end.status, 'success', `the run finished: ${end.status} ${end.error || ''}`);
  const said = events.map((e) => JSON.stringify(e)).filter((s) => s.includes('Context allowance') && s.includes('300M'));
  assert.equal(said.length > 0, true, 'an event of the run says "Context allowance" and "300M"');
});
