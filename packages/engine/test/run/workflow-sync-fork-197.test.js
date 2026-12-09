// #197 Sync a fork with the original: the bundled workflow workflows/sync-fork.yaml, read through the engine's
// loader (loadWorkflow, which validates it). Acceptance tests written before the workflow exists; no run is
// started (the whole simulated runs live in test/slow/).
//
// The shape these tests assume:
// - an agent `developer` and a step run by it that resolves the merge's conflicts (its prompt speaks of
//   conflicts); nothing anywhere resolves them across the board with `-X ours` / `-X theirs`
//   (`--strategy-option ours|theirs`);
// - a `type: suite` step (build and the project's suite on the merged branch; its failures checked on the base,
//   #211 / #405) before the landing gate;
// - the landing gate: a `human_approval` step after the suite whose `approved` transition lands the branch
//   (`merge` or an `action`) and whose `rejected` transition lands nothing (the branch is kept); its message
//   shows the commits brought in (with the release tags crossed), the conflicts and their resolutions, and the
//   suite's result (`steps.<suite id>.`);
// - nothing is ever pushed to `upstream` (no `git push ... upstream` in any command, action or prompt).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const FILE = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'sync-fork.yaml');
const load = () => loadWorkflow(FILE);
const text = () => fs.readFileSync(FILE, 'utf8');
const isGate = (s) => s.type === 'human_approval';
const transitionOf = (step, word) => (step.transitions || []).find((tr) => new RegExp(`^\\s*${word}\\s*$`).test(String(tr.when || '')));
const lands = (tr) => !!tr && (!!tr.merge || !!tr.action);
// the gate that lands the sync: a human_approval whose approved transition merges or runs an action
const landingGate = (wf) => wf.steps.find((s) => isGate(s) && lands(transitionOf(s, 'approved')));

test('#197 workflows/sync-fork.yaml exists and loads with the engine\'s loader', () => {
  assert.equal(fs.existsSync(FILE), true, 'workflows/sync-fork.yaml');
  const wf = load();
  assert.ok(Array.isArray(wf.steps) && wf.steps.length > 0, 'it has steps');
});

test('#197 sync-fork: a developer step resolves the conflicts, never with -X ours / -X theirs across the board', () => {
  const wf = load();
  assert.ok(wf.agents?.developer, 'an agent named developer');
  const steps = wf.steps.filter((s) => s.agent === 'developer');
  assert.ok(steps.length > 0, 'a step run by the developer');
  const prompts = steps.map((s) => JSON.stringify(s)).join('\n') + JSON.stringify(wf.agents.developer);
  assert.match(prompts, /conflict/i, 'the developer\'s step is about the merge\'s conflicts');
  assert.doesNotMatch(text(), /-X\s*(ours|theirs)\b|strategy-option[=\s]+(ours|theirs)\b/i);
});

test('#197 sync-fork: the build and the suite run on the merged branch before the landing gate', () => {
  const wf = load();
  const suite = wf.steps.findIndex((s) => s.type === 'suite');
  assert.notEqual(suite, -1, 'a type: suite step');
  const gate = landingGate(wf);
  assert.ok(gate, 'a human_approval step whose approved transition lands the branch');
  assert.ok(wf.steps.indexOf(gate) > suite, 'the landing gate comes after the suite');
});

test('#197 sync-fork: the gate shows the commits brought in, the tags crossed, the conflicts and the test result; reject lands nothing', () => {
  const wf = load();
  const gate = landingGate(wf);
  assert.ok(gate, 'the landing gate');
  const suiteId = wf.steps.find((s) => s.type === 'suite')?.id;
  const message = String(gate.message || '');
  assert.match(message, /commit/i, 'the commits brought in');
  assert.match(message, /tag/i, 'the release tags crossed');
  assert.match(message, /conflict/i, 'the conflicts and their resolutions');
  assert.ok(suiteId && message.includes(`steps.${suiteId}.`), `the suite's result (steps.${suiteId}.) in the message`);
  const rejected = transitionOf(gate, 'rejected');
  assert.ok(rejected, 'a rejected transition');
  assert.equal(lands(rejected), false, 'reject keeps the branch, lands nothing');
});

test('#197 sync-fork never pushes to upstream', () => {
  assert.equal(fs.existsSync(FILE), true, 'workflows/sync-fork.yaml');
  // a prompt may say "never push to upstream"; a command or an action may not do it
  const lines = text().split('\n').filter((l) => /git\s+push\b.*\bupstream\b/.test(l) && !/\b(never|not)\b/i.test(l));
  assert.deepEqual(lines, [], 'no `git push ... upstream`');
});
