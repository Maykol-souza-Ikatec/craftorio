// #148 a chained resume keeps the full path: restoreLightPath (run/setup.js) puts `vars.light_path: full`
// on the start notice, so the resumed run's own log carries it for the next resume (supervisor.js lightPathOf).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { methods } = require('../engine/run/setup');

test('#148 restoreLightPath records light_path full on the start notice of a resumed run', () => {
  const notice = { level: 'info', message: 'light path: complexity 1' };
  const run = { lightStart: true, lightNotice: notice, inputs: { route: 'auto', complexity: 1 }, ctx: { vars: { light_path: 'full' } } };
  methods.restoreLightPath.call(run);
  assert.deepEqual(notice.vars, { light_path: 'full' });
  assert.match(notice.message, /full path/);
});

test('#148 restoreLightPath leaves the notice alone when the run never gave the light path up', () => {
  const notice = { level: 'info', message: 'light path: complexity 1' };
  const run = { lightStart: true, lightNotice: notice, inputs: { route: 'auto', complexity: 1 }, ctx: { vars: {} } };
  methods.restoreLightPath.call(run);
  assert.equal(notice.vars, undefined);
});
