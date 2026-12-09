// #166 acceptance tests, written before the code: when a run's agent installs a package itself (`npm install x`,
// `pnpm add x`, `yarn add x`), the package's install scripts (postinstall…) do not run.
//
// Interface the developer implements (assumption, documented here): packages/engine/engine/capabilities.js
// agentEnv(scratch, workers) — the environment of every agent of a run — sets the package managers' own
// "ignore scripts" configuration: `npm_config_ignore_scripts=true` (npm, pnpm and yarn 1 read it) and
// `YARN_ENABLE_SCRIPTS=false` (yarn 2+). `npm test` / `npm run x` still run the named script (npm's documented
// behaviour of ignore-scripts), so the agents' test commands keep working.
const test = require('node:test');
const assert = require('node:assert/strict');
const { agentEnv } = require('../../engine/capabilities');

test('#166 an agent\'s environment makes npm and pnpm install without running scripts', () => {
  assert.equal(agentEnv().npm_config_ignore_scripts, 'true');
});

test('#166 an agent\'s environment makes yarn 2+ install without running scripts', () => {
  assert.equal(agentEnv().YARN_ENABLE_SCRIPTS, 'false');
});

test('#166 the scratch workspace and the test workers keep the no-scripts install configuration', () => {
  const env = agentEnv({ workspace: '/runs/r/scratch/workspace', userData: '/runs/r/scratch/user-data', tmp: '/runs/r/tmp' }, { testWorkers: 2 });
  assert.equal(env.npm_config_ignore_scripts, 'true');
  assert.equal(env.YARN_ENABLE_SCRIPTS, 'false');
  assert.equal(env.CRAFTORIO_SIMULATION_ONLY, '1', 'the existing variables stay');
});
