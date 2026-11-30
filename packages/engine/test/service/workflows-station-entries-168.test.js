// #168: the stations a workflow lists to the UI (workflows:list) carry every entry, so a station is not
// applicable only when every way into it is guarded by an input the item does not meet.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeService } = require('./helpers');
const RunProgress = require('../../../shared/run-progress-model');

const listed = (api, file) => api['workflows:list']().find((w) => w.file === file);
const naOf = (wf, values) => RunProgress.workflowStations({ steps: wf.steps, groups: wf.groups || [], mode: values.mode ?? values.validation ?? null, values }).filter((s) => s.na).map((s) => s.name);

test('workflows:list: Security\'s Secret does not apply to a dependency item, and applies to a secret one', (t) => {
  const { api } = makeService(t);
  const wf = listed(api, 'security.yaml');
  assert.ok(wf && !wf.error, 'security.yaml is listed');
  assert.deepEqual(naOf(wf, { kind: 'dependency', mode: 'remote' }), ['Secret']);
  assert.deepEqual(naOf(wf, { kind: 'secret', mode: 'remote' }), []);
});

test('workflows:list: a station also entered unguarded (sequential, another transition) applies whatever the mode', (t) => {
  const { api } = makeService(t);
  for (const [file, values] of [['analyze-project.yaml', { mode: 'auto' }], ['issue.yaml', { mode: 'validated' }], ['issue.yaml', { mode: 'auto' }]]) {
    const wf = listed(api, file);
    if (!wf || wf.error) continue;
    assert.deepEqual(naOf(wf, values), [], `${file} with ${JSON.stringify(values)}`);
  }
});

test('workflows:list: transitions keep their when and routes; a step lists its own routes', (t) => {
  const { api } = makeService(t);
  const wf = listed(api, 'security.yaml');
  const all = wf.steps.flatMap((s) => s.transitions);
  assert.ok(all.some((tr) => tr.goto && !/inputs\.mode\b/.test(tr.when || '')), 'transitions not about a mode are listed');
  assert.ok(wf.steps.every((s) => Array.isArray(s.routes)));
});
