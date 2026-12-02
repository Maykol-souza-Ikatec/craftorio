// Each E2E screen suite stays within its budget (#219): e2e-suites.json gives a suite
// `budget: { scenarios, stepDefinitions }`, and `npm run check` (rule `e2e-budget`) refuses a suite
// whose scenarios, or distinct step definitions used by its scenarios, are above it. The finding names
// the suite and its last scenarios in feature-file order (the one added may be another: the rule
// sees counts, not history). A step file that does not load is a finding too: its definitions would
// be missing and the suite's count would drop below the truth. An issue extends the screen's
// scenarios first (skills/e2e-scenarios); a budget can only be lowered: raising one is an explicit
// edit the review flags (docs/agents/testing/e2e-suites.md, skills/code-review).
// A repository without e2e-suites.json, and a suite without a `budget`, have nothing to check.
// → [{ suite, message }]; suiteCounts(root) → { '<front>/<suite>': { scenarios, stepDefinitions, names } }

const fs = require('fs');
const path = require('path');
const {
  inventory,
  readSuites,
} = require('./e2e-inventory');

function suiteCounts(root, inv = inventory({ root })) {
  const out = {};
  for (const sc of inv.scenarios) {
    if (!sc.suite) continue;
    const c = (out[sc.suite] ||= { scenarios: 0, stepDefinitions: 0, names: [], defs: new Set() });
    c.scenarios++;
    c.names.push(sc.name);
    for (const d of sc.definitions) if (d.file) c.defs.add(`${d.file}\n${d.pattern}`);
  }
  for (const c of Object.values(out)) {
    c.stepDefinitions = c.defs.size;
    delete c.defs;
  }
  return out;
}

function checkE2eBudget(root) {
  if (!fs.existsSync(path.join(root, 'e2e-suites.json'))) return [];
  const budgeted = readSuites(root).filter((s) => s.budget);
  if (!budgeted.length) return [];
  const inv = inventory({ root });
  const out = (inv.loadErrors || []).map((e) => ({ suite: null, message: `${e.file}: does not load: ${e.message} (its step definitions are missing from the suites' counts)` }));
  const counts = suiteCounts(root, inv);
  for (const s of budgeted) {
    const id = `${s.front}/${s.suite}`;
    const c = counts[id] || { scenarios: 0, stepDefinitions: 0, names: [] };
    const { scenarios, stepDefinitions } = s.budget;
    if (Number.isInteger(scenarios) && c.scenarios > scenarios) {
      const last = c.names.slice(scenarios);
      out.push({ suite: id, message: `${id}: ${c.scenarios} scenarios, budget ${scenarios} (the suite's last ${last.length} in file order: "${last.join('", "')}"; the one added may be another): extend the scenario that already walks the path (tag it @issue-<n>) instead of adding one; a budget is raised only by an explicit edit of e2e-suites.json` });
    }
    if (Number.isInteger(stepDefinitions) && c.stepDefinitions > stepDefinitions) {
      out.push({ suite: id, message: `${id}: ${c.stepDefinitions} step definitions, budget ${stepDefinitions}: use a definition the suite already uses, or merge two of the suite's definitions into one parameterised; when the new phrase is really needed, raise stepDefinitions by exactly that number in the same commit and give the phrase and the reason in e2e_note (an explicit edit the review flags)` });
    }
  }
  return out;
}

module.exports = {
  checkE2eBudget,
  suiteCounts,
};
