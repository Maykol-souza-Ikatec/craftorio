// @ts-check
// The issue a Security finding becomes (#154): its title, its text and its label. Findings that one fix closes
// (two advisories of a package fixed by the same version) are one issue (the owner's decision of 2026-11-29),
// so issueOf takes a group of findings (security-findings.js fixGroupOf). The text carries the suggested fix
// ("upgrade lodash 4.17.20 → 4.17.21, no major upgrade"), the dependency path, the tools that found it and
// the references; a fix that needs a major upgrade says so and points to the dependency policy
// (skills/dependency-audit-policy: never a major upgrade on its own). A secret's issue names its rule, file,
// line and commit, never a value, and says so to whoever works on it. #170: a package of findings (several
// dependency packages, several code places; security-packages.js) is one issue too: its suggested fix has one line
// per package (its highest fixed version) or per place, its title names the packages or the files.
// Pure: no file, no process.

'use strict';

const { highest } = require('./security-workflow');

const LABEL = 'security';
const LABEL_COLOR = 'B60205';
const LABEL_DESCRIPTION = 'A finding of the Security tab';
const TOOL_NAMES = {
  actionlint: 'actionlint',
  electronegativity: 'Electronegativity',
  gitleaks: 'gitleaks',
  'npm-audit': 'npm audit',
  'osv-scanner': 'OSV-Scanner',
  'platform-alerts': 'the platform\'s alerts',
  semgrep: 'Semgrep',
  trivy: 'Trivy',
  zizmor: 'zizmor',
};

const toolNames = (findings) => [...new Set(findings.flatMap((f) => f.tools || []))].map((t) => TOOL_NAMES[t] || t);
// an advisory's public ids (CVE-, GHSA-, RUSTSEC-, PYSEC-, GO-...), without the platform's own alert numbers
const publicIds = (f) => (f.ids || []).filter((id) => !/^ALERT-/.test(id));
const mainId = (f) => publicIds(f).find((id) => id.startsWith('CVE-')) || publicIds(f).find((id) => id.startsWith('GHSA-')) || publicIds(f)[0] || '';
const place = (f) => `${f.file}${f.line ? `:${f.line}` : ''}`;
// #159: a finding in a few words, as the Security tab names it ("lodash 4.17.20", "config/a.js:3", "js/xss src/a.js:9"):
// the roadmap item of a Security run lists its findings with it
const findingLabel = (f) => (f.kind === 'dependency' ? `${f.package}${f.version ? ` ${f.version}` : ''}` : f.kind === 'secret' ? place(f) : `${f.rule ? `${f.rule} ` : ''}${place(f)}`).trim();
const short = (commit) => String(commit || '').slice(0, 12);
const cap = (text) => String(text).slice(0, 200);

// #170: the findings of a package by what one fix line closes (a dependency package, a code place), in order
function fixParts(findings) {
  const keyOf = (f) => (f.kind === 'dependency' ? `dep:${f.package}` : f.kind === 'secret' ? `secret:${f.id}` : `code:${place(f)}:${f.rule}`);
  const parts = new Map();
  for (const f of findings) parts.set(keyOf(f), [...(parts.get(keyOf(f)) || []), f]);
  return [...parts.values()];
}
// a package's findings with the highest fixed version first (the one line names the version that fixes them all)
const byFix = (list) => {
  const top = highest(list.filter((f) => f.fixedIn).map((f) => String(f.fixedIn)));
  const first = list.find((f) => f.fixedIn && String(f.fixedIn) === top);
  return first ? [first, ...list.filter((f) => f !== first)] : [...list];
};

/** The suggested fix of a group of findings: one line, or (#170, a package) one line per package or place. */
function fixLine(findings) {
  const parts = fixParts(findings);
  if (parts.length === 1) return fixOf(byFix(parts[0]));
  return parts.map((part) => `- ${fixOf(byFix(part))}`).join('\n');
}

function fixOf(findings) {
  const f = findings[0];
  if (f.kind === 'dependency') {
    if (!f.fixedIn) return `No fixed version of \`${f.package}\` is published yet: replace it, or accept the risk with a reason.`;
    const from = f.version ? `${f.version} → ` : 'to ';
    const top = (f.path || [])[0];
    const through = top && top !== f.package ? ` (it comes through \`${top}\`: upgrade that one if it pins the old version)` : '';
    if (f.major) return `Upgrade \`${f.package}\` ${from}${f.fixedIn}${through}. This is a major upgrade: follow the dependency policy (\`skills/dependency-audit-policy\`), never a major upgrade on its own.`;
    return `Upgrade \`${f.package}\` ${from}${f.fixedIn}, no major upgrade${through}.`;
  }
  if (f.kind === 'secret') return 'Revoke and replace the credential first (it stays in the history even after the file changes), then remove it from the code; the secret-triage skill says how.';
  return `Fix the code at \`${place(f)}\` as the rule \`${f.rule}\` asks.`;
}

/** The issue's title of a group of findings. */
function issueTitle(findings) {
  const f = findings[0];
  const parts = fixParts(findings);
  if (parts.length > 1) {
    // #170: a package of several dependencies or places
    const names = [...new Set(findings.map((x) => x.package))];
    if (findings.every((x) => x.kind === 'dependency')) return cap(`Security: upgrade ${names.length} packages (${names.join(', ')})`);
    const files = [...new Set(findings.map((x) => x.file).filter(Boolean))];
    return cap(`Security: ${findings.length} findings in ${files.join(', ')}`);
  }
  if (f.kind === 'dependency') {
    const ids = findings.map(mainId).filter(Boolean);
    const what = f.fixedIn ? `upgrade ${f.package} ${f.version ? `${f.version} → ` : 'to '}${f.fixedIn}` : `${f.package}${f.version ? ` ${f.version}` : ''} has no fixed version`;
    return cap(`Security: ${what}${ids.length ? ` (${ids.join(', ')})` : ''}`);
  }
  if (f.kind === 'secret') return cap(`Security: ${f.rule || f.title || 'a secret'} in ${f.file || 'the repository'}`);
  return cap(`Security: ${f.rule || f.title} in ${place(f)}`);
}

function findingLine(f) {
  const score = f.cvss ? `, CVSS ${f.cvss}` : '';
  if (f.kind === 'dependency') return `- **${f.package}${f.version ? ` ${f.version}` : ''}**: ${f.title || mainId(f)} (${[...publicIds(f)].join(', ') || 'no public id'}; ${f.severity}${score})`;
  if (f.kind === 'secret') return `- **${f.rule || f.title}** at \`${place(f)}\`${f.commit ? `, commit \`${short(f.commit)}\`` : ''} (${f.severity})`;
  return `- **${f.rule}** at \`${place(f)}\`: ${f.title} (${f.severity})`;
}

/** The issue's text of a group of findings. */
function issueText(findings) {
  const f = findings[0];
  const tools = toolNames(findings);
  const paths = [...new Set(findings.map((x) => (x.path || []).join(' › ')).filter(Boolean))];
  const urls = [...new Set(findings.flatMap((x) => x.urls || []))];
  const check = f.kind === 'dependency'
    ? `- [ ] The Security tab no longer reports ${findings.map(mainId).filter(Boolean).join(', ') || 'it'} after a new run`
    : '- [ ] The Security tab no longer reports it after a new run';
  const several = fixParts(findings).length > 1;
  const tasks = f.kind === 'dependency'
    ? `- [ ] Upgrade ${several ? 'each package' : 'the package'} and update the lock file${several ? ' once' : ''}\n- [ ] Run the tests`
    : several && f.kind !== 'secret'
      ? '- [ ] Fix each finding\n- [ ] Add a test that pins each fix'
    : f.kind === 'secret'
      ? '- [ ] Revoke and replace the credential\n- [ ] Remove it from the code (and from the history when the policy asks for it)'
      : '- [ ] Fix the code\n- [ ] Add a test that pins the fix';
  return [
    '## Context', `Found by the Security tab (${tools.join(', ') || 'a security tool'}).\n${findings.map(findingLine).join('\n')}`,
    ...(f.kind === 'dependency' && paths.length ? ['## Dependency path', paths.map((p) => `- ${p}`).join('\n')] : []),
    ...(f.kind === 'dependency' && filesOf(findings).length ? ['## Where', filesOf(findings).map((x) => `- \`${x}\``).join('\n')] : []),
    '## Suggested fix', fixLine(findings),
    ...(f.kind === 'secret' ? ['## Never copy the value', 'Do not paste the secret in this issue, a comment, a commit message or a log.'] : []),
    '## Tasks', tasks,
    '## Acceptance criteria', `${check}\n- [ ] The tests pass`,
    ...(urls.length ? ['## References', urls.map((u) => `- ${u}`).join('\n')] : []),
  ].join('\n\n');
}

/** The files a group of findings names (what the roadmap's planner reads to keep clashing items apart). */
function filesOf(findings) {
  // a dependency: the lock or manifest file that names it (go.mod, requirements.txt, Cargo.lock, package-lock.json...)
  return [...new Set(findings.map((x) => x.file).filter(Boolean))];
}

/** What filing a group of findings needs: { title, text, label, files }. */
function issueOf(findings) {
  if (!findings.length) throw new Error('No finding to file.');
  return { title: issueTitle(findings), text: issueText(findings), label: { name: LABEL, color: LABEL_COLOR, description: LABEL_DESCRIPTION }, files: filesOf(findings) };
}

// #158: OSV's ecosystem names → GitHub's advisory ecosystems
const GH_ECOSYSTEMS = { npm: 'npm', pypi: 'pip', go: 'go', 'crates.io': 'rust', maven: 'maven', nuget: 'nuget', rubygems: 'rubygems', packagist: 'composer', pub: 'pub', hex: 'erlang', swifturl: 'swift' };
// a finding of the platform's alerts already names GitHub's ecosystem (security-parsers.js): kept as it is
const GH_OWN = new Set([...Object.values(GH_ECOSYSTEMS), 'actions']);
const ghEcosystem = (name) => {
  const key = String(name || 'npm').toLowerCase();
  return GH_ECOSYSTEMS[key] || (GH_OWN.has(key) ? key : 'other');
};

/**
 * #158: a private security advisory draft of a group of findings (GitHub's POST repos/{owner}/{repo}/security-advisories
 * body): the issue's title and text, the worst severity, the CVE (the first) and the vulnerable package.
 */
function advisoryOf(findings) {
  if (!findings.length) throw new Error('No finding to file.');
  const f = findings[0];
  const cve = findings.map(mainId).find((id) => id.startsWith('CVE-')) || null;
  const vulnerabilities = f.kind === 'dependency' && f.package
    ? [{ package: { ecosystem: ghEcosystem(f.ecosystem), name: f.package }, vulnerable_version_range: f.version ? `<= ${f.version}` : null, patched_versions: f.fixedIn || null }]
    : [];
  return { summary: issueTitle(findings), description: issueText(findings), severity: f.severity || 'medium', cve_id: cve, vulnerabilities };
}

module.exports = {
  advisoryOf,
  findingLabel,
  fixLine,
  issueOf,
  issueText,
  issueTitle,
  LABEL,
};
