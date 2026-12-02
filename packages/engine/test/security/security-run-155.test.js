// @ts-check
// #155 (Security tab phase 2): the runners of the phase-2 tools (security-run.js runTool) with the process boundary
// injected (`find(cli)` → { file } or null, `exec(file, args, { cwd })` → { code, stdout, stderr }), answering the
// recorded outputs of ./security-recorded-155.js:
// - Semgrep runs with --json, Trivy with `fs` and `--format json`, zizmor with a JSON format, actionlint with
//   `-format '{{json .}}'` (it ends with 1 when it found something), Electronegativity with its JSON output (on stdout or
//   in the file named after -o): their stdout parsed into raw findings of their tool;
// - a missing CLI throws code 'not_installed';
// - simulated (the E2E mode): recordedRun(<id>, demoOutputs()) and runTool(..., { simulated: true }) give at least one
//   raw finding of each phase-2 tool (security-demo.js records their outputs too).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { demoOutputs } = require('../../domains/security/security-demo');
const run = require('../../domains/security/security-run');
const tools = require('../../domains/security/security-tools');
const { ACTIONLINT, ELECTRONEGATIVITY, SEMGREP, TRIVY, ZIZMOR } = require('./security-recorded-155');

const PHASE_2 = ['semgrep', 'trivy', 'zizmor', 'actionlint', 'electronegativity'];
const EMPTY_TRIVY = { SchemaVersion: 2, ArtifactName: '.', ArtifactType: 'filesystem', Results: [] };

// a project that every phase-2 tool applies to: code, a Dockerfile, a workflow, an electron dependency
function project() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-sec155-run-'));
  const files = {
    'package.json': '{"name":"demo","devDependencies":{"electron":"28.0.0"}}',
    'package-lock.json': '{"name":"demo","lockfileVersion":3,"packages":{}}',
    Dockerfile: 'FROM node:20\n',
    'src/main.js': 'module.exports = 1;\n',
    '.github/workflows/ci.yml': 'on: push\n',
  };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), content);
  }
  return { folder, repo: '' };
}

// the machine as a test answers it: every CLI found, each one's recorded output; `calls` records [cli, args]
function machine() {
  const calls = [];
  const find = async (cli) => ({ file: `/fake/bin/${cli}` });
  const exec = async (file, args, opts = {}) => {
    const cli = path.basename(String(file));
    calls.push([cli, args]);
    const ok = (report, code = 0) => ({ code, stdout: JSON.stringify(report), stderr: '', failed: '' });
    if (cli === 'semgrep') return ok(SEMGREP);
    if (cli === 'trivy') return ok(args.includes('fs') ? TRIVY : EMPTY_TRIVY);
    if (cli === 'zizmor') return ok(ZIZMOR);
    if (cli === 'actionlint') return ok(ACTIONLINT, 1);
    if (cli === 'electronegativity') {
      // its JSON goes to the file named after -o (or --output); also on stdout for a runner that reads it there
      const at = args.findIndex((a) => a === '-o' || a === '--output');
      if (at >= 0 && args[at + 1]) fs.writeFileSync(path.resolve(String(opts.cwd || '.'), args[at + 1]), JSON.stringify(ELECTRONEGATIVITY));
      return ok(ELECTRONEGATIVITY);
    }
    return { code: 127, stdout: '', stderr: `${cli}: not found`, failed: '' };
  };
  return { calls, find, exec };
}

async function runOf(toolId, m = machine()) {
  const p = project();
  try {
    const out = await run.runTool(toolId, { project: p, detected: tools.detect(p), find: m.find, exec: m.exec });
    return { out, calls: m.calls };
  } finally {
    fs.rmSync(p.folder, { recursive: true, force: true });
  }
}
const argsOf = (calls, cli) => calls.filter(([c]) => c === cli).map(([, args]) => args.map(String));

test('#155 Semgrep runs with --json and its results become Semgrep code findings', async () => {
  const { out, calls } = await runOf('semgrep');
  assert.ok(argsOf(calls, 'semgrep').some((args) => args.includes('--json')), JSON.stringify(calls));
  assert.equal(out.raws.length, 3);
  assert.deepEqual([...new Set(out.raws.map((r) => `${r.tool}/${r.kind}`))], ['semgrep/code']);
  assert.deepEqual(out.raws.map((r) => r.line).sort((a, b) => a - b), [3, 7, 42]);
});

test('#155 Trivy runs `fs --format json` and gives the dependency and the misconfiguration of Trivy', async () => {
  const { out, calls } = await runOf('trivy');
  const fsRun = argsOf(calls, 'trivy').find((args) => args.includes('fs'));
  assert.ok(fsRun, JSON.stringify(calls));
  assert.equal(fsRun[fsRun.indexOf('--format') + 1], 'json');
  const dep = out.raws.find((r) => r.kind === 'dependency');
  assert.deepEqual(dep && { tool: dep.tool, package: dep.package, version: dep.version }, { tool: 'trivy', package: 'qs', version: '6.5.2' });
  const misconf = out.raws.find((r) => r.kind === 'code');
  assert.deepEqual(misconf && { tool: misconf.tool, rule: misconf.rule, file: misconf.file }, { tool: 'trivy', rule: 'DS002', file: 'Dockerfile' });
});

test('#155 zizmor runs with a JSON format and gives zizmor code findings', async () => {
  const { out, calls } = await runOf('zizmor');
  assert.ok(argsOf(calls, 'zizmor').some((args) => args.some((a) => /json/.test(a))), JSON.stringify(calls));
  assert.deepEqual(out.raws.map((r) => `${r.tool}:${r.rule}`), ['zizmor:template-injection', 'zizmor:artipacked']);
});

test('#155 actionlint runs with -format \'{{json .}}\'; its exit code 1 (errors found) is a report, not a failure', async () => {
  const { out, calls } = await runOf('actionlint');
  const args = argsOf(calls, 'actionlint')[0] || [];
  assert.equal(args[args.indexOf('-format') + 1], '{{json .}}', JSON.stringify(calls));
  assert.deepEqual(out.raws.map((r) => `${r.tool}:${r.rule}:${r.line}`), ['actionlint:expression:24', 'actionlint:shellcheck:30']);
});

test('#155 Electronegativity runs and gives Electronegativity code findings', async () => {
  const { out, calls } = await runOf('electronegativity');
  assert.ok(argsOf(calls, 'electronegativity').length >= 1, JSON.stringify(calls));
  assert.deepEqual(out.raws.map((r) => `${r.tool}:${r.rule}`), ['electronegativity:NODE_INTEGRATION_JS_CHECK', 'electronegativity:CONTEXT_ISOLATION_JS_CHECK']);
});

test('#155 a missing CLI of a phase-2 tool throws not_installed', async () => {
  for (const id of PHASE_2) {
    const m = { ...machine(), find: async () => null };
    await assert.rejects(runOf(id, m), (err) => err.code === 'not_installed', id);
  }
});

test('#155 the recorded outputs (simulated mode) give findings of each phase-2 tool', () => {
  const rec = demoOutputs();
  for (const id of PHASE_2) {
    const { raws } = run.recordedRun(id, rec);
    assert.ok(raws.length >= 1, `${id}: no recorded finding`);
    assert.deepEqual([...new Set(raws.map((r) => r.tool))], [id]);
  }
});

test('#155 runTool simulated: each phase-2 tool answers its recorded findings without starting a process', async () => {
  const p = project();
  try {
    for (const id of PHASE_2) {
      const exec = async () => { throw new Error(`${id} started a process`); };
      const out = await run.runTool(id, { project: p, detected: tools.detect(p), find: async (cli) => ({ file: cli }), exec, simulated: true });
      assert.equal(out.meta.simulated, true, id);
      assert.ok(out.raws.length >= 1 && out.raws.every((r) => r.tool === id), id);
    }
  } finally {
    fs.rmSync(p.folder, { recursive: true, force: true });
  }
});
