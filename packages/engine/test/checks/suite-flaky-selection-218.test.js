// #218 internals of packages/engine/engine/suite-flaky.js: the rerun alone of a failed scenario drops
// scripts/e2e.js's selection (--changed / --screens), so it never reruns whole screen suites.
const test = require('node:test');
const assert = require('node:assert/strict');
const { aloneCommand } = require('../../engine/suite-flaky');

const failures = [{ test: 'roadmap shows the card @issue-218', file: 'fronts/build/features/roadmap/x.feature' }];

test('#218 the rerun alone drops --changed "<base>" and keeps only the failed scenario\'s tag', () => {
  const cmd = aloneCommand('npm run test:e2e -- --changed "main" --grep "@issue-218(?![0-9])|@smoke"', failures, () => null);
  assert.equal(cmd, 'npm run test:e2e -- --grep "@issue-218(?![0-9])"');
});

test('#218 the rerun alone drops --screens a,b and --changed=<base>', () => {
  const cmd = aloneCommand('npm run test:e2e -- --screens roadmap,run --changed=main --grep "@smoke"', failures, () => null);
  assert.equal(cmd, 'npm run test:e2e -- --grep "@issue-218(?![0-9])"');
});

test('#218 a command without a selection is unchanged but for the grep', () => {
  const cmd = aloneCommand('npm run test:e2e -- --grep "@issue-218(?![0-9])|@smoke"', failures, () => null);
  assert.equal(cmd, 'npm run test:e2e -- --grep "@issue-218(?![0-9])"');
});
