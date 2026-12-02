// #216: the inventory's Scenario Outline edges: a step with `<placeholder>` resolves with the first
// example row, the outline counts once, and its example specs' times (a Playwright suite titled after
// the outline) add up to the scenario's duration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { inventory } = require('../scripts/e2e-inventory');

const FEATURE = `Feature: Gamma

  Scenario Outline: Gamma opens in a <size> window
    Given the app is open in a <size> window
    Then the list has <n> items

    Examples:
      | size  | n |
      | small | 1 |
      | large | 2 |
`;
const STEPS = `const { Given, Then } = require('./fixtures');
Given('the app is open in a {word} window', async () => {});
Then('the list has {int} items', async () => {});
`;
const run = (title, duration, launch) => ({ title, file: 'features/gamma.feature.spec.js', tests: [{ results: [{ duration, steps: [{ title: 'Given the app is open in a small window', duration: launch }] }] }] });
const RESULTS = { suites: [{ title: 'features/gamma.feature.spec.js', file: 'features/gamma.feature.spec.js', specs: [], suites: [{
  title: 'Gamma', specs: [], suites: [{ title: 'Gamma opens in a <size> window', specs: [run('Example #1', 3000, 1000), run('Example #2', 1000, 1000)], suites: [] }],
}] }] };

test('#216 a Scenario Outline resolves its steps with the first example row and sums its examples\' times', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-inventory-outline-'));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  write('package.json', JSON.stringify({ name: 'fixture', private: true, workspaces: [] }));
  write('features/gamma.feature', FEATURE);
  write('features/steps/gamma.steps.js', STEPS);
  write('e2e-suites.json', JSON.stringify({ suites: [{ front: 'shell', suite: 'gamma', features: ['features/gamma.feature'], sources: ['x'] }] }));
  write('.test-output/e2e/results.json', JSON.stringify(RESULTS));
  const inv = inventory({ root });
  assert.equal(inv.scenarios.length, 1);
  const [s] = inv.scenarios;
  assert.deepEqual(s.definitions.map((d) => d.pattern), ['the app is open in a {word} window', 'the list has {int} items']);
  assert.equal(s.definitions[0].text, 'the app is open in a <size> window');
  assert.equal(s.durationMs, 4000);
  assert.equal(inv.times.total.launchMs, 2000);
  assert.equal(inv.totals.unused, 0);
});
