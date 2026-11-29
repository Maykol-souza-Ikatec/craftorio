// #170: the Security tab suggests packages of findings by rule (no AI, no Product Owner call): pure grouping of
// packages/engine/domains/security/security-packages.js (NEW). Acceptance tests written before the code: the
// module is required inside each test, so this file loads before it exists.
// Assumed API (kept small):
//   suggestPackages(findings) -> Package[]
//     findings: the view findings of security-findings.js view (id, kind, severity, package, version, ecosystem,
//       ids, fixedIn, major, rule, file, line, tools, state, group, filed). Only open findings (state new/known)
//       are packaged; a dependency with a MAL- id is a malicious package (security-findings.js isMalicious).
//     Package: { id: string (stable for the same findings), kind: 'malicious'|'secret'|'dependencies'|'major'|'code',
//       title: string, findingIds: string[], count: number (= findingIds.length), tools: string[] (every tool
//       that found one of its findings), ecosystem?: string, packages?: string[] (dependency package names) }
//     Rules: every non-major upgrade of one ecosystem in one 'dependencies' package; each major upgrade (per
//     dependency package name) its own 'major' package; code findings of the same rule or the same folder
//     together; one 'secret' package per secret; each malicious package alone, malicious packages first.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/security/security-packages');

let seq = 0;
const nextId = () => (++seq).toString(16).padStart(16, '0');
const base = (extra) => ({
  id: nextId(), severity: 'high', cvss: null, title: '', package: '', version: '', ecosystem: '', ids: [], rule: '', file: '', line: 0,
  commit: '', fixedIn: null, major: null, path: [], urls: [], tools: ['npm-audit'], state: 'new', filed: null, ...extra,
});
const dep = (pkg, version, fixedIn, major, extra = {}) => base({
  kind: 'dependency', package: pkg, version, fixedIn, major, ecosystem: 'npm', ids: [`GHSA-${pkg}-${seq}`], group: `upgrade:${pkg}@${fixedIn}`, ...extra,
});
const code = (rule, file, extra = {}) => base({ kind: 'code', rule, file, line: 10, tools: ['semgrep'], group: `code:${rule}:${file}`, ...extra });
const secret = (rule, file, line, extra = {}) => base({ kind: 'secret', rule, file, line, commit: 'abc123', tools: ['gitleaks'], group: `secret:${file}:${line}`, ...extra });

function mixed() {
  const f = {
    axios: dep('axios', '0.21.1', '0.21.2', false, { tools: ['npm-audit', 'osv-scanner'] }),
    lodash1: dep('lodash', '4.17.20', '4.17.21', false),
    lodash2: dep('lodash', '4.17.20', '4.17.21', false, { tools: ['osv-scanner'] }),
    minimist: dep('minimist', '1.2.5', '1.2.6', false),
    requests: dep('requests', '2.25.0', '2.31.0', false, { ecosystem: 'PyPI', tools: ['osv-scanner'] }),
    flask: dep('flask', '2.0.0', '2.2.5', false, { ecosystem: 'PyPI', tools: ['osv-scanner'] }),
    next1: dep('next', '13.5.0', '15.0.0', true),
    next2: dep('next', '13.5.0', '15.0.0', true, { tools: ['osv-scanner'] }),
    cookie: dep('cookie', '0.4.0', '0.7.0', true, { tools: ['osv-scanner'] }),
    apiA1: code('js/sql-injection', 'src/api/users.js'),
    apiA2: code('js/sql-injection', 'src/api/orders.js'),
    apiB: code('js/xss', 'src/api/auth.js'),
    libC: code('js/weak-crypto', 'lib/util.js'),
    ruleD1: code('js/path-injection', 'a/x.js'),
    ruleD2: code('js/path-injection', 'b/y.js'),
    secretA: secret('stripe-access-token', 'config/a.js', 3),
    secretB: secret('stripe-access-token', 'config/b.js', 4),
    evil: dep('evil-pkg', '1.0.0', null, null, { ids: ['MAL-2024-1234'], tools: ['osv-scanner'] }),
    evil2: dep('flatmap-stream', '0.1.1', null, null, { ids: ['MAL-2018-0001'], tools: ['osv-scanner'] }),
    fixed: dep('semver', '5.0.0', '5.7.2', false, { state: 'fixed' }),
    accepted: dep('qs', '6.0.0', '6.0.4', false, { state: 'accepted' }),
  };
  return { f, list: Object.values(f) };
}

const ids = (...fs) => fs.map((x) => x.id).sort();
const packageWith = (packages, finding) => packages.filter((p) => p.findingIds.includes(finding.id));
const onlyPackageOf = (packages, finding) => {
  const found = packageWith(packages, finding);
  assert.equal(found.length, 1, `exactly one package holds ${finding.package || finding.file}`);
  return found[0];
};

test('#170 suggestPackages: every non-major upgrade of npm in ONE package, another ecosystem apart', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const npm = onlyPackageOf(packages, f.axios);
  assert.equal(npm.kind, 'dependencies');
  assert.deepEqual([...npm.findingIds].sort(), ids(f.axios, f.lodash1, f.lodash2, f.minimist));
  assert.equal(npm.count, 4);
  const pypi = onlyPackageOf(packages, f.requests);
  assert.equal(pypi.kind, 'dependencies');
  assert.notEqual(pypi.id, npm.id, 'PyPI is not npm\'s package');
  assert.deepEqual([...pypi.findingIds].sort(), ids(f.requests, f.flask));
});

test('#170 suggestPackages: the dependencies package names its ecosystem and its packages ("3 npm packages · 4 findings")', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const npm = onlyPackageOf(suggestPackages(list), f.axios);
  assert.equal(npm.ecosystem, 'npm');
  assert.deepEqual([...(npm.packages || [])].sort(), ['axios', 'lodash', 'minimist']);
  assert.match(npm.title, /3 npm packages/);
  assert.match(npm.title, /4 findings/);
});

test('#170 suggestPackages: each major upgrade on its own package, its findings together ("next 13 → 15 · 2 findings")', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const next = onlyPackageOf(packages, f.next1);
  assert.equal(next.kind, 'major');
  assert.deepEqual([...next.findingIds].sort(), ids(f.next1, f.next2));
  assert.match(next.title, /next/);
  assert.match(next.title, /13/);
  assert.match(next.title, /15/);
  const cookie = onlyPackageOf(packages, f.cookie);
  assert.equal(cookie.kind, 'major');
  assert.deepEqual(cookie.findingIds, [f.cookie.id]);
  assert.notEqual(cookie.id, next.id);
  for (const p of packages.filter((x) => x.kind === 'dependencies')) {
    assert.equal(p.findingIds.includes(f.next1.id) || p.findingIds.includes(f.cookie.id), false, 'a major upgrade never joins the non-major package');
  }
});

test('#170 suggestPackages: code findings of the same folder together, another folder apart', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const api = onlyPackageOf(packages, f.apiA1);
  assert.equal(api.kind, 'code');
  assert.deepEqual([...api.findingIds].sort(), ids(f.apiA1, f.apiA2, f.apiB));
  assert.match(api.title, /src\/api\//);
  const lib = onlyPackageOf(packages, f.libC);
  assert.equal(lib.kind, 'code');
  assert.deepEqual(lib.findingIds, [f.libC.id]);
});

test('#170 suggestPackages: code findings of the same rule in two folders are one package', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const d = onlyPackageOf(suggestPackages(list), f.ruleD1);
  assert.equal(d.kind, 'code');
  assert.deepEqual([...d.findingIds].sort(), ids(f.ruleD1, f.ruleD2));
});

test('#170 suggestPackages: one package per secret, even two of one rule in one folder', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const a = onlyPackageOf(packages, f.secretA);
  const b = onlyPackageOf(packages, f.secretB);
  assert.equal(a.kind, 'secret');
  assert.equal(b.kind, 'secret');
  assert.deepEqual(a.findingIds, [f.secretA.id]);
  assert.deepEqual(b.findingIds, [f.secretB.id]);
  assert.notEqual(a.id, b.id);
});

test('#170 suggestPackages: each malicious package alone, and the malicious packages come first', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const evil = onlyPackageOf(packages, f.evil);
  const evil2 = onlyPackageOf(packages, f.evil2);
  assert.equal(evil.kind, 'malicious');
  assert.equal(evil2.kind, 'malicious');
  assert.deepEqual(evil.findingIds, [f.evil.id]);
  assert.deepEqual(evil2.findingIds, [f.evil2.id]);
  assert.deepEqual(packages.slice(0, 2).map((p) => p.kind), ['malicious', 'malicious']);
  assert.equal(packages.slice(2).some((p) => p.kind === 'malicious'), false);
});

test('#170 suggestPackages: every open finding is in exactly one package; fixed and accepted ones in none', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  const all = packages.flatMap((p) => p.findingIds);
  assert.equal(new Set(all).size, all.length, 'no finding in two packages');
  const open = list.filter((x) => x.state === 'new' || x.state === 'known').map((x) => x.id).sort();
  assert.deepEqual([...all].sort(), open);
  assert.equal(all.includes(f.fixed.id), false);
  assert.equal(all.includes(f.accepted.id), false);
});

test('#170 suggestPackages: each package has its findings count and the tools that found them', () => {
  const { suggestPackages } = load();
  const { f, list } = mixed();
  const packages = suggestPackages(list);
  for (const p of packages) assert.equal(p.count, p.findingIds.length, `${p.kind} count`);
  const npm = onlyPackageOf(packages, f.axios);
  assert.deepEqual([...npm.tools].sort(), ['npm-audit', 'osv-scanner']);
  const api = onlyPackageOf(packages, f.apiA1);
  assert.deepEqual([...api.tools], ['semgrep']);
  const secretA = onlyPackageOf(packages, f.secretA);
  assert.deepEqual([...secretA.tools], ['gitleaks']);
});

test('#170 suggestPackages: the same findings give the same package ids (a package can be named again later)', () => {
  const { suggestPackages } = load();
  const { list } = mixed();
  const first = suggestPackages(list).map((p) => p.id);
  const again = suggestPackages([...list].reverse()).map((p) => p.id);
  assert.deepEqual([...again].sort(), [...first].sort());
  assert.equal(new Set(first).size, first.length, 'ids are unique');
  for (const id of first) assert.equal(typeof id, 'string');
});

test('#170 suggestPackages: no open finding, no package', () => {
  const { suggestPackages } = load();
  assert.deepEqual(suggestPackages([]), []);
  assert.deepEqual(suggestPackages([dep('semver', '5.0.0', '5.7.2', false, { state: 'fixed' })]), []);
});
