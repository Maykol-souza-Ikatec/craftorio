// The exploratory E2E suite (#222): the owner's exploratory battery (docs/agents/testing/exploratory.md)
// as @exploratory scenarios in features/exploratory/, run only at release (and at night), never in the
// default lanes of #365 (packages/engine/test/e2e-lanes-365.test.js). Checked here on the files the
// issue names: the Playwright config's projects with and without CRAFTORIO_E2E_EXPLORATORY=1, the
// scenarios' code tags (@C12, @P4…), package.json's script, e2e-suites.json, the release workflow and
// the guide. The scenarios themselves run at release; their time is measured in the PR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, ...rel.split('/')), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, ...rel.split('/')));

// the codes the suite automates (issue #222's table) and the ones that stay manual
const range = (letter, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${letter}${from + i}`);
const AUTOMATED = [...range('C', 1, 3), ...range('C', 5, 20), 'C22', ...range('P', 1, 8), 'F1', 'F2', 'F13', 'F14'];
const MANUAL = ['C4', 'C21', ...range('F', 3, 12), 'F15', 'F16'];
const CODE_TAG = /^@([COPNGLUARF]\d+)$/;

// Feature files under a folder (recursively), as repository paths
function featureFiles(dir) {
  if (!exists(dir)) return [];
  return fs.readdirSync(path.join(ROOT, ...dir.split('/')), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return featureFiles(rel);
    return e.name.endsWith('.feature') ? [rel] : [];
  });
}

// Every scenario of the given feature files with its tags (the feature's and the lines above it), as
// the text Playwright's grep sees: the title path followed by the tags (as e2e-lanes-365.test.js).
function scenariosOf(files) {
  const out = [];
  for (const file of files) {
    let featureTags = [];
    let pending = [];
    let feature = '';
    for (const raw of read(file).split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('@')) { pending.push(...line.split(/\s+/).filter((w) => w.startsWith('@'))); continue; }
      const f = /^Feature:\s*(.+)$/.exec(line);
      if (f) { feature = f[1]; featureTags = pending; pending = []; continue; }
      const s = /^Scenario(?: Outline)?:\s*(.+)$/.exec(line);
      if (s) {
        const tags = [...new Set([...featureTags, ...pending])];
        out.push({ file, name: s[1], tags, text: `${file} ${feature} ${s[1]} ${tags.join(' ')}` });
        pending = [];
        continue;
      }
      if (line && !line.startsWith('#')) pending = [];
    }
  }
  return out;
}

const allFeatureDirs = () => ['features', 'packages/ui-kit/features', ...fs.readdirSync(path.join(ROOT, 'fronts')).map((id) => `fronts/${id}/features`)];
const allScenarios = () => scenariosOf(allFeatureDirs().flatMap(featureFiles));
const exploratoryScenarios = () => allScenarios().filter((s) => s.tags.includes('@exploratory'));
const exploratoryFolderScenarios = () => scenariosOf(featureFiles('features/exploratory'));

const asList = (g) => (g == null ? [] : Array.isArray(g) ? g : [g]);
const hits = (g, text) => asList(g).some((re) => { re.lastIndex = 0; return re.test(text); });
function runs(config, project, text) {
  const grep = project.grep ?? config.grep;
  const grepInvert = project.grepInvert ?? config.grepInvert;
  if (grep != null && !hits(grep, text)) return false;
  return !(grepInvert != null && hits(grepInvert, text));
}
const lanesOf = (config, text) => config.projects.filter((p) => runs(config, p, text)).map((p) => p.name);

// playwright.config.js loaded again with CRAFTORIO_E2E_EXPLORATORY set to value (undefined: unset)
function configWith(value) {
  const file = require.resolve('../../../../playwright.config.js');
  const before = process.env.CRAFTORIO_E2E_EXPLORATORY;
  delete require.cache[file];
  if (value === undefined) delete process.env.CRAFTORIO_E2E_EXPLORATORY;
  else process.env.CRAFTORIO_E2E_EXPLORATORY = value;
  try {
    return require(file);
  } finally {
    delete require.cache[file];
    if (before === undefined) delete process.env.CRAFTORIO_E2E_EXPLORATORY;
    else process.env.CRAFTORIO_E2E_EXPLORATORY = before;
  }
}

const codesOf = (s) => s.tags.map((t) => CODE_TAG.exec(t)?.[1]).filter(Boolean);

// --- the lane -----------------------------------------------------------------------------------

test('features/exploratory/ holds the exploratory scenarios, every one tagged @exploratory (#222)', () => {
  const inFolder = exploratoryFolderScenarios();
  // about 4 Setup + 6 Settings + 8 paths + 3 after the onboarding
  assert.ok(inFolder.length >= 15, `scenarios in features/exploratory/: ${inFolder.length}`);
  assert.deepEqual(inFolder.filter((s) => !s.tags.includes('@exploratory')).map((s) => `${s.file}: ${s.name}`), []);
});

test('an @exploratory scenario runs in no default project (npm run test:e2e, a run\'s E2E step) (#222)', () => {
  const config = configWith(undefined);
  const scenarios = exploratoryScenarios();
  assert.ok(scenarios.length >= 15, `@exploratory scenarios: ${scenarios.length}`);
  const wrong = scenarios.filter((s) => lanesOf(config, s.text).length > 0)
    .map((s) => `${s.file}: ${s.name} (${lanesOf(config, s.text).join(', ')})`);
  assert.deepEqual(wrong.slice(0, 10), []);
});

test('no @exploratory scenario is also a @smoke journey, so --grep @smoke never picks one (#222)', () => {
  const scenarios = exploratoryScenarios();
  assert.ok(scenarios.length > 0, 'there are @exploratory scenarios');
  assert.deepEqual(scenarios.filter((s) => s.tags.includes('@smoke')).map((s) => `${s.file}: ${s.name}`), []);
});

test('with CRAFTORIO_E2E_EXPLORATORY=1 each @exploratory scenario runs in exactly one project, the exploratory one (#222)', () => {
  const config = configWith('1');
  const scenarios = exploratoryScenarios();
  assert.ok(scenarios.length >= 15, `@exploratory scenarios: ${scenarios.length}`);
  const wrong = scenarios.map((s) => ({ s, lanes: lanesOf(config, s.text) }))
    .filter(({ lanes }) => lanes.length !== 1 || lanes[0] !== 'exploratory')
    .map(({ s, lanes }) => `${s.file}: ${s.name} (${lanes.join(', ') || 'no project'})`);
  assert.deepEqual(wrong.slice(0, 10), []);
});

test('the exploratory project runs only @exploratory scenarios (#222)', () => {
  const config = configWith('1');
  const project = config.projects.find((p) => p.name === 'exploratory');
  assert.ok(project, 'with CRAFTORIO_E2E_EXPLORATORY=1 the config has an exploratory project');
  const others = allScenarios().filter((s) => !s.tags.includes('@exploratory'));
  assert.ok(others.length > 100, `other scenarios: ${others.length}`);
  const wrong = others.filter((s) => runs(config, project, s.text)).map((s) => `${s.file}: ${s.name}`);
  assert.deepEqual(wrong.slice(0, 10), []);
});

test('the exploratory project never retries a scenario (#222, #362)', () => {
  const config = configWith('1');
  const project = config.projects.find((p) => p.name === 'exploratory');
  assert.ok(project, 'with CRAFTORIO_E2E_EXPLORATORY=1 the config has an exploratory project');
  assert.equal(project.retries == null || project.retries === 0, true, `retries: ${project.retries}`);
});

test('package.json runs the exploratory suite with npm run test:e2e:exploratory, through scripts/e2e.js (#222)', () => {
  const scripts = JSON.parse(read('package.json')).scripts || {};
  assert.equal(typeof scripts['test:e2e:exploratory'], 'string', 'package.json has a test:e2e:exploratory script');
  assert.match(scripts['test:e2e:exploratory'], /scripts\/e2e\.js/);
});

// --- the scenarios and their codes --------------------------------------------------------------

test('each exploratory scenario names the battery codes it covers as tags (#222)', () => {
  const scenarios = exploratoryScenarios();
  assert.ok(scenarios.length > 0, 'there are @exploratory scenarios');
  assert.deepEqual(scenarios.filter((s) => codesOf(s).length === 0).map((s) => `${s.file}: ${s.name}`), []);
});

test('the exploratory scenarios cover C1 to C3, C5 to C20, C22, P1 to P8, F1, F2, F13 and F14 (#222)', () => {
  const covered = new Set(exploratoryScenarios().flatMap(codesOf));
  assert.deepEqual(AUTOMATED.filter((c) => !covered.has(c)), []);
});

test('each of the eight whole paths P1 to P8 has a scenario of its own (#222)', () => {
  const scenarios = exploratoryScenarios();
  const wrong = range('P', 1, 8).filter((p) => !scenarios.some((s) => codesOf(s).filter((c) => /^P\d$/.test(c)).join() === p));
  assert.deepEqual(wrong, []);
});

test('the variants that stay manual (C4, C21, F3 to F12, F15, F16) are in no scenario (#222)', () => {
  const covered = new Set(exploratoryScenarios().flatMap(codesOf));
  assert.deepEqual(MANUAL.filter((c) => covered.has(c)), []);
});

// --- the inventory, the release, the guide ------------------------------------------------------

test('e2e-suites.json has the exploratory suite with every exploratory feature file and a budget (#222)', () => {
  const suites = JSON.parse(read('e2e-suites.json')).suites || [];
  const suite = suites.find((s) => s.suite === 'exploratory');
  assert.ok(suite, 'a suite named exploratory');
  const files = featureFiles('features/exploratory');
  assert.ok(files.length > 0, 'features/exploratory/ has feature files');
  // since #217 a suite owns the feature files of its folder (scripts/e2e-inventory.js)
  const { inventory } = require('../../../../scripts/e2e-inventory');
  const owner = new Map(inventory({ root: ROOT }).scenarios.map((sc) => [sc.feature, sc.suite]));
  assert.equal(suite.folder, 'features/exploratory');
  assert.deepEqual(files.filter((f) => owner.get(f) !== 'shell/exploratory'), []);
  const budgets = Object.entries(suite).filter(([k, v]) => /budget/i.test(k) && typeof v === 'number' && v > 0);
  assert.ok(budgets.length >= 1, `a positive numeric budget on the suite: ${JSON.stringify(Object.keys(suite))}`);
});

test('the release runs the exploratory suite after the whole E2E suite and blocks on a failure (#222)', () => {
  const wf = yaml.load(read('workflows/release.yaml'));
  const steps = wf.steps || [];
  const step = steps.find((s) => s.type === 'suite' && /test:e2e:exploratory|CRAFTORIO_E2E_EXPLORATORY/.test(String(s.command || '')));
  assert.ok(step, 'release.yaml has a suite step running the exploratory suite');
  const e2e = steps.find((s) => s.id === 'e2e');
  assert.ok(e2e, 'release.yaml keeps its e2e step');
  const onPass = (e2e.transitions || []).filter((t) => /status\s*==\s*'pass'/.test(String(t.when || ''))).map((t) => t.goto);
  assert.ok(onPass.includes(step.id), `the e2e step's pass leads to ${step.id}: ${onPass.join(', ')}`);
  const onFail = (step.transitions || []).filter((t) => /status\s*==\s*'fail'/.test(String(t.when || ''))).map((t) => t.goto);
  assert.ok(onFail.length >= 1, 'the exploratory step has a transition for a failure');
  assert.deepEqual(onFail.filter((g) => g === 'secret_scan' || g === 'ship' || g === 'review'), []);
});

test('the guide marks each code of the battery automated or manual (#222)', () => {
  const doc = read('docs/agents/testing/exploratory.md');
  const rowOf = (code) => doc.split(/\r?\n/).find((l) => new RegExp(`^\\|\\s*${code}\\s*\\|`).test(l));
  const missing = [...AUTOMATED, ...MANUAL].filter((c) => !rowOf(c));
  assert.deepEqual(missing, [], 'every code keeps its table row');
  assert.deepEqual(AUTOMATED.filter((c) => !/automated/i.test(rowOf(c))), []);
  assert.deepEqual(MANUAL.filter((c) => !/manual/i.test(rowOf(c))), []);
});

test('the guide names the command and the helper scripts in scripts/exploratory/ (#222)', () => {
  const doc = read('docs/agents/testing/exploratory.md');
  assert.match(doc, /npm run test:e2e:exploratory/);
  assert.match(doc, /scripts\/exploratory\//);
  assert.doesNotMatch(doc, /still live outside the repository/);
  const helpers = exists('scripts/exploratory') ? fs.readdirSync(path.join(ROOT, 'scripts', 'exploratory')).filter((f) => f.endsWith('.js')) : [];
  assert.ok(helpers.length >= 1, `helper scripts in scripts/exploratory/: ${helpers.join(', ')}`);
});
