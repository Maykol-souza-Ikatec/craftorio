// #291 (spec R14): the analysis's adjustments to the default workflow of each issue type, shown in the wizard's
// step 3 badged "from the analysis" with their reason. Acceptance tests, written before the code.
// Seam: packages/engine/domains/project/project-onboarding.js typeAdjustments(facts) → [{ type, name, inputs, reason }].
// Assumed facts shape: the Ways of working profile the onboarding's profile job already answers
// (packages/engine/service/areas/workflow-interview.js: { mode, ci, tests, testCommand, checkCommand, e2eCommand,
// languages, kind, release }) plus `formatter` (the formatter whose config was found, e.g. 'prettier'; a check
// command running it counts too). Rules pinned here: changes landing through pull requests (mode 'remote') →
// fix with inputs.mode 'remote'; a Prettier config found → style; a plain local profile → no adjustment.
// The reason is a non-empty string or an i18n { key, params } (the wizard's textOf resolves both).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/project/project-onboarding');

const LOCAL = { mode: 'local', ci: 'none', tests: 'unit', testCommand: 'npm test', checkCommand: null, e2eCommand: null, languages: ['javascript'], kind: 'backend', release: null };
const plain = (x) => JSON.parse(JSON.stringify(x));
const hasReason = (r) => (typeof r === 'string' ? r.trim().length > 0 : !!(r && typeof r.key === 'string' && r.key));

test('#291 typeAdjustments: a repository whose changes land through pull requests gets fix in Remote PR, with its reason', () => {
  const { typeAdjustments } = load();
  const out = plain(typeAdjustments({ ...LOCAL, mode: 'remote' }));
  const fix = out.find((a) => a.type === 'fix');
  assert.ok(fix, `a fix adjustment: ${JSON.stringify(out)}`);
  assert.deepEqual([fix.name, fix.inputs?.mode, hasReason(fix.reason)], ['fix', 'remote', true]);
});

test('#291 typeAdjustments: a Prettier config found adjusts style, with its reason', () => {
  const { typeAdjustments } = load();
  const out = plain(typeAdjustments({ ...LOCAL, formatter: 'prettier', checkCommand: 'npx prettier --check .' }));
  const style = out.find((a) => a.type === 'style');
  assert.ok(style, `a style adjustment: ${JSON.stringify(out)}`);
  assert.deepEqual([style.name, hasReason(style.reason)], ['style', true]);
});

test('#291 typeAdjustments: a plain local profile (no PRs, no formatter) adjusts nothing', () => {
  const { typeAdjustments } = load();
  assert.deepEqual(plain(typeAdjustments(LOCAL)), []);
});

test('#291 typeAdjustments: no facts (an analysis skipped) adjusts nothing and does not throw', () => {
  const { typeAdjustments } = load();
  assert.deepEqual([plain(typeAdjustments(null)), plain(typeAdjustments(undefined))], [[], []]);
});

test('#291 typeAdjustments: every adjustment names a known type and carries { type, name, inputs, reason }', () => {
  const { typeAdjustments } = load();
  const types = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
  const out = plain(typeAdjustments({ ...LOCAL, mode: 'remote', ci: 'pr+release', formatter: 'prettier' }));
  assert.equal(out.length >= 2, true, JSON.stringify(out));
  const bad = out.filter((a) => !types.includes(a.type) || typeof a.name !== 'string' || !a.name || typeof a.inputs !== 'object' || !hasReason(a.reason));
  assert.deepEqual(bad, []);
});
