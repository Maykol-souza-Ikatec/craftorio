// #309 (acceptance tests, written before the code): the run's context allowance (#147) paused runs at
// the context_limit gate too often. It becomes a guard rail around 200M tokens of context read (only
// against an agent going wild or looping), editable in Settings › Execution (settings.contextGuardRail,
// tokens; unset / 0 / invalid → 200M). What these tests pin (the developer implements it):
//   - WorkflowRun option `contextGuardRail` (tokens; the service passes settings.contextGuardRail).
//   - Every bundled workflow that had a context limit (feature, perf, refactor, release, test-backfill,
//     test) gets exactly 200M at complexity 1, 3 and 8, never below 200M at 13; with the option 300M,
//     feature.yaml gets 300M. A workflow without context keys gets the guard rail too (200M, or the
//     option). A custom workflow with its own context keys keeps its own rule (#147).
//   - The gate at the guard rail: 199M read goes on, 201M pauses at `<step>:context_limit` with
//     Continue / Stop, its message naming 200.0M and saying it is the guard rail.
//   - The Night watch's day reference (night-limits.js dayReference) counts the guard rail: 200M by
//     default, settings.contextGuardRail when set.
//   - The Product Owner's size warning (po-size.js contextLimitOf + sizeGroup, as product-owner.js
//     calls them): a workflow without a context limit is read at the 200M guard rail, not 60M.
// Seams: a WorkflowRun built and not started (as engine-context-allowance-147.test.js), the bundled
// workflow files, night-limits.js dayReference and po-size.js contextLimitOf / sizeGroup.
'use strict';
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { WorkflowRun } = require('../../engine/workflow');
const nightLimits = require('../../domains/night/night-limits');
const poSize = require('../../domains/po/po-size');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0';

const ROOT = path.resolve(__dirname, '../../../..');
const WORKFLOWS = path.join(ROOT, 'workflows');
// the bundled workflows that set a context limit before #309
const BUNDLED = ['feature.yaml', 'perf.yaml', 'refactor.yaml', 'release.yaml', 'test-backfill.yaml', 'test.yaml'];

const NO_CONTEXT = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-guard-rail-309 }
providers:
  claude: { type: claude-code, command: claude, args: ["-p", "--model", "{{ model }}"] }
orchestrator:
  limits:
    max_total_duration: 8h
agents:
  dev: { provider: claude, model: claude-opus-5-5, session: ephemeral }
steps:
  - id: develop
    agent: dev
    prompt: "Implement it."
`;

const SCALED = ({ fixed = null } = {}) => NO_CONTEXT.replace('    max_total_duration: 8h\n', `    max_total_duration: 8h
    context_per_point: 8M
    context_floor: 12M
    context_ceiling: 120M
${fixed ? `    max_total_context: ${fixed}\n` : ''}`);

const issue = (number, complexity) => ({ number, title: `Issue ${number}`, labels: ['enhancement', `complexity:${complexity}`] });

// a bundled workflow's required inputs, filled with a placeholder (an enum's first choice)
function requiredInputs(file) {
  const defs = yaml.load(fs.readFileSync(file, 'utf8')).inputs || {};
  const out = {};
  for (const [k, def] of Object.entries(defs)) {
    if (!def?.required || (def.default != null && def.default !== '')) continue;
    const choices = def.enum || def.options || def.values;
    out[k] = Array.isArray(choices) && choices.length ? (choices[0]?.value ?? choices[0]) : 'placeholder';
  }
  return out;
}

function newRun(t, { text = null, file = null, issues, ...options } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-guard-rail-309-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let wfFile = file;
  if (!wfFile) {
    wfFile = path.join(dir, 'wf.yaml');
    fs.writeFileSync(wfFile, text || NO_CONTEXT);
  }
  const run = new WorkflowRun({ file: wfFile, inputs: file ? requiredInputs(file) : {}, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [], ...(issues ? { issues } : {}), ...options });
  run.orchestrator = { id: 'orchestrator' };
  return run;
}

const allowance = (t, opts) => newRun(t, opts).effectiveLimits().context;
const bundled = (name) => path.join(WORKFLOWS, name);

function used(run, context) {
  run.sessions.clear();
  run.sessions.set('s1', { id: 's1', agent: 'dev', costUsd: 0, tokens: { input: 0, output: 0, cache_read: context, cache_write: 0 } });
}

async function contextAsks(run, answer = 'continue') {
  const asked = [];
  const real = run.requestApproval;
  run.requestApproval = async (g) => { asked.push({ id: g.id, choices: (g.choices || []).map((c) => c.id), message: String(g.message || '') }); return { answer }; };
  try { await run.contextGate('develop'); } finally { run.requestApproval = real; }
  return asked;
}

// ---- the bundled workflows get the guard rail ----------------------------------------------------

for (const name of BUNDLED) {
  test(`#309 ${name}: a run of complexity 1, 3 or 8 gets the 200M guard rail, one of 13 never less`, (t) => {
    for (const c of [1, 3, 8]) {
      assert.equal(allowance(t, { file: bundled(name), issues: [issue(1, c)] }), 200000000, `complexity ${c}`);
    }
    const big = allowance(t, { file: bundled(name), issues: [issue(1, 13)] });
    assert.equal(big >= 200000000, true, `complexity 13: ${big}`);
  });
}

test('#309 the guard rail set to 300M gives a feature.yaml run 300M', (t) => {
  assert.equal(allowance(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)], contextGuardRail: 300000000 }), 300000000);
});

test('#309 a workflow without context keys gets the 200M guard rail', (t) => {
  assert.equal(allowance(t, { text: NO_CONTEXT }), 200000000);
});

test('#309 a workflow without context keys gets the guard rail option when given (300M)', (t) => {
  assert.equal(allowance(t, { text: NO_CONTEXT, contextGuardRail: 300000000 }), 300000000);
});

test('#309 a guard rail of 0 or an invalid value falls back to 200M', (t) => {
  assert.equal(allowance(t, { text: NO_CONTEXT, contextGuardRail: 0 }), 200000000);
  assert.equal(allowance(t, { text: NO_CONTEXT, contextGuardRail: 'lots' }), 200000000);
});

test('#309 a custom workflow with its own context keys keeps its own rule (#147), whatever the guard rail', (t) => {
  assert.equal(allowance(t, { text: SCALED(), issues: [issue(1, 2)] }), 16000000);
  assert.equal(allowance(t, { text: SCALED(), issues: [issue(1, 2)], contextGuardRail: 300000000 }), 16000000);
  assert.equal(allowance(t, { text: SCALED({ fixed: '40M' }), issues: [issue(1, 8)], contextGuardRail: 300000000 }), 40000000);
});

// ---- the gate at the guard rail ------------------------------------------------------------------

test('#309 a feature.yaml run that has read 199M goes on without a gate', async (t) => {
  const run = newRun(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)] });
  used(run, 199000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), []);
});

test('#309 a feature.yaml run that has read 201M pauses at the guard rail with Continue and Stop, saying why', async (t) => {
  const run = newRun(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)] });
  used(run, 201000000);
  const asked = await contextAsks(run);
  assert.deepEqual(asked.map((g) => g.id), ['develop:context_limit']);
  assert.deepEqual(asked[0].choices, ['continue', 'stop']);
  assert.match(asked[0].message, /200\.0M/, 'the gate names the guard rail');
  assert.match(asked[0].message, /guard rail/i, 'the gate says it is the guard rail');
});

test('#309 with the guard rail at 300M a feature.yaml run that has read 250M goes on', async (t) => {
  const run = newRun(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)], contextGuardRail: 300000000 });
  used(run, 250000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), []);
});

// ---- the Night watch's day reference -------------------------------------------------------------

test('#309 the Night watch\'s day reference over the bundled workflows counts the 200M guard rail', () => {
  assert.equal(nightLimits.dayReference(WORKFLOWS, {}).context, 200000000);
});

test('#309 the Night watch\'s day reference follows settings.contextGuardRail (300M)', () => {
  assert.equal(nightLimits.dayReference(WORKFLOWS, { contextGuardRail: 300000000 }).context, 300000000);
});

// ---- the Product Owner's size warning ------------------------------------------------------------

const issues = (n) => [{ number: 1, labels: [`complexity:${n}`] }];

// feature.yaml's entry as service/areas/workflows.js lists it (its context keys, when it has any)
function listedEntry(name) {
  const lim = yaml.load(fs.readFileSync(bundled(name), 'utf8')).orchestrator?.limits || {};
  const keys = ['max_total_context', 'context_per_point', 'context_floor', 'context_ceiling'].filter((k) => lim[k] != null);
  return { file: name, ...Object.fromEntries(keys.map((k) => [k, String(lim[k])])) };
}

test('#309 the Product Owner reads a workflow without a context limit at the 200M guard rail: complexity 11 gets no warning', () => {
  const limit = poSize.contextLimitOf([{ file: 'feature.yaml' }], 'none.yaml');
  assert.deepEqual(poSize.sizeGroup([1], issues(11), [], { contextLimit: limit }).warnings, []);
});

test('#309 the Product Owner\'s warning for a workflow without a context limit names 200M, not 60M', () => {
  const limit = poSize.contextLimitOf([], 'none.yaml');
  const warnings = poSize.sizeGroup([1], issues(100), [], { contextLimit: limit }).warnings;
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /200M/);
  assert.doesNotMatch(warnings[0], /60M/);
});

test('#309 sizeGroup without a context limit uses the 200M guard rail too', () => {
  assert.deepEqual(poSize.sizeGroup([1], issues(11), []).warnings, []);
  const warnings = poSize.sizeGroup([1], issues(100), []).warnings;
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /200M/);
});

test('#309 a feature.yaml group of complexity 11 gets no context warning', () => {
  const workflows = [listedEntry('feature.yaml')];
  const limit = poSize.contextLimitOf(workflows, 'feature.yaml');
  assert.deepEqual(poSize.sizeGroup([1], issues(11), [], { contextLimit: limit }).warnings, []);
});

// ---- review round 2: the gate's card, Settings' guard rail for the PO, the child run ----------------

const I18n = require('@craftorio/shared/i18n');
const { checkGateShape } = require('../../engine/run/gate-shape');

// contextGate with the gate stubbed: → the shape of each gate it asked for
async function contextShapes(run) {
  const shapes = [];
  const real = run.requestApproval;
  run.requestApproval = async (g) => { shapes.push(g.shape || null); return { answer: 'continue' }; };
  try { await run.contextGate('develop'); } finally { run.requestApproval = real; }
  return shapes;
}

test('#309 the guard rail\'s card names the guard rail and recommends nothing', async (t) => {
  const run = newRun(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)] });
  used(run, 201000000);
  const [shape] = await contextShapes(run);
  assert.equal(shape != null, true, 'the gate carries a shape');
  assert.match(String(shape.what), /guard rail/i);
  assert.equal(shape.recommend, null);
  assert.equal(typeof shape.no_recommendation === 'string' && shape.no_recommendation.trim() !== '', true, `no_recommendation: ${shape.no_recommendation}`);
});

test('#309 a workflow with its own context keys keeps recommending Continue at its limit', async (t) => {
  const run = newRun(t, { text: SCALED(), issues: [issue(1, 2)] });
  used(run, 17000000);
  const [shape] = await contextShapes(run);
  assert.doesNotMatch(String(shape.what), /guard rail/i);
  assert.equal(shape.recommend?.option, 'continue');
});

for (const language of ['en', 'pt-BR']) {
  test(`#309 the guard rail's card passes checkGateShape in ${language}`, async (t) => {
    t.after(() => I18n.setLanguage('en'));
    I18n.setLanguage(language);
    const run = newRun(t, { file: bundled('feature.yaml'), issues: [issue(1, 3)] });
    used(run, 201000000);
    const [shape] = await contextShapes(run);
    const problems = checkGateShape(shape, { language }).problems.map((p) => `${p.rule}: ${p.message}`);
    assert.deepEqual(problems, []);
  });
}

test('#309 the Product Owner reads Settings\' guard rail (40M) for a workflow without a context limit', () => {
  const limit = poSize.contextLimitOf([], 'none.yaml', 40000000);
  assert.equal(limit, '40M');
  // complexity 11: no warning at the 200M default, one naming 40M at 40M
  assert.deepEqual(poSize.sizeGroup([1], issues(11), [], { contextLimit: poSize.contextLimitOf([], 'none.yaml') }).warnings, []);
  const warnings = poSize.sizeGroup([1], issues(11), [], { contextLimit: limit }).warnings;
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /40M/);
  assert.deepEqual(poSize.sizeGroup([1], issues(1), [], { contextLimit: limit }).warnings, []);
});

test('#309 the Product Owner reads a guard rail of 0 or an invalid value as 200M', () => {
  assert.equal(poSize.contextLimitOf([], 'none.yaml', 0), '200M');
  assert.equal(poSize.contextLimitOf([], 'none.yaml', 'lots'), '200M');
});

test('#309 a workflow\'s own context keys win over Settings\' guard rail in the Product Owner\'s limit', () => {
  assert.equal(poSize.contextLimitOf([{ file: 'r.yaml', max_total_context: '60M' }], 'r.yaml', 40000000), '60M');
});

test('#309 a child run started by the engine\'s default startChildRun gets the parent\'s guard rail (300M)', async (t) => {
  const parent = newRun(t, { text: NO_CONTEXT, contextGuardRail: 300000000 });
  const childFile = path.join(path.dirname(parent.file), 'child.yaml');
  fs.writeFileSync(childFile, NO_CONTEXT.replace(/name: [^ }]+/, 'name: child-309'));
  let child = null;
  parent.on('child', (c) => { child = c; });
  const started = await parent.startChildRun({ file: 'child.yaml', inputs: {}, parent: { run_id: parent.runId, step_id: 'develop' } });
  try {
    assert.equal(child != null, true, 'the child was emitted');
    assert.equal(child.effectiveLimits().context, 300000000);
  } finally {
    started.stop();
    await Promise.race([started.finished, new Promise((r) => setTimeout(r, 5000))]);
  }
});
