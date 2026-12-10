// #178: the providers module's contract (packages/engine/domains/providers/index.js, the agent CLIs' turns):
// every export called with a fixture, its result checked against its declared type (helpers/module-contract.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { allowanceOf, checkContract } = require('../helpers/module-contract');

const ENTRY = path.join(__dirname, '..', '..', 'domains', 'providers', 'index.js');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('#178 the providers entry keeps its contract', async () => {
  const fixtures = {
    accountEnv: { args: ['claude', { name: 'work', dir: '/home/u/.claude-work' }] },
    isImagePath: { args: ['shot.png'] },
    isPermissionDenial: { args: [{ kind: 'tool_result', is_error: true, output: 'This command requires approval' }] },
    isQuotaError: { args: ['claude', 'usage limit reached'] },
    isRetryable: { args: [new Error('socket hang up')] },
    isToolTimeout: { args: [{ kind: 'tool_result', output: 'Command timed out after 2m 0.0s' }] },
    quotaResetAt: { args: ['claude', 'usage limit reached', Date.UTC(2026, 0, 1)] },
    resolveCommand: { args: ['git'] },
    sniffImage: { args: [PNG] },
    turnResult: { args: [{ text: 'done', usage: { input: 1, output: 2 }, costUsd: 0, providerSessionId: 's1' }] },
  };
  const r = await checkContract({ entryFile: ENTRY, fixtures, allowance: allowanceOf('providers') });
  assert.deepEqual(r.problems, []);
});
