// @ts-check
// #155 (Security tab phase 2): the phase-2 findings merged into the project's store (security-findings.js applyRun,
// read through view()), from the recorded outputs of ./security-recorded-155.js:
// - Trivy's dependency finding and OSV-Scanner's for the same package, version and CVE are ONE finding naming both
//   tools; Trivy's finding of another CVE of the same package stays apart;
// - a Semgrep code finding reported by two runs stays one finding, on its file and line.
const test = require('node:test');
const assert = require('node:assert/strict');
const findings = require('../../domains/security/security-findings');
const parsers = require('../../domains/security/security-parsers');
const { OSV, SEMGREP, TRIVY, TRIVY_OTHER } = require('./security-recorded-155');

const at = (day) => new Date(`2026-12-${String(day).padStart(2, '0')}T09:00:00Z`);
const dependencies = (state) => findings.view(state, { now: at(2) }).findings.filter((f) => f.kind === 'dependency');

test('#155 Trivy and OSV-Scanner on the same package, version and CVE: one finding naming both tools', () => {
  const state = findings.emptyState();
  findings.applyRun(state, { toolId: 'osv-scanner', raws: parsers.parseOsv(OSV, '/work/demo'), runStamp: 'run-1', now: at(1) });
  findings.applyRun(state, { toolId: 'trivy', raws: parsers.parseTrivy(TRIVY).filter((f) => f.kind === 'dependency'), runStamp: 'run-1', now: at(1) });
  const list = dependencies(state);
  assert.equal(list.length, 1);
  assert.deepEqual(
    { package: list[0].package, version: list[0].version, tools: [...list[0].tools].sort(), cve: list[0].ids.includes('CVE-2022-24999') },
    { package: 'qs', version: '6.5.2', tools: ['osv-scanner', 'trivy'], cve: true },
  );
});

test('#155 Trivy\'s finding of another CVE of the same package stays a finding of its own', () => {
  const state = findings.emptyState();
  findings.applyRun(state, { toolId: 'osv-scanner', raws: parsers.parseOsv(OSV, '/work/demo'), runStamp: 'run-1', now: at(1) });
  findings.applyRun(state, { toolId: 'trivy', raws: parsers.parseTrivy(TRIVY_OTHER), runStamp: 'run-1', now: at(1) });
  const list = dependencies(state);
  assert.equal(list.length, 2);
  const other = list.find((f) => f.ids.includes('CVE-2025-15284'));
  assert.deepEqual(other && other.tools, ['trivy']);
});

test('#155 a Semgrep code finding reported by two runs stays one finding on its file and line', () => {
  const state = findings.emptyState();
  const raws = () => parsers.parseSemgrep(SEMGREP, 'C:\\work\\demo').filter((f) => f.file === 'src/db.py');
  findings.applyRun(state, { toolId: 'semgrep', raws: raws(), runStamp: 'run-1', now: at(1) });
  findings.applyRun(state, { toolId: 'semgrep', raws: raws(), runStamp: 'run-2', now: at(2) });
  const list = findings.view(state, { now: at(2) }).findings.filter((f) => f.kind === 'code');
  assert.equal(list.length, 1);
  assert.deepEqual(
    { file: list[0].file, line: list[0].line, tools: list[0].tools, state: list[0].state },
    { file: 'src/db.py', line: 42, tools: ['semgrep'], state: 'known' },
  );
});
