// @ts-check
// Recorded outputs of the Security tab's tools (#154), each in its tool's own format: what a simulation
// (CRAFTORIO_SIMULATION_ONLY, the screenshots, the E2E scenarios) reads instead of starting npm, OSV-Scanner,
// gitleaks or gh. The same parsers read them (security-parsers.js), so the demo project shows a finding of each
// severity, the same vulnerability named by three tools, two findings one upgrade fixes, a secret (its place,
// never a value) and a code scanning alert. The advisories are real ones; the project is made up.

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

/** What each tool answers in a simulation. */
const demoOutputs = () => ({ npmAudit: NPM_AUDIT, npmLock: NPM_LOCK, osv: OSV, gitleaks: GITLEAKS, alerts: ALERTS });

module.exports = {
  demoOutputs,
};
