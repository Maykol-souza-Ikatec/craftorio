// #184 acceptance, written before the code: while the `ci` step polls a PR/MR that has no check yet (the engine's
// step.probe events with state `none`), the Merge station and the run's header say "waiting for the PR's checks
// (none yet)" instead of a bare "running".
//
// Spec (the interface these tests assume): the run's events → run-progress-model's pure parts (trailOf, then
// pipeline for the stations and estimateProgress for the header): the station holding `ci`, or the header's
// estimate, carries the text (or an i18n key whose English text it is). Which field holds it is the
// implementation's.
const test = require('node:test');
const assert = require('node:assert/strict');
const en = require('../i18n/en.json');

const TEXT = "waiting for the PR's checks (none yet)";
const STEPS = [
  { id: 'develop', type: 'agent', agent: 'developer' },
  { id: 'verify_change', type: 'agent', agent: 'verifier' },
  { id: 'ci', type: 'agent', agent: 'ci_pusher' },
  { id: 'ci_failed', type: 'human_approval' },
  { id: 'pr_monitor', type: 'pr_monitor' },
];
const GROUPS = [
  { name: 'Develop', steps: ['develop'] },
  { name: 'Verify', steps: ['verify_change'] },
  { name: 'Merge', steps: ['ci', 'ci_failed', 'pr_monitor'] },
];
const T0 = Date.parse('2026-11-30T10:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();

function eventsUntilCi(probeState) {
  let seq = 0;
  const ev = (type, data) => ({ type, seq: ++seq, ...data });
  return [
    ev('workflow.started', { ts: at(0) }),
    ev('step.started', { step_id: 'develop', step_type: 'agent', agent: 'developer', ts: at(1) }),
    ev('step.finished', { step_id: 'develop', duration_ms: 1000, ts: at(2) }),
    ev('step.started', { step_id: 'verify_change', step_type: 'agent', agent: 'verifier', ts: at(3) }),
    ev('step.finished', { step_id: 'verify_change', duration_ms: 1000, ts: at(4) }),
    ev('step.started', { step_id: 'ci', step_type: 'agent', agent: 'ci_pusher', ts: at(5) }),
    ev('step.probe', { step_id: 'ci', probe: 'pr_checks', target: 'https://github.com/acme/widgets/pull/42', state: probeState, detail: probeState === 'none' ? 'no check registered on the head commit yet' : '2 of 3 checks still running', action: 'poll', iteration: 1, polls: 1, ts: at(65) }),
  ];
}

// every string in a value (deep)
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}
const says = (s) => s.includes(TEXT) || String(en[s] || '').includes(TEXT);

function shown(probeState) {
  const RP = require('../run-progress-model');
  const trail = RP.trailOf(eventsUntilCi(probeState));
  const stations = RP.pipeline({ steps: STEPS, groups: GROUPS, mode: 'auto', progress: trail, status: 'running' });
  const merge = stations.find((st) => st.steps.includes('ci'));
  const header = RP.estimateProgress({ steps: trail, path: STEPS.map((s) => s.id), status: 'running', startedAt: at(0), now: T0 + 70000, keep: true });
  return { trail, merge, header };
}

test('#184 ci polling a PR with no check yet: the Merge station says "waiting for the PR\'s checks (none yet)"', () => {
  const { trail, merge } = shown('none');
  assert.ok(merge, 'the Merge station');
  assert.equal(merge.current, 'ci');
  const found = strings(merge).some(says) || strings(trail.at(-1)).some(says);
  assert.ok(found, `the Merge station (or its current step's trail entry) says "${TEXT}": ${JSON.stringify({ merge, entry: trail.at(-1) })}`);
});

test('#184 ci polling a PR with no check yet: the run header\'s estimate says "waiting for the PR\'s checks (none yet)"', () => {
  const { trail, header } = shown('none');
  assert.equal(header.step, 'ci');
  const found = strings(header).some(says) || strings(trail.at(-1)).some(says);
  assert.ok(found, `the header (or the current step's trail entry it reads) says "${TEXT}": ${JSON.stringify({ header, entry: trail.at(-1) })}`);
});

test('#184 guard: once checks run (probe pending), the station no longer says none yet', () => {
  const { trail, merge } = shown('pending');
  assert.ok(!strings(merge).some(says) && !strings(trail.at(-1)).some(says), 'no "none yet" while checks run');
});
