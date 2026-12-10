// #159: a finished Security run whose owner accepted the risk at major_gate (outputs.accepted_risk) marks its
// findings accepted with the reason, through the Security channel's run:event listener; a mock run, a run without
// the output or with unknown finding ids changes nothing. acceptedRiskOf reads the `findings` input as an array or text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { acceptedRiskOf } = require('@craftorio/engine/domains/security/security-workflow');
const { makeService, gitRepo } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';

test('#159 acceptedRiskOf: the reason and the findings, or null', () => {
  assert.deepEqual(acceptedRiskOf({ outputs: { accepted_risk: ' fixed names ' }, inputs: { findings: ['a', 'b', 'a'] } }), { reason: 'fixed names', ids: ['a', 'b'] });
  assert.deepEqual(acceptedRiskOf({ outputs: { accepted_risk: 'x' }, inputs: { findings: '["a","b"]' } }), { reason: 'x', ids: ['a', 'b'] });
  assert.deepEqual(acceptedRiskOf({ outputs: { accepted_risk: 'x' }, inputs: { findings: 'a, b' } }), { reason: 'x', ids: ['a', 'b'] });
  assert.equal(acceptedRiskOf({ outputs: { accepted_risk: '' }, inputs: { findings: ['a'] } }), null);
  assert.equal(acceptedRiskOf({ outputs: { accepted_risk: 'x' }, inputs: {} }), null);
  assert.equal(acceptedRiskOf(null), null);
});

async function setup(t) {
  const { service, api } = makeService(t, { repoVisibility: async () => 'private' });
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const call = (channel, more = {}) => api[channel]({ projectId: p.id, ...more });
  await call('security:run');
  return { service, call, projectId: p.id };
}

const finished = (projectId, { mock = false, reason, findings }) => ({
  type: 'workflow.finished', run_id: 'r1', status: 'stopped',
  summary: { run_id: 'r1', workflow: 'security', status: 'stopped', mock, project_id: projectId, inputs: { kind: 'dependency', findings }, outputs: { accepted_risk: reason } },
});

test('#159 a Security run that accepted the risk marks its findings accepted with the reason', async (t) => {
  const { service, call, projectId } = await setup(t);
  const before = (await call('security:findings')).findings;
  const target = before.find((f) => f.kind === 'dependency');
  assert.ok(target, 'a dependency finding');
  service.events.emit('run:event', finished(projectId, { mock: true, reason: 'mock run', findings: [target.id] }));
  service.events.emit('run:event', finished(projectId, { reason: '', findings: [target.id] }));
  service.events.emit('run:event', finished(projectId, { reason: 'gone', findings: ['0000000000000000'] }));
  assert.notEqual((await call('security:findings')).findings.find((f) => f.id === target.id).state, 'accepted');
  service.events.emit('run:event', finished(projectId, { reason: 'cookie names are fixed in our code', findings: [target.id] }));
  const after = (await call('security:findings')).findings.find((f) => f.id === target.id);
  assert.equal(after.state, 'accepted');
  assert.match(JSON.stringify(after), /cookie names are fixed in our code/);
});
