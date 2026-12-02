// @ts-check
// A test helper (not a test) of the #155 tests: recorded outputs of the phase-2 tools, small but in each tool's own
// JSON format, and of OSV-Scanner for the same vulnerability as Trivy's:
// - SEMGREP: `semgrep --json` (an ERROR, a WARNING with an absolute Windows path under C:\work\demo, an INFO);
// - TRIVY: `trivy fs --format json` (qs 6.5.2 CVE-2022-24999 in package-lock.json, the DS002 misconfiguration of the
//   Dockerfile, a target without vulnerabilities);
// - TRIVY_OTHER: Trivy's report of another CVE of qs 6.5.2 (CVE-2025-15284);
// - OSV: `osv-scanner --format json` for qs 6.5.2 (GHSA-hrpp-h998-j3pp, alias CVE-2022-24999);
// - ZIZMOR: `zizmor --format json`; ACTIONLINT: `actionlint -format '{{json .}}'`; ELECTRONEGATIVITY: its JSON issues.
// Exports data only (never registers a test).

const SEMGREP = {
  version: '1.95.0',
  results: [
    {
      check_id: 'python.lang.security.audit.formatted-sql-query.formatted-sql-query',
      path: 'src/db.py',
      start: { line: 42, col: 5, offset: 1180 },
      end: { line: 42, col: 61, offset: 1236 },
      extra: {
        message: 'Detected possible formatted SQL query. Use parameterized queries instead.',
        severity: 'ERROR',
        metadata: { cwe: ['CWE-89: Improper Neutralization of Special Elements used in an SQL Command (\'SQL Injection\')'], references: ['https://owasp.org/Top10/A03_2021-Injection'], category: 'security' },
        lines: '    cursor.execute("SELECT * FROM users WHERE id = %s" % user_id)',
      },
    },
    {
      check_id: 'javascript.lang.security.audit.unsafe-formatstring.unsafe-formatstring',
      path: 'C:\\work\\demo\\web\\log.js',
      start: { line: 7, col: 3, offset: 120 },
      end: { line: 7, col: 40, offset: 157 },
      extra: { message: 'Detected string concatenation with a non-literal variable in a util.format / console.log function.', severity: 'WARNING', metadata: { cwe: ['CWE-134: Use of Externally-Controlled Format String'], references: [] } },
    },
    {
      check_id: 'generic.secrets.gitleaks.generic-api-key.generic-api-key',
      path: 'scripts/setup.sh',
      start: { line: 3, col: 1, offset: 20 },
      end: { line: 3, col: 30, offset: 49 },
      extra: { message: 'A generic API key was detected.', severity: 'INFO', metadata: {} },
    },
  ],
  errors: [],
  paths: { scanned: ['src/db.py', 'web/log.js', 'scripts/setup.sh'] },
};

const trivyVuln = (id, fixed, title, score) => ({
  VulnerabilityID: id,
  PkgID: 'qs@6.5.2',
  PkgName: 'qs',
  InstalledVersion: '6.5.2',
  FixedVersion: fixed,
  Status: 'fixed',
  Severity: 'HIGH',
  Title: title,
  Description: 'qs allows attackers to cause a Node process hang.',
  PrimaryURL: `https://avd.aquasec.com/nvd/${id.toLowerCase()}`,
  References: ['https://github.com/ljharb/qs/pull/428'],
  CVSS: { nvd: { V3Vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H', V3Score: score } },
});

const TRIVY = {
  SchemaVersion: 2,
  ArtifactName: '.',
  ArtifactType: 'filesystem',
  Results: [
    {
      Target: 'package-lock.json',
      Class: 'lang-pkgs',
      Type: 'npm',
      Vulnerabilities: [trivyVuln('CVE-2022-24999', '6.5.3', 'express: "qs" prototype poisoning causes the hang of the node process', 7.5)],
    },
    {
      Target: 'Dockerfile',
      Class: 'config',
      Type: 'dockerfile',
      MisconfSummary: { Successes: 20, Failures: 1 },
      Misconfigurations: [
        {
          Type: 'Dockerfile Security Check',
          ID: 'DS002',
          AVDID: 'AVD-DS-0002',
          Title: 'Image user should not be \'root\'',
          Description: 'Running containers with \'root\' user can lead to a container escape situation.',
          Message: 'Specify at least 1 USER command in Dockerfile with non-root user as argument',
          Resolution: 'Add \'USER <non root user name>\' line to the Dockerfile',
          Severity: 'HIGH',
          PrimaryURL: 'https://avd.aquasec.com/misconfig/ds002',
          Status: 'FAIL',
          CauseMetadata: { Provider: 'Dockerfile', Service: 'general', StartLine: 1, EndLine: 1 },
        },
      ],
    },
    { Target: 'yarn.lock', Class: 'lang-pkgs', Type: 'yarn', Vulnerabilities: null },
  ],
};

const TRIVY_OTHER = {
  SchemaVersion: 2,
  ArtifactName: '.',
  ArtifactType: 'filesystem',
  Results: [{ Target: 'package-lock.json', Class: 'lang-pkgs', Type: 'npm', Vulnerabilities: [trivyVuln('CVE-2025-15284', '6.14.1', 'qs: arrayLimit bypass in bracket notation allows DoS', 7.5)] }],
};

const OSV = {
  results: [
    {
      source: { path: '/work/demo/package-lock.json', type: 'lockfile' },
      packages: [
        {
          package: { name: 'qs', version: '6.5.2', ecosystem: 'npm' },
          vulnerabilities: [
            {
              id: 'GHSA-hrpp-h998-j3pp',
              aliases: ['CVE-2022-24999'],
              summary: 'qs vulnerable to Prototype Pollution',
              affected: [{ package: { name: 'qs', ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '6.5.0' }, { fixed: '6.5.3' }] }] }],
              database_specific: { severity: 'HIGH' },
              references: [{ type: 'ADVISORY', url: 'https://nvd.nist.gov/vuln/detail/CVE-2022-24999' }],
            },
          ],
          groups: [{ ids: ['GHSA-hrpp-h998-j3pp'], aliases: ['CVE-2022-24999', 'GHSA-hrpp-h998-j3pp'], max_severity: '7.5' }],
        },
      ],
    },
  ],
};

// zizmor --format json: a list of findings, each with its locations (the primary one on the workflow file; rows are 0-based)
const ZIZMOR = [
  {
    ident: 'template-injection',
    desc: 'code injection via template expansion',
    url: 'https://docs.zizmor.sh/audits/#template-injection',
    determinations: { confidence: 'High', severity: 'High', persona: 'Regular' },
    locations: [
      {
        symbolic: {
          key: { Local: { prefix: '.', given_path: '.github/workflows/ci.yml' } },
          annotation: 'github.event.issue.title may expand into attacker-controllable code',
          route: { components: [{ Key: 'jobs' }, { Key: 'triage' }, { Key: 'steps' }, { Index: 1 }, { Key: 'run' }] },
          feature_kind: 'Normal',
          kind: 'Primary',
        },
        concrete: { location: { start_point: { row: 19, column: 14 }, end_point: { row: 19, column: 60 }, offset_span: { start: 512, end: 558 } }, feature: 'echo "${{ github.event.issue.title }}"', comments: [] },
      },
    ],
    ignored: false,
  },
  {
    ident: 'artipacked',
    desc: 'credential persistence through GitHub Actions artifacts',
    url: 'https://docs.zizmor.sh/audits/#artipacked',
    determinations: { confidence: 'Low', severity: 'Medium', persona: 'Regular' },
    locations: [
      {
        symbolic: { key: { Local: { prefix: '.', given_path: '.github/workflows/release.yml' } }, annotation: 'does not set persist-credentials: false', route: { components: [] }, feature_kind: 'Normal', kind: 'Primary' },
        concrete: { location: { start_point: { row: 9, column: 8 }, end_point: { row: 9, column: 34 }, offset_span: { start: 200, end: 226 } }, feature: 'uses: actions/checkout@v4', comments: [] },
      },
    ],
    ignored: false,
  },
];

// actionlint -format '{{json .}}'
const ACTIONLINT = [
  {
    message: '"github.event.pull_request.title" is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable',
    filepath: '.github/workflows/ci.yml',
    line: 24,
    column: 21,
    kind: 'expression',
    snippet: '        run: echo "${{ github.event.pull_request.title }}"',
    end_column: 60,
  },
  {
    message: 'shellcheck reported issue in this script: SC2086:info:1:6: Double quote to prevent globbing and word splitting',
    filepath: '.github/workflows/ci.yml',
    line: 30,
    column: 9,
    kind: 'shellcheck',
    snippet: '        run: echo $FOO',
    end_column: 12,
  },
];

// Electronegativity's JSON: a list of issues
const ELECTRONEGATIVITY = [
  {
    file: 'src/main.js',
    location: { line: 12, column: 4 },
    id: 'NODE_INTEGRATION_JS_CHECK',
    description: 'Disable nodeIntegration for untrusted origins',
    shortenedURL: 'https://github.com/doyensec/electronegativity/wiki/NODE_INTEGRATION_JS_CHECK',
    severity: { value: 2, name: 'HIGH' },
    confidence: { value: 2, name: 'FIRM' },
    manualReview: false,
    sample: 'nodeIntegration: true',
  },
  {
    file: 'src/preload.js',
    location: { line: 3, column: 0 },
    id: 'CONTEXT_ISOLATION_JS_CHECK',
    description: 'Review the use of the contextIsolation option',
    shortenedURL: 'https://github.com/doyensec/electronegativity/wiki/CONTEXT_ISOLATION_JS_CHECK',
    severity: { value: 1, name: 'MEDIUM' },
    confidence: { value: 1, name: 'TENTATIVE' },
    manualReview: true,
  },
];

module.exports = { ACTIONLINT, ELECTRONEGATIVITY, OSV, SEMGREP, TRIVY, TRIVY_OTHER, ZIZMOR };
