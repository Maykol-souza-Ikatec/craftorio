// #143 acceptance tests (written before the code): the New project wizard's analyses
// (fronts/build/views/projects/project-wizard.js) give their estimate in tokens by default, in dollars
// with the setting. On the real page (project-wizard-helpers.js), as project-wizard-costs-74.test.js.
//
// Contract assumed (the developer implements it):
// - settings.costUnit: 'tokens' (default, also when missing) | 'dollars', read from state.settings
//   (api.getSettings at boot).
// - api.seedEstimate({ projectId, seedId: 'ways-of-working' }) → { costUsd, tokens, free, basis } and
//   api.architectureEstimate(projectId) → { estimate: { usd, tokens } }: `tokens` the estimated
//   input + output (a number).
// - tokens: the estimate beside Analyze with AI (data-testid="wizard-workflows-choice-cost") reads
//   "<figure> tokens" (I18n.formatTokens), the profile's plus the project map's; dollars: as today.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const PROFILE = { mode: 'local', release: 'milestone', testCommand: 'npm test', ci: 'none', tests: 'unit', languages: ['js'] };
const textOf = (html) => H.visibleText(html).replace(/[  ]/g, ' ');

// the profile: US$ 0.4159, 300k tokens; the project map: US$ 0.7384, 900k tokens → 1.2M tokens, US$ 1.15
const apiOf = (settings) => ({
  getSettings: async () => ({ ...settings }),
  seedEstimate: async () => ({ costUsd: 0.4159, tokens: 300000, free: false, basis: 2 }),
  architectureEstimate: async () => ({ estimate: { usd: 0.7384, tokens: 900000, basis: 2 } }),
  architectureCity: async () => null,
  architectureReport: async () => ({ report: { id: 'r1', costUsd: null }, findings: [] }),
  workflowInterviewLast: async () => ({ profile: PROFILE, evidence: {}, questions: [], simulated: false, date: '2026-11-25T10:00:00Z', costUsd: null }),
  getBacklog: async () => ({ issues: [] }),
});
async function choiceCost(settings) {
  const app = await W.atAnalysis({ api: apiOf(settings) });
  await app.settle(10);
  return textOf(W.byTestId(W.wizardMarkup(app), 'wizard-workflows-choice-cost')?.outer || '').trim();
}

test('#143 wizard: by default the analyses\' estimate beside Analyze with AI reads in tokens', async () => {
  const cost = await choiceCost({});
  assert.match(cost, /1[.,]2M\s*tokens/);
  assert.doesNotMatch(cost, /\$/);
});

test('#143 wizard with Dollars: the analyses\' estimate reads in US$ as today', async () => {
  const cost = await choiceCost({ costUnit: 'dollars' });
  assert.match(cost, /\$1\.15/);
  assert.doesNotMatch(cost, /tokens/);
});
