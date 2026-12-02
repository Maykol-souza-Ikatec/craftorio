// Each E2E screen suite stays within its budget (#219): e2e-suites.json gives a suite
// `budget: { scenarios, stepDefinitions }`, and `npm run check` (rule `e2e-budget`) refuses a suite
// whose scenarios, or distinct step definitions used by its scenarios, are above it. The finding names
// the suite and the scenarios past the budget (in feature-file order, so a scenario added at the end
// is named). An issue extends the screen's scenarios first (skills/e2e-scenarios); a budget can only
// be lowered: raising one is an explicit edit the review flags (docs/agents/testing/e2e-suites.md).
// A repository without e2e-suites.json, and a suite without a `budget`, have nothing to check.
// → [{ suite, message }]; suiteCounts(root) → { '<front>/<suite>': { scenarios, stepDefinitions, names } }

const fs = require('fs');
const path = require('path');
const {
  inventory,
  readSuites,
} = require('./e2e-inventory');

function suiteCounts(root) {
  const out = {};
  for (const sc of inventory({ root }).scenarios) {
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
  const counts = suiteCounts(root);
  const out = [];
  for (const s of budgeted) {
    const id = `${s.front}/${s.suite}`;
    const c = counts[id] || { scenarios: 0, stepDefinitions: 0, names: [] };
    const { scenarios, stepDefinitions } = s.budget;
    if (Number.isInteger(scenarios) && c.scenarios > scenarios) {
      const over = c.names.slice(scenarios).join('", "');
      out.push({ suite: id, message: `${id}: ${c.scenarios} scenarios, budget ${scenarios} (over it: "${over}"): extend the scenario that already walks the path (tag it @issue-<n>) instead of adding one; a budget is raised only by an explicit edit of e2e-suites.json` });
    }
    if (Number.isInteger(stepDefinitions) && c.stepDefinitions > stepDefinitions) {
      out.push({ suite: id, message: `${id}: ${c.stepDefinitions} step definitions, budget ${stepDefinitions}: reuse an existing step definition that says the same thing; a budget is raised only by an explicit edit of e2e-suites.json` });
    }
  }
  return out;
}

module.exports = {
  checkE2eBudget,
  suiteCounts,
};
