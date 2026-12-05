// #291 (spec R14 of craftorio-docs intents/2026-12-05-workflows-by-intent): the workflow of each issue type, shown
// in Project Settings › Workflows ("Workflow per issue type", fronts/build/features/steps/project-settings.steps.js)
// and on the new-project wizard's step 3 (features/steps/onboarding.steps.js). Shared by both step files.
//
// A type's workflow is a native <select> whose option is the workflow's file name (its value, or the start of
// its text: "fix · PR remoto"); its badge carries data-badge, a word that does not depend on the interface
// language: default | adjusted | repository | analysis | soon ("coming soon · uses feature": the default
// workflow is not installed yet, the type runs feature meanwhile).

const { expect } = require('@playwright/test');
const { typeFallback } = require('@craftorio/shared/default-workflow');

const ISSUE_TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];

// the words of the scenarios → data-badge
const BADGES = {
  default: 'default',
  adjusted: 'adjusted',
  'from the repository': 'repository',
  'from the analysis': 'analysis',
  'coming soon': 'soon',
};

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "fix" matches "fix" and "fix · PR remoto", never "fix-later"
const namesWorkflow = (name) => new RegExp(`^\\s*${escapeRe(name)}(?![\\w-])`);

// "feat, fix, perf" → ['feat', 'fix', 'perf']
function typeList(text) {
  const types = String(text).split(/\s*,\s*|\s+and\s+/).map((s) => s.trim()).filter(Boolean);
  const unknown = types.filter((t) => !ISSUE_TYPES.includes(t));
  if (unknown.length) throw new Error(`not an issue type: ${unknown.join(', ')} (expected ${ISSUE_TYPES.join(', ')})`);
  return types;
}

function badgeOf(words) {
  const badge = BADGES[String(words).trim().toLowerCase()];
  if (!badge) throw new Error(`badged "${words}": expected one of ${Object.keys(BADGES).map((w) => `"${w}"`).join(', ')}`);
  return badge;
}

// the workflow a type's select shows: its value, else its selected option's text
const shownWorkflow = (select) => select.evaluate((el) => {
  const opt = el.selectedOptions?.[0];
  return `${el.value || ''}\n${(opt?.textContent || '').trim()}`;
});

async function expectWorkflow(select, name, message, timeout) {
  const re = namesWorkflow(name);
  await expect.poll(async () => (await shownWorkflow(select)).split('\n').some((s) => re.test(s)), { message, timeout }).toBe(true);
}

// picks the option of the workflow named `name` (by its value, else by the start of its text)
async function pickWorkflow(select, name, timeout) {
  await expect(select).toBeEnabled({ timeout });
  const value = await select.evaluate((el, n) => {
    const re = new RegExp(`^\\s*${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    const opt = [...el.options].find((o) => o.value === n) || [...el.options].find((o) => re.test(o.textContent || ''));
    return opt ? opt.value : null;
  }, name);
  if (value == null) throw new Error(`no workflow "${name}" among the options`);
  await select.selectOption(value);
  return value;
}

// the badge says the right word; "coming soon" also names the workflow the type runs meanwhile (feature)
async function expectBadge(badge, words, message, timeout, type) {
  const want = badgeOf(words);
  await expect(badge, message).toBeVisible({ timeout });
  await expect(badge, message).toHaveAttribute('data-badge', want, { timeout });
  // the fallback of default-workflow.js (the demo project sets no Feature / Fix entry: their bundled workflows)
  const meanwhile = typeFallback(type);
  if (want === 'soon') await expect(badge, `${message}: says it runs ${meanwhile} meanwhile`).toContainText(`uses ${meanwhile}`);
}

module.exports = { ISSUE_TYPES, typeList, badgeOf, expectWorkflow, pickWorkflow, expectBadge, shownWorkflow };
