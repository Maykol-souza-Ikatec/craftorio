// Characterization of the security module before its typed entry (#176): the exports the engine
// (templates, gates, machine actions, dependency and rerun steps), the analyser front and the po,
// refactor, backlog and workspace modules use today, and what the pure ones return. Pins what the
// code does now.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = (file) => require(`../../domains/security/${file}`);
const typeOf = (v) => (Array.isArray(v) ? 'array' : typeof v);
const fns = (names) => Object.fromEntries(names.map((n) => [n, 'function']));

test('#176 pin: the security exports used outside the module', () => {
  const surface = {
    'allow-scripts': fns(['approvedScriptSpecs']),
    'dependency-guard': fns([
      'allowInstallScript', 'checkDependencies', 'diffDependencies', 'findingsPrompt', 'gateAdvice', 'gateLines',
      'installScriptAllowed', 'lockEntries', 'oneLine', 'packageLine', 'projectApprovedScripts', 'reviewPrompt',
      'simulatedInputs',
    ]),
    'review-gate': fns(['blockers', 'notes', 'prBody', 'reviewFindings', 'reviewNotes', 'reviewPrompt', 'summary']),
    'security-demo': fns(['demoOutputs']),
    'security-findings': fns(['acceptRisk', 'applyFailure', 'applyReview', 'applyRun', 'emptyState', 'keptLocal', 'noteDone', 'readState', 'reopen', 'setFiled', 'view', 'writeState']),
    'security-issue': { LABEL: 'string', ...fns(['advisoryOf', 'findingLabel', 'issueOf', 'issueTitle']) },
    'security-packages': { KIND_ORDER: 'array', suggestPackages: 'function' },
    'security-parsers': fns([
      'isMajorUpgrade', 'majorOf', 'parseActionlint', 'parseCodeScanning', 'parseDependabot', 'parseElectronegativity',
      'parseGitleaks', 'parseNpmAudit', 'parseOsv', 'parseSecretScanning', 'parseSemgrep', 'parseTrivy', 'parseZizmor',
    ]),
    'security-run': fns(['cliOf', 'findCli', 'npmAuditSignatures', 'npmRegistryFacts', 'recordedRun', 'runTool']),
    'security-tools': { NPM_LOCKS: 'array', OSV_LOCKS: 'array', TOOLS: 'array', ...fns(['detect', 'isPaused', 'rowOf', 'runnableIds', 'toolOf', 'toolsFor']) },
    'security-workflow': {
      SECURITY_WORKFLOW: 'string',
      ...fns(['acceptedRiskOf', 'advisoryIdsOf', 'alreadyFixedOf', 'kindOf', 'listOf', 'newOf', 'packageProblem', 'proofToolOf', 'runInputsOf', 'seenOf', 'stillReported']),
    },
  };
  for (const [file, names] of Object.entries(surface)) {
    const mod = load(file);
    for (const [name, type] of Object.entries(names)) assert.equal(typeOf(mod[name]), type, `${file}.${name}`);
  }
});

test('#176 pin: the security constants other modules read', () => {
  assert.equal(load('security-issue').LABEL, 'security');
  assert.equal(load('security-workflow').SECURITY_WORKFLOW, 'security.yaml');
  assert.deepEqual(load('security-packages').KIND_ORDER, ['malicious', 'dependencies', 'major', 'unfixed', 'code', 'secret']);
  const tools = load('security-tools');
  assert.deepEqual(tools.TOOLS.map((t) => t.id), [
    'npm-audit', 'osv-scanner', 'gitleaks', 'platform-alerts', 'semgrep', 'electronegativity', 'trivy', 'zizmor',
    'actionlint', 'scorecard', 'licenses', 'zap-baseline',
  ]);
  assert.deepEqual(tools.NPM_LOCKS, [['package-lock.json', 'npm'], ['npm-shrinkwrap.json', 'npm'], ['pnpm-lock.yaml', 'pnpm']]);
  assert.deepEqual(tools.OSV_LOCKS, [
    'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'requirements.txt', 'poetry.lock', 'Pipfile.lock', 'uv.lock',
    'pdm.lock', 'Cargo.lock', 'go.mod', 'pom.xml', 'gradle.lockfile', 'buildscript-gradle.lockfile', 'composer.lock',
    'Gemfile.lock', 'packages.lock.json', 'pubspec.lock', 'mix.lock',
  ]);
});

test('#176 pin: majorOf and isMajorUpgrade', () => {
  const { majorOf, isMajorUpgrade } = load('security-parsers');
  assert.equal(majorOf('5.0.2'), '5');
  assert.equal(majorOf('v0.7.0'), '0.7');
  assert.equal(majorOf('^1.2'), '1');
  for (const v of ['', 'latest', 'from 5.0.2 to 6.0.0', undefined]) assert.equal(majorOf(v), '', String(v));
  assert.equal(isMajorUpgrade('1.0.0', '2.0.0'), true);
  assert.equal(isMajorUpgrade('1.0.0', '1.5.0'), false);
  assert.equal(isMajorUpgrade('0.1.0', '0.2.0'), true);
  assert.equal(isMajorUpgrade('0.1.0', '0.1.5'), false);
  assert.equal(isMajorUpgrade('', '1.0.0'), null);
});

test('#176 pin: oneLine flattens a registry text into one short line', () => {
  const { oneLine } = load('dependency-guard');
  assert.equal(oneLine('node `x`\n  rm -rf  /'), "node 'x' rm -rf /");
  assert.equal(oneLine('a'.repeat(250)).length, 200);
  assert.equal(oneLine(''), '');
});

test('#176 pin: listOf reads an array, JSON or a spaced list, without repeats', () => {
  const { listOf } = load('security-workflow');
  assert.deepEqual(listOf(['a', 'b', 'a']), ['a', 'b']);
  assert.deepEqual(listOf('["x","y"]'), ['x', 'y']);
  assert.deepEqual(listOf('a, b c,a'), ['a', 'b', 'c']);
  assert.deepEqual(listOf(''), []);
  assert.deepEqual(listOf(undefined), []);
});

test('#176 pin: issueTitle names the package or the first file', () => {
  const { issueTitle } = load('security-issue');
  assert.equal(issueTitle([{ kind: 'dependency', package: 'lodash', severity: 'high', title: 'Prototype pollution', tool: 'npm-audit' }]), 'Security: lodash has no fixed version');
  assert.equal(issueTitle([
    { kind: 'secret', title: 'AWS key', file: 'a.js', tool: 'gitleaks' },
    { kind: 'secret', title: 'AWS key', file: 'b.js', tool: 'gitleaks' },
  ]), 'Security: AWS key in a.js');
});
