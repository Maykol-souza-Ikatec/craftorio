// @ts-check
// The Security workflow's side of a finding (#159, workflows/security.yaml): what the Security tab passes to a run
// and what the run's final check (`type: security_rerun`, domains/security/security-rerun-step.js) reads.
// - runInputsOf(group): the view findings (security-findings.js view) one fix closes → the run's inputs { tool,
//   kind, package, fixed_version, rule, file, group, major, findings }. `tool` is the leading tool (tools[0]), a
//   dependency with a MAL- id is `malicious`, a field the kind has not is ''. Several packages (#170: a package of
//   findings, security-packages.js) are space-separated in `package`, each `fixed_version` as `<package>@<version>`; a
//   package fixed at several versions takes the highest. A code package's rules and files are space-separated in
//   `rule` and `file`, and each rule + file pair in `places` (`<rule>|<file>`); `group` is 'package' when the
//   findings share no fix. A secret's value never is an input: only its file and rule.
// - kindOf(finding): the run's branch of a finding ('malicious' | 'dependency' | 'code' | 'secret'); a package holds
//   one kind (#170). highest(versions): the highest version of a list.
// - packageProblem(group): why the findings of `group` cannot be one run (more than one kind, more than one
//   malicious package, more than one secret: ALONE_KINDS), or null; the Security tab's packages (#170) and the
//   Product Owner's groups of prioritized issues (#161, po-prioritized.js) follow it.
// - SECURITY_WORKFLOW: the workflow file a Security finding's issue runs on (#159).
// - advisoryIdsOf(group): the group's public ids (CVE, GHSA...), the run's `ids` input.
// - stillReported(inputs, raws): the raw findings (security-parsers.js) of the tools run again that are still the
//   run's finding: a dependency or a malicious package by package and one of its `ids` (security-findings.js
//   sameDependency; by package alone when the run has no ids), a secret by file (and line when given), a code
//   finding by one of its `places` (a run planned before #170's places: one of the rules and one of the files).
// - seenOf(raws) / newOf(raws, seen): the dependency vulnerabilities the scanners report as `<package>#<id>` keys,
//   and the raws whose keys were not seen before the fix (what an upgrade brought).
// - proofToolOf(inputs): the tool that proves the finding on the run's checkout: the finding's own, but for one
//   that reads the platform (platform-alerts: the default branch's open alerts, not the checkout): a secret then
//   is checked with gitleaks, a dependency with the scanners alone, a code finding with none (unproven until the
//   platform scans the pushed change).
// - acceptedRiskOf(summary): a finished run's outputs.accepted_risk (the owner's reason at major_gate) and its
//   `findings` input → { reason, ids }, or null; the Security channel marks those findings accepted with it.
// - alreadyFixedOf(summary): #208, a finished run that ended at confirm_finding as already fixed on the base (the
//   Security channel scans again and closes its local issue).
// - listOf(value): a run's array input (`findings`, `ids`) as a list, from an array or text (#169: the findings a
//   merged Security run scans again).

'use strict';

const {
  isMalicious,
  packageKey,
  sameDependency,
} = require('./security-findings');
const { compareVersions } = require('./security-parsers');

const KINDS = ['code', 'dependency', 'malicious', 'secret'];
// #170: the group of a package of findings (several fixes in one run)
const PACKAGE = 'package';
// the tools that read the platform's alerts, not the checkout
const PLATFORM_TOOLS = new Set(['platform-alerts']);
const MAX_SEEN = 2000;

// #159: the workflow the Security tab plans its findings on
const SECURITY_WORKFLOW = 'security.yaml';
// #170: the kinds a run takes one finding of: a malicious package is removed alone, each secret is rotated alone
const ALONE_KINDS = new Set(['malicious', 'secret']);

const kindOf = (f) => (isMalicious(f) ? 'malicious' : KINDS.includes(f.kind) ? f.kind : 'code');
const unique = (list) => [...new Set(list.filter(Boolean))];

/**
 * Why the findings of `group` cannot be one run, or null (see the header).
 * @param {any[]} group
 */
function packageProblem(group) {
  const kinds = (group || []).map(kindOf);
  if (unique(kinds).length > 1) return 'A package holds one kind of finding (dependencies, a malicious package, code or a secret): make one package per kind.';
  if (kinds.filter((k) => k === 'malicious').length > 1) return 'Each malicious package is a package of its own: it is removed first, alone.';
  if (kinds.filter((k) => k === 'secret').length > 1) return 'Each secret is a package of its own: each needs its own rotation.';
  return null;
}
const highest = (versions) => versions.reduce((best, v) => (!best || compareVersions(v, best) > 0 ? v : best), '');

/**
 * The run's inputs for the findings of `group` (one fix, or several upgrades together).
 * @param {any[]} group
 */
function runInputsOf(group) {
  const list = Array.isArray(group) ? group.filter(Boolean) : [];
  const lead = list[0];
  if (!lead) throw new Error('A security run needs at least one finding.');
  const kind = kindOf(lead);
  const onPackage = kind === 'dependency' || kind === 'malicious';
  const packages = onPackage ? unique(list.map((f) => f.package)) : [];
  const fixedOf = (name) => highest(list.filter((f) => f.package === name && f.fixedIn).map((f) => String(f.fixedIn)));
  const fixes = packages.filter(fixedOf).map((name) => `${name}@${fixedOf(name)}`);
  // #170: a code package carries each of its rules and files; a secret only its own (one rotation per run)
  const places = kind === 'code' ? list.filter((f) => kindOf(f) === 'code') : [lead];
  return {
    tool: (lead.tools || [])[0] || '',
    kind,
    package: packages.join(' '),
    fixed_version: packages.length > 1 ? fixes.join(' ') : (packages[0] && fixedOf(packages[0])) || '',
    rule: onPackage ? '' : unique(places.map((f) => f.rule)).join(' '),
    file: onPackage ? '' : unique(places.map((f) => f.file)).join(' '),
    group: unique(list.map((f) => f.group)).length > 1 ? PACKAGE : lead.group || '',
    major: list.some((f) => f.major === true),
    findings: list.map((f) => f.id),
    ...(kind === 'code' ? { places: unique(places.map(placeOf)) } : {}),
  };
}

// #170: a code finding's place, `<rule>|<file>` (the file whole, spaces kept): the final check matches each pair
const placeOf = (f) => `${f.rule || ''}|${f.file || ''}`;
const placesOf = (value) => (Array.isArray(value) ? value : String(value || '').trim().startsWith('[') ? listOf(value) : []).map(String);

/** The group's public ids (CVE, GHSA, OSV...): the run's `ids` input. @param {any[]} group */
function advisoryIdsOf(group) {
  return unique((group || []).flatMap((f) => (f?.kind === 'dependency' ? f.ids || [] : [])).map(String));
}

// the run's array inputs (`findings`, `ids`): an array, or the same values as text (JSON, spaces or commas)
function listOf(value) {
  if (Array.isArray(value)) return unique(value.map(String));
  const text = String(value || '').trim();
  if (text.startsWith('[')) {
    try { return listOf(JSON.parse(text)); } catch { /* not JSON: split it */ }
  }
  return unique(text.split(/[\s,]+/));
}

/**
 * The raws that still are the run's finding. @param {Record<string, any>} inputs @param {any[]} raws
 */
function stillReported(inputs, raws) {
  const kind = String(inputs?.kind || '');
  const list = Array.isArray(raws) ? raws : [];
  if (kind === 'dependency' || kind === 'malicious') {
    const names = String(inputs.package || '').split(/[\s,]+/).filter(Boolean);
    const keys = new Set(names.map(packageKey));
    const ids = listOf(inputs.ids);
    if (!ids.length) return list.filter((r) => r.kind === 'dependency' && keys.has(packageKey(r.package)));
    return list.filter((r) => r.kind === 'dependency' && names.some((name) => sameDependency({ package: name, ids }, r)));
  }
  const file = String(inputs?.file || '');
  if (kind === 'secret') {
    const line = Number(inputs.line) || 0;
    return list.filter((r) => r.kind === 'secret' && r.file === file && (!line || r.line === line));
  }
  // #170: a code package: each of its rule + file pairs (`places`); a run planned before them: the rules and the
  // files as text (the whole text too, a file name with spaces)
  const places = new Set(placesOf(inputs?.places));
  if (places.size) return list.filter((r) => r.kind === 'code' && places.has(placeOf(r)));
  const rule = String(inputs?.rule || '');
  const rules = [rule, ...rule.split(/\s+/)].filter(Boolean);
  const files = [file, ...file.split(/\s+/)].filter(Boolean);
  return list.filter((r) => r.kind === 'code' && rules.includes(r.rule) && files.includes(r.file));
}

// a dependency raw's keys, one per id
const keysOf = (r) => (r.kind === 'dependency' ? (r.ids || []).map((id) => `${packageKey(r.package)}#${id}`) : []);

/** The dependency vulnerabilities `raws` report, as keys. @param {any[]} raws */
function seenOf(raws) {
  return unique((raws || []).flatMap(keysOf)).slice(0, MAX_SEEN);
}

/** The dependency raws none of whose keys was in `seen` (reported before the fix). @param {any[]} raws @param {string[]} seen */
function newOf(raws, seen) {
  const before = new Set(seen || []);
  return (raws || []).filter((r) => r.kind === 'dependency' && keysOf(r).length && !keysOf(r).some((k) => before.has(k)));
}

/** The tool that proves the finding on the checkout, '' when none can. @param {Record<string, any>} inputs */
function proofToolOf(inputs) {
  const tool = String(inputs?.tool || '').trim();
  if (!PLATFORM_TOOLS.has(tool)) return tool;
  return String(inputs?.kind || '') === 'secret' ? 'gitleaks' : '';
}

/**
 * A finished Security run whose owner accepted the risk at major_gate → { reason, ids } (the findings to mark
 * accepted, security-findings.js acceptRisk); null for any other run.
 * @param {any} summary the workflow.finished summary
 */
function acceptedRiskOf(summary) {
  const reason = String(summary?.outputs?.accepted_risk || '').trim();
  if (!reason) return null;
  const ids = listOf(summary?.inputs?.findings);
  return ids.length ? { reason, ids } : null;
}

/**
 * #208: a finished Security run that ended at confirm_finding as already fixed on the base: its proof passed and
 * confirm_finding (the workflow's first step) is the only step that ran. A run that went on (a fixer, try_major and an
 * accepted risk at major_gate, a gate) fixed or accepted something: never already fixed.
 * @param {any} summary the workflow.finished summary
 */
function alreadyFixedOf(summary) {
  const steps = summary?.steps || {};
  return summary?.workflow === 'security' && summary.status === 'success' && steps.confirm_finding?.output?.status === 'pass'
    && Object.entries(steps).every(([id, st]) => id === 'confirm_finding' || !st?.visits); // the summary lists unvisited steps too
}

module.exports = {
  acceptedRiskOf,
  advisoryIdsOf,
  ALONE_KINDS,
  alreadyFixedOf,
  highest,
  kindOf,
  listOf,
  newOf,
  packageProblem,
  proofToolOf,
  runInputsOf,
  SECURITY_WORKFLOW,
  seenOf,
  stillReported,
};
