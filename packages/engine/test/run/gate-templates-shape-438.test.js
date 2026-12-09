// #438 (acceptance tests, written before the change): the bundled workflows' human gates follow the fixed
// shape. Every `type: human_approval` step of workflows/*.yaml and fragments/*.yaml (read as YAML, found at
// any depth):
//   - has a non-empty `recommend:` ("<option id>: <why>", a template is fine);
//   - a literal recommend (it does not start with a template tag) names one of the gate's options: a
//     choice id, or approve / reject for an Approve / Reject gate;
//   - in a `choices:` list, the option with id `stop` is always the last one;
//   - its `summary` and `message` templates carry no ✖ or ✔ symbols.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FOLDERS = ['workflows', 'fragments'];

// every human_approval step: { where: '<file>#<id>', step }. A workflow lists its steps with an `id`; a
// fragment keys them by id (`check_failed: { type: human_approval, … }`).
function gates() {
  const found = [];
  const walk = (node, file, key = null) => {
    if (Array.isArray(node)) { node.forEach((n) => walk(n, file)); return; }
    if (!node || typeof node !== 'object') return;
    const id = node.id || key;
    if (node.type === 'human_approval' && id) found.push({ where: `${file}#${id}`, id: String(id), step: node });
    Object.entries(node).forEach(([k, v]) => walk(v, file, k));
  };
  for (const folder of FOLDERS) {
    for (const name of fs.readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith('.yaml')).sort()) {
      const text = fs.readFileSync(path.join(ROOT, folder, name), 'utf8');
      for (const doc of yaml.loadAll(text)) walk(doc, `${folder}/${name}`);
    }
  }
  return found;
}

const optionsOf = (step) => (Array.isArray(step.choices) ? step.choices.map((c) => String(c.id)) : ['approve', 'reject']);

test('#438 the bundled workflows and fragments have human gates to check', () => {
  assert.equal(gates().length >= 60, true, `${gates().length} human_approval steps found`);
});

test('#438 every human gate of the bundled workflows and fragments has a recommend:', () => {
  const missing = gates().filter(({ step }) => !String(step.recommend ?? '').trim()).map((g) => g.where);
  assert.deepEqual(missing, []);
});

test('#438 a literal recommend: names one of its gate\'s options (a choice id, or approve / reject)', () => {
  const wrong = gates()
    .map(({ where, step }) => ({ where, recommend: String(step.recommend ?? '').trim(), options: optionsOf(step) }))
    .filter((g) => g.recommend && !g.recommend.startsWith('{'))
    .map((g) => ({ ...g, id: (/^([A-Za-z_][\w-]*)\s*:/.exec(g.recommend) || [])[1] || null }))
    .filter((g) => !g.id || !g.options.includes(g.id))
    .map((g) => `${g.where}: "${g.recommend.slice(0, 60)}" (options: ${g.options.join(', ')})`);
  assert.deepEqual(wrong, []);
});

test('#438 in every choices: list, the stop option is the last one', () => {
  const wrong = gates().filter(({ step }) => Array.isArray(step.choices))
    .map(({ where, step }) => ({ where, ids: step.choices.map((c) => String(c.id)) }))
    .filter((g) => g.ids.includes('stop') && g.ids.indexOf('stop') !== g.ids.length - 1)
    .map((g) => `${g.where}: ${g.ids.join(', ')}`);
  assert.deepEqual(wrong, []);
});

// the option that moves forward first, the corrective one next (the stuck-step gate: Continue, Retry, Stop)
test('#438 in every choices: list with continue and retry, continue comes before retry', () => {
  const wrong = gates().filter(({ step }) => Array.isArray(step.choices))
    .map(({ where, step }) => ({ where, ids: step.choices.map((c) => String(c.id)) }))
    .filter((g) => g.ids.includes('continue') && g.ids.includes('retry') && g.ids.indexOf('retry') < g.ids.indexOf('continue'))
    .map((g) => `${g.where}: ${g.ids.join(', ')}`);
  assert.deepEqual(wrong, []);
});

// "a template that fails breaks a test": each bundled gate opened in pt-BR (the real requestApproval of
// run/gates.js on a run that is never started, a run's usual inputs and no step output yet) gives a shape that
// passes checkGateShape in pt-BR. A gate whose message needs its steps' outputs gets the minimal ones below
// (STEP_OUTPUTS); a gate that still does not render fails the test (none is skipped).
const STEP_OUTPUTS = {
  'workflows/backlog-refresh.yaml#no_platform_repo': { repository: { output: { findings: ['The repository has no GitHub or GitLab remote.'], message: '' } } },
  // its line 1 carries the developer's summary: agents write in the run's language (Settings › Language)
  'workflows/feature.yaml#developer_check': { develop: { output: { files_changed: ['src/cache.js'], summary: 'Adicionei o cache com validade de 5 minutos.', branch: 'feat/cache' } } },
  'workflows/revert.yaml#revert_blocked': { revert: { output: { conflicts: ['src/cache.js'], pending: [], reverted: [], branch: 'revert-cache' } } },
};

function openedInPtBr(id, step, steps = {}) {
  const I18n = require('@craftorio/shared/i18n');
  const { methods } = require('../../engine/run/gates');
  const run = {
    ...methods,
    pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: { mode: 'remote', base_branch: 'main', ci: 'pr', task: 'Add a cache' }, vars: {}, steps, feedback: [] },
    abort: new AbortController(),
    emitEvent() {}, syncGateClock() {}, setStatus() {}, resolveApproval() {}, stop() {},
    displayNames: () => ({ agents: {} }),
  };
  I18n.setLanguage('pt-BR');
  try {
    // a fragment keys its steps by id: the id goes on the step, as the engine expands it
    run.requestApproval({ ...step, id, timeout: undefined }).catch(() => {});
    return { gate: JSON.parse(JSON.stringify(run.pendingGates()[0] || null)), error: null };
  } catch (e) {
    return { gate: null, error: String(e.message).split('\n').join(' ').slice(0, 120) };
  } finally {
    I18n.setLanguage('en');
  }
}

test('#438 every bundled human gate, rendered in pt-BR, passes checkGateShape in pt-BR', () => {
  const { checkGateShape } = require('../../engine/run/gate-shape.js');
  const opened = gates().map(({ where, id, step }) => ({ where, ...openedInPtBr(id, step, STEP_OUTPUTS[where]) }));
  const notRendered = opened.filter((o) => !o.gate?.shape).map((o) => `${o.where}: ${o.error || 'no gate opened'}`);
  assert.deepEqual(notRendered, []);
  const wrong = opened.filter((o) => o.gate?.shape)
    .map(({ where, gate }) => ({ where, problems: checkGateShape(gate.shape, { language: 'pt-BR' }).problems }))
    .filter((o) => o.problems.length)
    .map((o) => `${o.where}: ${o.problems.map((p) => p.rule).join(', ')}`);
  assert.deepEqual(wrong, []);
});

test('#438 no human gate\'s summary or message carries the ✖ or ✔ symbols', () => {
  const wrong = gates().flatMap(({ where, step }) => ['summary', 'message']
    .filter((field) => /[✖✔]/.test(String(step[field] ?? '')))
    .map((field) => `${where} (${field})`));
  assert.deepEqual(wrong, []);
});
