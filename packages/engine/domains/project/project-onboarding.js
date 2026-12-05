// @ts-check
// #291: the analysis's adjustments to the default workflow of each issue type (packages/shared/default-workflow.js
// TYPE_DEFAULTS), shown on the new-project wizard's step 3 badged "from the analysis" with their reason
// (fronts/build/views/projects/project-wizard-workflows-types.js) and saved on the project's `workflowTypes` at Finish.
// - typeAdjustments(facts) → [{ type, name, inputs, reason }]: `facts` is the ways-of-working profile the onboarding's
//   profile job answers (service/areas/workflow-interview.js: { mode, ci, tests, checkCommand, …, formatter }) or
//   null; `reason` an i18n { key } (the wizard's textOf). Rules: changes landing through pull requests (mode
//   remote) → fix in Remote PR; a Prettier config found (or a check command running Prettier) → style.
// - withTypeAdjustments(profile): the profile with them as `typeAdjustments` (only when there are some): the
//   onboarding service (service/areas/project-onboarding.js) applies it to every profile it keeps.

const PRETTIER = /\bprettier\b/i;

/** #291: the analysis's adjustments of the issue types' default workflows (see the header); none without facts. */
function typeAdjustments(facts) {
  if (!facts || typeof facts !== 'object') return [];
  const out = [];
  if (facts.mode === 'remote') out.push({ type: 'fix', name: 'fix', inputs: { mode: 'remote' }, reason: { key: 'onboarding.type_reason_fix_remote' } });
  if (facts.formatter === 'prettier' || PRETTIER.test(String(facts.checkCommand || ''))) {
    out.push({ type: 'style', name: 'style', inputs: {}, reason: { key: 'onboarding.type_reason_style_prettier' } });
  }
  return out;
}

/** #291: `profile` with its `typeAdjustments` computed again (after a change of mode), only when there are some. */
function withTypeAdjustments(profile) {
  if (!profile) return profile;
  const rest = { ...profile };
  delete rest.typeAdjustments;
  const found = typeAdjustments(rest);
  return found.length ? { ...rest, typeAdjustments: found } : rest;
}

module.exports = {
  typeAdjustments,
  withTypeAdjustments,
};
