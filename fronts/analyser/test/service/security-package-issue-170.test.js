// #170: a package of Security findings becomes ONE issue and ONE roadmap item on the Security workflow, through
// makeService (simulation only: security:run reads the recorded outputs of security-demo.js; the project is a scratch
// git repository with a package-lock.json on https://github.com/acme/demo-app with a synced backlog). The demo's open
// findings: axios 0.21.1, lodash 4.17.20 (two advisories), minimist 1.2.5 (non-major npm upgrades), cookie 0.4.0
// (major upgrade to 0.7.0), a secret in config/payments.js and a code scanning alert in src/files.js.
// Acceptance tests written before the code.
// Assumed contract (packages/engine/fronts/analyser/channels/security.js):
// - security:packages { projectId } (method securityPackages) → { packages: Package[] }: the packages of the open
//   findings (domains/security/security-packages.js suggestPackages: { id, kind, title, findingIds, count, tools }),
//   malicious first; a package already prioritized carries `filed` ({ issue, stage, where, visibility, ... }, the
//   place as security:findings gives a finding's), else null.
// - security:createPackageIssue { projectId, findingIds: string[], packageId?: string } (method
//   createSecurityPackageIssue): the findings asked (a suggested package's, maybe with some unselected, or a package
//   made by hand: no packageId) filed as ONE issue (security-issue.js issueOf: every finding and its fix), where #158
//   says (public / unknown repository → a local issue, never the platform's), and planned as ONE roadmap item on
//   security.yaml whose inputs.findings are exactly those findings. No Product Owner call, no issue per finding.
//   → { ids: string[] (the findings filed), filed: { issue, stage, ... } }.
// - A new open finding that fits a package already prioritized whose run has not started joins that package's
//   issue (its body lists it) and roadmap item (inputs.findings) instead of a new package; seen after a security:run
//   and on security:packages.
// - security:fixAllWithoutMajor is gone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const localBacklog = require('@craftorio/engine/domains/backlog/local-backlog');
const productOwner = require('@craftorio/engine/domains/po/product-owner');
const store = require('@craftorio/engine/domains/security/security-findings');
const parsers = require('@craftorio/engine/domains/security/security-parsers');
const { demoOutputs } = require('@craftorio/engine/domains/security/security-demo');
const { makeService, gitRepo, roadmapIssue } = require('@craftorio/engine/test/service/helpers');

const FIRST_ISSUE = 500;
const REPO = 'https://github.com/acme/demo-app';

async function setup(t, { visibility = 'public' } = {}) {
  const drafts = [];
  let next = FIRST_ISSUE;
  const hooks = {
    fileIssue: async (draft) => {
      drafts.push(draft);
      const number = next++;
      return { number, url: `${REPO}/issues/${number}` };
    },
    repoVisibility: async () => visibility,
  };
  const { service, api } = makeService(t, hooks);
  const ws = service.workspace();
  await api['settings:set']({ prioritizeMode: 'quick' }); // #161: these tests cover the quick rule, not the Product Owner's queue
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const projectId = p.id;
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${projectId}.json`), JSON.stringify({ projectId, platform: 'github', repo: REPO, issues: [5, 500, 501, 502, 503, 504].map(roadmapIssue) }));
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  await call('security:run');
  const findings = (await call('security:findings')).findings;
  const items = () => roadmaps.readRoadmap(ws.backlog, projectId).stages.flatMap((s) => s.items);
  const localIssues = () => localBacklog.readLocalIssues(ws.backlog, projectId) || [];
  return { service, api, ws, projectId, call, findings, items, drafts, localIssues };
}

const byPackage = (list, name) => list.filter((f) => f.package === name);
const idsOf = (list) => list.map((f) => f.id).sort();
const npmNonMajor = (list) => list.filter((f) => f.kind === 'dependency' && f.major === false && f.fixedIn);
const packageHolding = (packages, id) => packages.filter((p) => (p.findingIds || []).includes(id));

test('#170 security:packages and security:createPackageIssue declare their schemas; security:fixAllWithoutMajor is gone', (t) => {
  const { service } = makeService(t);
  for (const channel of ['security:packages', 'security:createPackageIssue']) {
    const entry = service.manifest.find((e) => e.channel === channel);
    assert.ok(entry, `${channel} exists`);
    assert.ok(entry.schema?.params && entry.schema?.result, `${channel} declares its schema`);
  }
  assert.equal(service.manifest.some((e) => e.channel === 'security:fixAllWithoutMajor'), false, 'the fix-all channel is removed');
  assert.equal(typeof service.api['security:fixAllWithoutMajor'], 'undefined');
});

test('#170 security:packages: the non-major npm upgrades together, the major upgrade, the secret and the code finding each alone', async (t) => {
  const { call, findings } = await setup(t);
  const { packages } = await call('security:packages');
  const npm = packageHolding(packages, byPackage(findings, 'minimist')[0].id);
  assert.equal(npm.length, 1);
  assert.equal(npm[0].kind, 'dependencies');
  assert.deepEqual([...npm[0].findingIds].sort(), idsOf(npmNonMajor(findings)));
  assert.equal(npm[0].count, 4);
  assert.ok(npm[0].tools.includes('npm-audit') && npm[0].tools.includes('osv-scanner'), 'the tools that found them');
  const [cookie] = byPackage(findings, 'cookie');
  assert.deepEqual(packageHolding(packages, cookie.id).map((p) => [p.kind, p.findingIds.length]), [['major', 1]]);
  const secret = findings.find((f) => f.kind === 'secret');
  assert.deepEqual(packageHolding(packages, secret.id).map((p) => [p.kind, p.findingIds.length]), [['secret', 1]]);
  const code = findings.find((f) => f.kind === 'code');
  assert.deepEqual(packageHolding(packages, code.id).map((p) => p.kind), ['code']);
  assert.equal(packages.length, 4);
  for (const p of packages) assert.equal(p.filed ?? null, null, 'nothing prioritized yet');
});

test('#170 Create issue and prioritize the package: ONE local issue (public repository) and ONE Security item with all its findings', async (t) => {
  const s = await setup(t, { visibility: 'public' });
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  const out = await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  assert.deepEqual([...out.ids].sort(), [...npm.findingIds].sort());
  assert.equal(s.drafts.length, 0, 'never a public issue on a public repository (#158)');
  const local = s.localIssues();
  assert.equal(local.length, 1, 'one issue for the package, not one per finding');
  for (const name of ['axios', 'lodash', 'minimist']) assert.match(local[0].body, new RegExp(name), `the issue lists ${name}`);
  for (const id of ['CVE-2021-3749', 'CVE-2021-23337', 'CVE-2020-28500', 'CVE-2021-44906']) assert.match(local[0].body, new RegExp(id), `the issue lists ${id}`);
  const planned = s.items();
  assert.equal(planned.length, 1, 'one roadmap item');
  assert.equal(planned[0].workflow, 'security.yaml');
  assert.deepEqual([...planned[0].inputs.findings].sort(), [...npm.findingIds].sort());
  assert.deepEqual(String(planned[0].inputs.package).split(/\s+/).sort(), ['axios', 'lodash', 'minimist']);
  const after = (await s.call('security:findings')).findings;
  const filed = after.filter((f) => npm.findingIds.includes(f.id)).map((f) => [f.filed?.issue, f.filed?.where]);
  assert.deepEqual(filed, npm.findingIds.map(() => [local[0].number, 'local']), 'every finding of the package filed as that one issue');
});

test('#170 Create issue and prioritize the package on a private repository: host.fileIssue once for the whole package', async (t) => {
  const s = await setup(t, { visibility: 'private' });
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  assert.equal(s.drafts.length, 1, 'one platform issue, not one per finding');
  assert.equal(s.localIssues().length, 0);
  assert.equal(s.items().length, 1);
});

test('#170 Create issue and prioritize the package calls no Product Owner and starts no run', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  assert.deepEqual(productOwner.readConversation(s.ws.backlog, s.projectId), [], 'no Product Owner conversation');
  assert.deepEqual(s.api['runs:active']().map((r) => r.workflow), [], 'no run started');
});

test('#170 a finding unselected from the package stays out of its issue and of its roadmap item', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const [axios] = byPackage(s.findings, 'axios');
  const npm = packageHolding(packages, axios.id)[0];
  const chosen = npm.findingIds.filter((id) => id !== axios.id);
  const out = await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: chosen });
  assert.deepEqual([...out.ids].sort(), [...chosen].sort());
  const [item] = s.items();
  assert.deepEqual([...item.inputs.findings].sort(), [...chosen].sort());
  assert.equal(String(item.inputs.package).split(/\s+/).includes('axios'), false);
  const local = s.localIssues();
  assert.equal(local.length, 1);
  assert.equal(/axios/.test(local[0].body), false, 'axios is not in the issue');
  const after = (await s.call('security:findings')).findings;
  assert.equal(after.find((f) => f.id === axios.id).filed, null, 'axios has no issue');
});

test('#170 a package made by hand from the list (no packageId): one issue and one item with exactly those findings', async (t) => {
  const s = await setup(t);
  const [axios] = byPackage(s.findings, 'axios');
  const [cookie] = byPackage(s.findings, 'cookie');
  const out = await s.call('security:createPackageIssue', { findingIds: [axios.id, cookie.id] });
  assert.deepEqual([...out.ids].sort(), [axios.id, cookie.id].sort());
  assert.equal(s.localIssues().length, 1);
  const planned = s.items();
  assert.equal(planned.length, 1);
  assert.deepEqual([...planned[0].inputs.findings].sort(), [axios.id, cookie.id].sort());
});

test('#170 the findings of a prioritized package show its issue and roadmap stage (security:findings and security:packages)', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  const issue = s.localIssues()[0].number;
  const after = (await s.call('security:findings')).findings.filter((f) => npm.findingIds.includes(f.id));
  for (const f of after) {
    assert.equal(f.filed?.issue, issue, `${f.package} shows the issue`);
    assert.ok(Number(f.filed?.stage) >= 1, `${f.package} shows its roadmap stage`);
  }
  const again = (await s.call('security:packages')).packages;
  const same = packageHolding(again, npm.findingIds[0]);
  assert.equal(same.length, 1);
  assert.equal(same[0].filed?.issue, issue, 'the package shows its issue');
  assert.ok(Number(same[0].filed?.stage) >= 1, 'the package shows its roadmap stage');
});

// a later scan of osv-scanner reports the demo's packages plus `extra` (osv package entries), so a security:run of
// npm audit keeps them
function addOsvPackages(s, extra) {
  const demo = demoOutputs();
  const osv = { results: [{ ...demo.osv.results[0], packages: [...demo.osv.results[0].packages, ...extra] }] };
  const root = path.join(s.ws.root, 'security');
  const state = store.readState(root, s.projectId);
  store.applyRun(state, { toolId: 'osv-scanner', raws: parsers.parseOsv(osv), runStamp: new Date().toISOString() });
  store.writeState(root, s.projectId, state);
}

// a malicious package as osv-scanner reports it (a MAL- advisory, no fixed version)
const maliciousOsv = (name, id) => ({
  package: { name, version: '1.0.0', ecosystem: 'npm' },
  vulnerabilities: [{ id, summary: `Malicious code in ${name} (npm)`, affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] }] }],
  groups: [{ ids: [id], aliases: [id], max_severity: '' }],
});

// a later scan reports a new non-major npm advisory (semver 7.5.0 → 7.5.2): written as osv-scanner's report, so a
// security:run of npm audit keeps it
function addNewNpmFinding(s) {
  addOsvPackages(s, [{
    package: { name: 'semver', version: '7.5.0', ecosystem: 'npm' },
    vulnerabilities: [{
      id: 'GHSA-c2qf-rxjj-qqgw', aliases: ['CVE-2022-25883'], summary: 'semver vulnerable to Regular Expression Denial of Service', database_specific: { severity: 'MODERATE' },
      affected: [{ ranges: [{ type: 'SEMVER', events: [{ introduced: '7.0.0' }, { fixed: '7.5.2' }] }] }],
      references: [{ type: 'ADVISORY', url: 'https://nvd.nist.gov/vuln/detail/CVE-2022-25883' }],
    }],
    groups: [{ ids: ['GHSA-c2qf-rxjj-qqgw'], aliases: ['GHSA-c2qf-rxjj-qqgw', 'CVE-2022-25883'], max_severity: '5.3' }],
  }]);
}

test('#170 a new finding that fits a prioritized package not started joins its issue and item, no new package', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  addNewNpmFinding(s);
  await s.call('security:run', { toolIds: ['npm-audit'] });
  const after = (await s.call('security:packages')).packages;
  const [semver] = byPackage((await s.call('security:findings')).findings, 'semver');
  assert.ok(semver, 'the new finding is in the store');
  const holding = packageHolding(after, semver.id);
  assert.equal(holding.length, 1);
  assert.ok(holding[0].findingIds.includes(npm.findingIds[0]), 'it joined the prioritized package');
  assert.equal(after.filter((p) => p.kind === 'dependencies').length, 1, 'no new dependencies package');
  const local = s.localIssues();
  assert.equal(local.length, 1, 'no new issue');
  assert.match(local[0].body, /semver/, 'the issue lists the new finding');
  const planned = s.items();
  assert.equal(planned.length, 1, 'no new roadmap item');
  assert.ok(planned[0].inputs.findings.includes(semver.id), 'the item runs it too');
  const filed = (await s.call('security:findings')).findings.find((f) => f.id === semver.id).filed;
  assert.equal(filed?.issue, local[0].number, 'the new finding shows the package\'s issue');
});

// --- review of #170: the cases the acceptance tests left open ---

const itemOfIssue = (s, number) => s.items().filter((x) => (x.issues || []).some((i) => Number(i.number) === Number(number)));

test('#170 a package made by hand with a malicious package and another dependency is refused: no issue, no item', async (t) => {
  const s = await setup(t);
  addOsvPackages(s, [maliciousOsv('evil-pkg', 'MAL-2024-1234')]);
  const list = (await s.call('security:findings')).findings;
  const [evil] = byPackage(list, 'evil-pkg');
  const [axios] = byPackage(list, 'axios');
  assert.ok(evil && axios, 'the malicious package and axios are open findings');
  await assert.rejects(s.call('security:createPackageIssue', { findingIds: [evil.id, axios.id] }), /malicious|kind/i);
  assert.equal(s.localIssues().length, 0, 'no issue filed');
  assert.equal(s.items().length, 0, 'no roadmap item');
  const after = (await s.call('security:findings')).findings;
  assert.deepEqual([evil.id, axios.id].map((id) => after.find((f) => f.id === id).filed), [null, null]);
});

test('#170 a package made by hand with two malicious packages is refused: each is removed alone', async (t) => {
  const s = await setup(t);
  addOsvPackages(s, [maliciousOsv('evil-pkg', 'MAL-2024-1234'), maliciousOsv('flatmap-stream', 'MAL-2018-0001')]);
  const list = (await s.call('security:findings')).findings;
  const evils = [...byPackage(list, 'evil-pkg'), ...byPackage(list, 'flatmap-stream')];
  assert.equal(evils.length, 2);
  await assert.rejects(s.call('security:createPackageIssue', { findingIds: idsOf(evils) }), /malicious/i);
  assert.equal(s.localIssues().length, 0, 'no issue filed');
  assert.equal(s.items().length, 0, 'no roadmap item');
  const { packages } = await s.call('security:packages');
  for (const e of evils) assert.deepEqual(packageHolding(packages, e.id).map((p) => [p.kind, p.findingIds.length]), [['malicious', 1]], 'each malicious package suggested alone');
  assert.equal(packages[0].kind, 'malicious', 'malicious packages first');
});

// a package filed whose planning failed: its issue is there, its roadmap item is not
async function filedNotPlanned(t) {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const npm = packageHolding(packages, byPackage(s.findings, 'axios')[0].id)[0];
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  roadmaps.clearRoadmap(s.ws.backlog, s.projectId);
  assert.equal(s.items().length, 0, 'the item is gone');
  return { s, npm, issue: s.localIssues()[0].number };
}

test('#170 Create issue and prioritize again on a package filed without an item plans that issue with all its findings, no new issue', async (t) => {
  const { s, npm, issue } = await filedNotPlanned(t);
  const out = await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: npm.findingIds });
  assert.equal(out.filed?.issue, issue, 'the package\'s issue');
  assert.deepEqual([...out.ids].sort(), [...npm.findingIds].sort());
  assert.equal(s.localIssues().length, 1, 'no new issue');
  const items = s.items();
  assert.equal(items.length, 1, 'one item');
  assert.equal(itemOfIssue(s, issue).length, 1, 'the item runs the package\'s issue');
  assert.deepEqual([...items[0].inputs.findings].sort(), [...npm.findingIds].sort(), 'with every finding of the package');
});

test('#170 Prioritize on one finding of a package filed without an item plans every finding filed as that issue', async (t) => {
  const { s, npm, issue } = await filedNotPlanned(t);
  const [minimist] = byPackage(s.findings, 'minimist');
  await s.call('security:createIssue', { findingId: minimist.id, prioritize: true });
  assert.equal(s.localIssues().length, 1, 'no new issue');
  const items = itemOfIssue(s, issue);
  assert.equal(items.length, 1, 'one item for the package\'s issue');
  assert.deepEqual([...items[0].inputs.findings].sort(), [...npm.findingIds].sort(), 'every finding of the package, not only minimist\'s group');
});

test('#170 security:packages: a prioritized package and a suggested one of the same rule side by side, with different ids', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const [axios] = byPackage(s.findings, 'axios');
  const npm = packageHolding(packages, axios.id)[0];
  const chosen = npm.findingIds.filter((id) => id !== axios.id);
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: chosen });
  const after = (await s.call('security:packages')).packages;
  const prioritized = packageHolding(after, chosen[0]);
  const suggested = packageHolding(after, axios.id);
  assert.equal(prioritized.length, 1);
  assert.equal(suggested.length, 1);
  assert.deepEqual([...prioritized[0].findingIds].sort(), [...chosen].sort());
  assert.deepEqual(suggested[0].findingIds, [axios.id]);
  assert.notEqual(prioritized[0].id, suggested[0].id, 'two packages, two ids');
  assert.equal(prioritized[0].suggestedId, npm.id, 'the prioritized package keeps the suggested id it came from');
  assert.equal(suggested[0].id, npm.id, 'the suggested one keeps the rule\'s id');
  assert.equal(prioritized[0].filed?.issue, s.localIssues()[0].number);
  assert.equal(suggested[0].filed ?? null, null);
  assert.equal(new Set(after.map((p) => p.id)).size, after.length, 'every package id is unique');
});

test('#170 a new finding joins the planned package of its rule, not the one of the same rule whose run started', async (t) => {
  const s = await setup(t);
  const { packages } = await s.call('security:packages');
  const [axios] = byPackage(s.findings, 'axios');
  const npm = packageHolding(packages, axios.id)[0];
  const first = npm.findingIds.filter((id) => id !== axios.id);
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: first });
  const firstIssue = s.localIssues()[0].number;
  await s.call('security:createPackageIssue', { packageId: npm.id, findingIds: [axios.id] });
  const secondIssue = s.localIssues().map((i) => i.number).find((n) => n !== firstIssue);
  assert.ok(secondIssue, 'two package issues');
  // the first package's run started
  roadmaps.updateRoadmap(s.ws.backlog, s.projectId, (r) => ({
    ...r,
    stages: r.stages.map((st) => ({ ...st, items: (st.items || []).map((x) => ((x.issues || []).some((i) => Number(i.number) === firstIssue) ? { ...x, runId: 'run-started-170' } : x)) })),
  }));
  assert.equal(itemOfIssue(s, firstIssue)[0]?.runId, 'run-started-170', 'the first package\'s item has its run');
  addNewNpmFinding(s);
  await s.call('security:run', { toolIds: ['npm-audit'] });
  await s.call('security:packages');
  const [semver] = byPackage((await s.call('security:findings')).findings, 'semver');
  assert.ok(semver, 'the new finding is in the store');
  assert.equal(semver.filed?.issue, secondIssue, 'it joined the planned package\'s issue');
  const [second] = itemOfIssue(s, secondIssue);
  assert.ok(second.inputs.findings.includes(semver.id), 'the planned item runs it');
  const [started] = itemOfIssue(s, firstIssue);
  assert.equal(started.inputs.findings.includes(semver.id), false, 'the started run is left alone');
  assert.equal(s.localIssues().length, 2, 'no new issue');
});
