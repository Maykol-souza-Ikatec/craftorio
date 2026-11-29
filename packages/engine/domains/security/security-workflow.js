// @ts-check
// The Security workflow's side of a finding (#159, workflows/security.yaml): what the Security tab passes to a run
// and what the run's final check (`type: security_rerun`, engine/run/security-rerun-step.js) reads.
// - runInputsOf(group): the view findings (security-findings.js view) one fix closes → the run's inputs { tool,
//   kind, package, fixed_version, rule, file, group, major, findings }. `tool` is the leading tool (tools[0]), a
//   dependency with a MAL- id is `malicious`, a field the kind has not is ''. Several packages (the tab's "Fix all
//   without a major upgrade") are space-separated in `package`, each `fixed_version` as `<package>@<version>`.
//   A secret's value never is an input: only its file and its rule.
// - withoutMajor(findings): the open dependency findings whose fixed version is not a major upgrade (never a
//   malicious package: it is removed, not upgraded).
// - stillReported(inputs, raws): the raw findings (security-parsers.js) of the tools run again that are still the
//   run's finding: a dependency or a malicious package by package (the ids are the store's, not the raws'), a
//   secret by file (and line when given), a code finding by rule and file.

'use strict';

const { packageKey } = require('./security-findings');

const KINDS = ['code', 'dependency', 'malicious', 'secret'];
const OPEN = new Set(['new', 'known']);
// the group of a "Fix all without a major upgrade" (several upgrades in one run)
const SEVERAL = 'without-major';

const malicious = (f) => f.kind === 'dependency' && (f.ids || []).some((id) => /^MAL-/i.test(String(id)));
const kindOf = (f) => (malicious(f) ? 'malicious' : KINDS.includes(f.kind) ? f.kind : 'code');
const unique = (list) => [...new Set(list.filter(Boolean))];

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
  const fixes = unique(list.map((f) => (f.fixedIn ? `${f.package}@${f.fixedIn}` : '')));
  return {
    tool: (lead.tools || [])[0] || '',
    kind,
    package: packages.join(' '),
    fixed_version: packages.length > 1 ? fixes.join(' ') : (onPackage && lead.fixedIn) || '',
    rule: onPackage ? '' : lead.rule || '',
    file: onPackage ? '' : lead.file || '',
    group: unique(list.map((f) => f.group)).length > 1 ? SEVERAL : lead.group || '',
    major: list.some((f) => f.major === true),
    findings: list.map((f) => f.id),
  };
}

/** The open dependency findings a fix without a major upgrade closes. @param {any[]} findings */
function withoutMajor(findings) {
  return (findings || []).filter((f) => f.kind === 'dependency' && !malicious(f) && OPEN.has(f.state) && f.fixedIn && f.major === false);
}

/**
 * The raws that still are the run's finding. @param {Record<string, any>} inputs @param {any[]} raws
 */
function stillReported(inputs, raws) {
  const kind = String(inputs?.kind || '');
  const list = Array.isArray(raws) ? raws : [];
  if (kind === 'dependency' || kind === 'malicious') {
    const keys = new Set(String(inputs.package || '').split(/[\s,]+/).filter(Boolean).map(packageKey));
    return list.filter((r) => r.kind === 'dependency' && keys.has(packageKey(r.package)));
  }
  const file = String(inputs?.file || '');
  if (kind === 'secret') {
    const line = Number(inputs.line) || 0;
    return list.filter((r) => r.kind === 'secret' && r.file === file && (!line || r.line === line));
  }
  return list.filter((r) => r.kind === 'code' && r.rule === String(inputs?.rule || '') && r.file === file);
}

module.exports = {
  runInputsOf,
  stillReported,
  withoutMajor,
};
