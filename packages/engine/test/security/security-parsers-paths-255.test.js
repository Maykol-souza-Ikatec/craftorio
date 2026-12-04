// @ts-check
// #255: every code finding of Electronegativity and zizmor names its file, relative to the scanned folder, with
// forward slashes (security-parsers.js), and a finding with no file at all is not packaged by accident with the
// files of the project's root (security-packages.js). Acceptance tests written before the code.
// Assumed contract:
// - parseElectronegativity(report, root): a SARIF artifactLocation.uri as `file://` URI (POSIX, Windows drive,
//   percent-encoded), as a relative URI (with or without "./"), Windows paths in a JSON issue list; and the WSL case:
//   the project's folder seen from Linux (/mnt/c/work/proj) while Electronegativity (a Windows install) names
//   file:///C:/work/proj/... — the parser maps /mnt/<drive>/ to <drive>:/ when comparing;
// - parseZizmor(report, root) (new second argument, as parseSemgrep / parseTrivy / parseElectronegativity): an
//   absolute given_path (POSIX or Windows) relative to root; a relative one as today without "./";
// - suggestPackages: two file-less code findings of different rules are not joined by the folder "./", nor with a
//   finding of a file at the project's root.
const test = require('node:test');
const assert = require('node:assert/strict');
const parsers = require('../../domains/security/security-parsers');
const { suggestPackages } = require('../../domains/security/security-packages');

// an Electronegativity SARIF report with one result per URI
const sarif = (...uris) => ({
  version: '2.1.0',
  runs: [{
    tool: { driver: { name: 'Electronegativity' } },
    results: uris.map((uri, i) => ({ ruleId: `CHECK_${i}`, level: 'warning', message: { text: `check ${i}` }, locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: i + 1 } } }] })),
  }],
});
const filesOf = (raws) => raws.map((f) => f.file);
const nonEmpty = (raws) => raws.forEach((f, i) => assert.ok(f.file, `finding ${i} has a file`));

test('#255 Electronegativity SARIF: a file:/// URI under the scanned folder is relative to it', () => {
  const raws = parsers.parseElectronegativity(sarif('file:///home/u/proj/src/main.js'), '/home/u/proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['src/main.js']);
});

test('#255 Electronegativity SARIF: a relative URI stays relative, without "./"', () => {
  const raws = parsers.parseElectronegativity(sarif('src/preload.js', './src/renderer.js'), '/home/u/proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['src/preload.js', 'src/renderer.js']);
});

test('#255 Electronegativity SARIF: a Windows file:///C:/ URI is relative to a Windows folder', () => {
  const raws = parsers.parseElectronegativity(sarif('file:///C:/work/proj/app/index.js'), 'C:\\work\\proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['app/index.js']);
});

test('#255 Electronegativity SARIF: a percent-encoded URI is decoded', () => {
  const raws = parsers.parseElectronegativity(sarif('file:///home/u/my%20proj/src/a%20b.js'), '/home/u/my proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['src/a b.js']);
});

test('#255 Electronegativity SARIF, WSL: file:///C:/work/proj/... under the folder /mnt/c/work/proj', () => {
  const raws = parsers.parseElectronegativity(sarif('file:///C:/work/proj/app/x.js'), '/mnt/c/work/proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['app/x.js']);
});

test('#255 Electronegativity SARIF 2.0: physicalLocation.fileLocation.uri gives the file, its line kept', () => {
  const report = {
    version: '2.0.0',
    runs: [{ results: [{ ruleId: 'CONTEXT_ISOLATION_JS_CHECK', level: 'error', message: { text: 'Enable contextIsolation' }, locations: [{ physicalLocation: { fileLocation: { uri: 'file:///home/u/proj/src/window.js' }, region: { startLine: 42 } } }] }] }],
  };
  const raws = parsers.parseElectronegativity(report, '/home/u/proj');
  assert.deepEqual(raws.map((f) => `${f.file}:${f.line}`), ['src/window.js:42']);
});

test('#255 Electronegativity JSON issues: Windows paths are relative to the folder, with forward slashes', () => {
  const issues = [{ id: 'NODE_INTEGRATION_JS_CHECK', description: 'x', file: 'C:\\work\\proj\\app\\main.js', location: { line: 4 }, severity: { name: 'HIGH' } }];
  const raws = parsers.parseElectronegativity(issues, 'C:\\work\\proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['app/main.js']);
});

// a zizmor finding on `givenPath`
const zizmor = (givenPath) => ({
  ident: 'excessive-permissions', desc: 'overly broad permissions', url: 'https://docs.zizmor.sh/audits/#excessive-permissions',
  determinations: { confidence: 'High', severity: 'Medium', persona: 'Regular' }, ignored: false,
  locations: [{ symbolic: { key: { Local: { prefix: '.', given_path: givenPath } }, annotation: 'x', kind: 'Primary' }, concrete: { location: { start_point: { row: 4, column: 2 }, end_point: { row: 4, column: 20 } } } }],
});

test('#255 zizmor: an absolute POSIX given_path is relative to the scanned folder', () => {
  const raws = parsers.parseZizmor([zizmor('/home/u/proj/.github/workflows/ci.yml')], '/home/u/proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['.github/workflows/ci.yml']);
});

test('#255 zizmor: an absolute Windows given_path is relative to the scanned folder, with forward slashes', () => {
  const raws = parsers.parseZizmor([zizmor('C:\\work\\proj\\.github\\workflows\\release.yml')], 'C:\\work\\proj');
  nonEmpty(raws);
  assert.deepEqual(filesOf(raws), ['.github/workflows/release.yml']);
});

test('#255 zizmor: a relative given_path stays relative, without "./", with or without the folder', () => {
  assert.deepEqual(filesOf(parsers.parseZizmor([zizmor('./.github/workflows/ci.yml')], '/home/u/proj')), ['.github/workflows/ci.yml']);
  assert.deepEqual(filesOf(parsers.parseZizmor([zizmor('./.github/workflows/ci.yml')])), ['.github/workflows/ci.yml']);
});

test('#255 file-less code findings are not packaged together by the folder "./", nor with a root file', () => {
  const finding = (id, rule, file) => ({ id, kind: 'code', state: 'new', severity: 'medium', rule, file, line: file ? 3 : 0, tools: ['electronegativity'] });
  const findings = [finding('a', 'NODE_INTEGRATION_JS_CHECK', ''), finding('b', 'CONTEXT_ISOLATION_JS_CHECK', ''), finding('c', 'eval-detected', 'index.js')];
  const groups = suggestPackages(findings).filter((p) => p.kind === 'code').map((p) => [...p.findingIds].sort());
  const together = (x, y) => groups.some((ids) => ids.includes(x) && ids.includes(y));
  assert.equal(together('a', 'b'), false, `two file-less findings of different rules apart: ${JSON.stringify(groups)}`);
  assert.equal(together('a', 'c'), false, `a file-less finding apart from the root file: ${JSON.stringify(groups)}`);
  assert.equal(together('b', 'c'), false, `a file-less finding apart from the root file: ${JSON.stringify(groups)}`);
});
