// Every E2E feature file sits in its screen suite's folder and every scenario says its suite (#217):
// a feature file (features/, fronts/<id>/features/, the folders of source-tree.featureDirs) that is in
// no `folder` of e2e-suites.json, or in two, is a finding of `npm run check`, and so is a scenario
// whose @screen- tags (a Feature-level tag counts) are not exactly one, the tag of its folder's suite.
// So `npm run test:e2e -- --grep "@screen-<suite>(?![-a-z])"` runs one suite, and a new scenario lands
// in its suite (docs/agents/testing/running-and-placement.md). A repository without e2e-suites.json
// has nothing to check. A feature file that does not parse is a finding, not an error.
// → [{ file, message }]

const fs = require('fs');
const path = require('path');
const {
  featureFiles,
  parseFeature,
  readSuites,
  suitesOfFile,
} = require('./e2e-inventory');

function checkE2eSuites(root) {
  if (!fs.existsSync(path.join(root, 'e2e-suites.json'))) return [];
  const suites = readSuites(root);
  const out = [];
  for (const file of featureFiles(root)) {
    const own = suitesOfFile(suites, file);
    if (own.length !== 1) {
      out.push({ file, message: `${file}: ${own.length ? `is in ${own.length} suite folders` : 'is in no suite folder'}: move it into its suite's folder, per e2e-suites.json` });
      continue;
    }
    const want = `@screen-${own[0].suite}`;
    let scenarios;
    try {
      scenarios = parseFeature(fs.readFileSync(path.join(root, file), 'utf8'));
    } catch (e) {
      out.push({ file, message: `${file}: does not parse: ${String(e.message).split('\n')[0]}` });
      continue;
    }
    for (const sc of scenarios) {
      const tags = sc.tags.filter((t) => t.startsWith('@screen-'));
      if (tags.length === 1 && tags[0] === want) continue;
      const found = tags.length ? `has ${tags.join(' ')}` : 'has no @screen- tag';
      out.push({ file, message: `${file}: ${sc.name}: ${found}: tag it ${want} (one per scenario, the suite of its folder)` });
    }
  }
  return out;
}

module.exports = {
  checkE2eSuites,
};
