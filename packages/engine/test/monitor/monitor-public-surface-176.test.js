// Characterization of the monitor module before its typed entry (#176): the exports the AI front
// uses today (packages/engine/fronts/ai/areas/monitor.js) and what the pure ones return. Pins what
// the code does now.
const test = require('node:test');
const assert = require('node:assert/strict');

const connectors = () => require('../../domains/monitor/connectors');
const grouping = () => require('../../domains/monitor/grouping');
const store = () => require('../../domains/monitor/monitor-store');

const typeOf = (v) => (Array.isArray(v) ? 'array' : typeof v);

test('#176 pin: the monitor exports used outside the module', () => {
  const surface = {
    connectors: [connectors(), ['pollSource', 'webhookEvents']],
    grouping: [grouping(), ['fingerprint', 'groupErrors', 'sparkOf']],
    'monitor-store': [store(), ['readState', 'writeState']],
  };
  for (const [file, [mod, names]] of Object.entries(surface)) {
    for (const name of names) assert.equal(typeOf(mod[name]), 'function', `${file}.${name}`);
  }
});

test('#176 pin: fingerprint ignores the id and the time', () => {
  const { fingerprint } = grouping();
  assert.equal(fingerprint({ status: 500, title: 'Boom', message: 'bad thing', id: 'x', time: 1 }), 'f24d28a85ad63cbf');
  assert.equal(fingerprint({ status: 500, title: 'Boom', message: 'bad thing', id: 'y', time: 2 }), 'f24d28a85ad63cbf');
  assert.equal(fingerprint({ title: 'Boom' }), '5bdae36bf5493d8b');
});

test('#176 pin: groupErrors and sparkOf on events with no status nor id', () => {
  const { fingerprint, groupErrors, sparkOf } = grouping();
  const now = 3600e3;
  const events = [{ title: 'A', time: now - 100 }, { title: 'A', time: now - 700e3 }, { title: 'B', time: now - 100 }];
  assert.deepEqual(groupErrors(events), [
    { fingerprint: '5bdae36bf5493d8b', title: 'Error', status: 'ERR', message: '', where: null, count: 3, firstSeen: null, lastSeen: null },
  ]);
  assert.deepEqual(sparkOf(events, fingerprint({ title: 'A' }), { now }), [0, 0, 0, 0, 0, 0]);
});

test('#176 pin: webhookEvents turns one payload object into one event, anything else into none', () => {
  const { webhookEvents } = connectors();
  assert.deepEqual(webhookEvents({ title: 'Boom', message: 'bad', status: 500 }, 'src1', 1000), [
    { title: 'Boom', message: 'bad', status: 500, id: '073c72734edbd7942427770d', at: 1000, source: 'src1' },
  ]);
  assert.deepEqual(webhookEvents([{ title: 'A' }, { title: 'B' }], 'src1', 1000), []);
  assert.deepEqual(webhookEvents(null, 'src1', 1000), []);
});
