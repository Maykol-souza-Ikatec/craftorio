// @ts-check
// Recorded outputs of the Security tab's tools (#154), each in its tool's own format: what a simulation
// (CRAFTORIO_SIMULATION_ONLY, the screenshots, the E2E scenarios) reads instead of starting npm, OSV-Scanner,
// gitleaks or gh. The same parsers read them (security-parsers.js), so the demo project shows a finding of each
// severity, the same vulnerability named by three tools, two findings one upgrade fixes, a secret (its place,
// never a value) and a code scanning alert. #155 (phase 2): Semgrep (src/billing.js:12), Trivy (minimist 1.2.5,
// merged with npm audit's and OSV-Scanner's, and the Dockerfile's root user), zizmor, actionlint and
// Electronegativity (one finding each). The advisories are real ones; the project is made up.

'use strict';

const adv = (ghsa) => `https://github.com/advisories/${ghsa}`;

const NPM_LOCK = {
  lockfileVersion: 3,
  packages: {
    'node_modules/axios': { version: '0.21.1' },
    'node_modules/lodash': { version: '4.17.20' },
    'node_modules/minimist': { version: '1.2.5' },
    'node_modules/mkdirp': { version: '0.5.5' },
  },
};

const NPM_AUDIT = {
  auditReportVersion: 2,
  vulnerabilities: {
    axios: {
      name: 'axios', severity: 'high', isDirect: true, effects: [], range: '<0.21.2', nodes: ['node_modules/axios'], fixAvailable: true,
      via: [{ source: 1097679, name: 'axios', dependency: 'axios', title: 'axios Inefficient Regular Expression Complexity vulnerability', url: adv('GHSA-cph5-m8f7-6c5x'), severity: 'high', cvss: { score: 7.5 }, range: '<0.21.2' }],
    },
    lodash: {
      name: 'lodash', severity: 'high', isDirect: true, effects: [], range: '<=4.17.20', nodes: ['node_modules/lodash'], fixAvailable: true,
      via: [
        { source: 1106913, name: 'lodash', dependency: 'lodash', title: 'Command Injection in lodash', url: adv('GHSA-35jh-r3h4-6jhm'), severity: 'high', cvss: { score: 7.2 }, range: '<4.17.21' },
        { source: 1106914, name: 'lodash', dependency: 'lodash', title: 'Regular Expression Denial of Service (ReDoS) in lodash', url: adv('GHSA-29mw-wpgm-hmr9'), severity: 'moderate', cvss: { score: 5.3 }, range: '<4.17.21' },
      ],
    },
    minimist: {
      name: 'minimist', severity: 'critical', isDirect: false, effects: ['mkdirp'], range: '1.0.0 - 1.2.5', nodes: ['node_modules/minimist'], fixAvailable: true,
      via: [{ source: 1097678, name: 'minimist', dependency: 'minimist', title: 'Prototype Pollution in minimist', url: adv('GHSA-xvch-5gv4-984h'), severity: 'critical', cvss: { score: 9.8 }, range: '>=1.0.0 <1.2.6' }],
    },
    mkdirp: { name: 'mkdirp', severity: 'critical', isDirect: true, via: ['minimist'], effects: [], range: '0.4.1 - 0.5.5', nodes: ['node_modules/mkdirp'], fixAvailable: true },
  },
};

const osvVuln = (id, cve, summary, severity, fixed) => ({
  id, aliases: [cve], summary, database_specific: { severity },
  affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed }] }] }],
  references: [{ type: 'ADVISORY', url: `https://nvd.nist.gov/vuln/detail/${cve}` }],
});
const osvPackage = (name, version, vulns, score) => ({
  package: { name, version, ecosystem: 'npm' },
  vulnerabilities: vulns,
  groups: vulns.map((v, i) => ({ ids: [v.id], aliases: [v.id, ...v.aliases], max_severity: String(Array.isArray(score) ? score[i] : score) })),
});
const OSV = {
  results: [{
    source: { path: 'package-lock.json', type: 'lockfile' },
    packages: [
      osvPackage('axios', '0.21.1', [osvVuln('GHSA-cph5-m8f7-6c5x', 'CVE-2021-3749', 'axios Inefficient Regular Expression Complexity vulnerability', 'HIGH', '0.21.2')], 7.5),
      osvPackage('cookie', '0.4.0', [osvVuln('GHSA-pxg6-pf52-xh8x', 'CVE-2024-47764', 'cookie accepts cookie name, path, and domain with out of bounds characters', 'LOW', '0.7.0')], 0),
      osvPackage('lodash', '4.17.20', [
        osvVuln('GHSA-35jh-r3h4-6jhm', 'CVE-2021-23337', 'Command Injection in lodash', 'HIGH', '4.17.21'),
        osvVuln('GHSA-29mw-wpgm-hmr9', 'CVE-2020-28500', 'Regular Expression Denial of Service (ReDoS) in lodash', 'MODERATE', '4.17.21'),
      ], [7.2, 5.3]),
      osvPackage('minimist', '1.2.5', [osvVuln('GHSA-xvch-5gv4-984h', 'CVE-2021-44906', 'Prototype Pollution in minimist', 'CRITICAL', '1.2.6')], 9.8),
    ],
  }],
};

const SECRET_PLACE = { path: 'config/payments.js', start_line: 14, commit_sha: '3f9c2ab41d07c5e8a9b6f2d310c4e7a85b9d6c21' };
const GITLEAKS = [{ rule: 'stripe-access-token', file: SECRET_PLACE.path, line: SECRET_PLACE.start_line, commit: SECRET_PLACE.commit_sha }];

const alertUrl = (kind, n) => `https://github.com/acme/demo-app/security/${kind}/${n}`;
const dependabot = (n, name, ghsa, cve, summary, severity, score, patched) => ({
  number: n, state: 'open', html_url: alertUrl('dependabot', n),
  dependency: { package: { ecosystem: 'npm', name }, manifest_path: 'package-lock.json' },
  security_advisory: { ghsa_id: ghsa, cve_id: cve, summary, severity, cvss: { score } },
  security_vulnerability: { first_patched_version: { identifier: patched } },
});
const ALERTS = {
  dependabot: [
    dependabot(7, 'minimist', 'GHSA-xvch-5gv4-984h', 'CVE-2021-44906', 'Prototype Pollution in minimist', 'critical', 9.8, '1.2.6'),
    dependabot(8, 'lodash', 'GHSA-35jh-r3h4-6jhm', 'CVE-2021-23337', 'Command Injection in lodash', 'high', 7.2, '4.17.21'),
  ],
  codeScanning: [{
    number: 3, state: 'open', html_url: alertUrl('code-scanning', 3),
    rule: { id: 'js/path-injection', severity: 'error', security_severity_level: 'medium', description: 'Uncontrolled data used in path expression' },
    most_recent_instance: { location: { path: 'src/files.js', start_line: 42 } },
  }],
  secretScanning: [{ number: 2, state: 'open', html_url: alertUrl('secret-scanning', 2), secret_type: 'stripe_api_key', secret_type_display_name: 'Stripe API Key', location: SECRET_PLACE }],
};

// ---- phase 2 (#155) ---------------------------------------------------------------------------

// semgrep --json: one code finding on src/billing.js, line 12
const SEMGREP = {
  results: [{
    check_id: 'javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp',
    path: 'src/billing.js',
    start: { line: 12, col: 17 },
    end: { line: 12, col: 44 },
    extra: { message: 'RegExp() called with a function argument: a user-controlled pattern may cause a ReDoS.', severity: 'WARNING', metadata: { references: ['https://owasp.org/www-community/attacks/Regular_expression_Denial_of_Service_-_ReDoS'] } },
  }],
  errors: [],
};

// trivy fs --format json: minimist 1.2.5 (the vulnerability npm audit and OSV-Scanner report too) and the Dockerfile's root user
const TRIVY = {
  SchemaVersion: 2,
  ArtifactName: '.',
  ArtifactType: 'filesystem',
  Results: [
    {
      Target: 'package-lock.json', Class: 'lang-pkgs', Type: 'npm',
      Vulnerabilities: [{
        VulnerabilityID: 'CVE-2021-44906', PkgName: 'minimist', InstalledVersion: '1.2.5', FixedVersion: '1.2.6', Severity: 'CRITICAL',
        Title: 'minimist: prototype pollution', PrimaryURL: 'https://avd.aquasec.com/nvd/cve-2021-44906',
        References: [adv('GHSA-xvch-5gv4-984h')], CVSS: { nvd: { V3Score: 9.8 } },
      }],
    },
    {
      Target: 'Dockerfile', Class: 'config', Type: 'dockerfile',
      Misconfigurations: [{ ID: 'DS002', Title: 'Image user should not be \'root\'', Severity: 'HIGH', Status: 'FAIL', PrimaryURL: 'https://avd.aquasec.com/misconfig/ds002', CauseMetadata: { StartLine: 1, EndLine: 1 } }],
    },
  ],
};

// zizmor --format json: the checkout of ci.yml keeps its credentials (rows are 0-based)
const ZIZMOR = [{
  ident: 'artipacked',
  desc: 'credential persistence through GitHub Actions artifacts',
  url: 'https://docs.zizmor.sh/audits/#artipacked',
  determinations: { confidence: 'Low', severity: 'Medium', persona: 'Regular' },
  locations: [{
    symbolic: { key: { Local: { prefix: '.', given_path: '.github/workflows/ci.yml' } }, annotation: 'does not set persist-credentials: false', kind: 'Primary' },
    concrete: { location: { start_point: { row: 6, column: 8 }, end_point: { row: 6, column: 34 } } },
  }],
  ignored: false,
}];

// actionlint -format '{{json .}}'
const ACTIONLINT = [{
  message: 'the runner of "actions/checkout@v2" action is too old to run on GitHub Actions. update the action\'s version to fix this issue',
  filepath: '.github/workflows/ci.yml', line: 7, column: 15, kind: 'action',
}];

// Electronegativity's issues
const ELECTRONEGATIVITY = [{
  file: 'src/main.js', location: { line: 8, column: 4 }, id: 'CONTEXT_ISOLATION_JS_CHECK',
  description: 'Review the use of the contextIsolation option', shortenedURL: 'https://github.com/doyensec/electronegativity/wiki/CONTEXT_ISOLATION_JS_CHECK',
  severity: { value: 2, name: 'HIGH' }, confidence: { value: 2, name: 'FIRM' },
}];

/** What each tool answers in a simulation. */
const demoOutputs = () => ({
  actionlint: ACTIONLINT,
  alerts: ALERTS,
  electronegativity: ELECTRONEGATIVITY,
  gitleaks: GITLEAKS,
  npmAudit: NPM_AUDIT,
  npmLock: NPM_LOCK,
  osv: OSV,
  semgrep: SEMGREP,
  trivy: TRIVY,
  zizmor: ZIZMOR,
});

module.exports = {
  demoOutputs,
};
