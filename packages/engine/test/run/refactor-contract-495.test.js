// #495: the Refactor workflow by contract kind (`contract` input: keep | move | change), checked without a whole
// run (the whole mock runs, one per kind, are test/slow/refactor-contract-495.slow.test.js; the path-only check
// of `move` is test-paths-move-495.test.js). Acceptance tests written before the code: every workflow and module
// is loaded inside each test.
// Contract assumed by these tests (chosen here, the developer implements it):
// - workflows/refactor.yaml: the input `contract` (string, enum [keep, move, change], default keep, with an
//   `options` label per value); its description and the docs explain the three kinds; a test-writer step (agent
//   test_writer, not pin_behaviour) migrates the callers' tests after the developer, entered only through a
//   transition whose `when` reads the contract; the reviewer's prompt has a checklist per kind.
// - edits_tests (agents and steps) accepts `paths` besides true / false; any other value is refused with
//   `edits_tests must be true, false or "paths".` (the #352 snapshot follows the new wording).
// - packages/engine/engine/refactor-contract.js `refactorContract({ inputs, issues })`: the run's kind: inputs.contract
//   when it is move or change, else the kind of a run issue labelled `refactor:move` / `refactor:change` (labels
//   as strings or { name }), else keep.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const loadWorkflow = (file) => require('../../engine/workflow').loadWorkflow(file);
const loadRefactor = () => loadWorkflow(path.join(root, 'workflows', 'refactor.yaml'));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const KINDS = ['keep', 'move', 'change'];

const targets = (step) => [
  ...(step.transitions || []).flatMap((tr) => [tr.goto, tr.on_error, tr.on_exhausted]),
  step.on_error, step.on_exhausted,
].filter((id) => typeof id === 'string');
function reachable(wf, from) {
  const byId = new Map(wf.steps.map((s) => [s.id, s]));
  const seen = new Set();
  const todo = [...targets(byId.get(from) || {})];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    todo.push(...targets(byId.get(id)));
  }
  return seen;
}
const migrationSteps = (wf) => wf.steps.filter((s) => s.agent === 'test_writer' && s.id !== 'pin_behaviour');

// What loadWorkflow says for a YAML text: null when it loads, else its error message
function errorOf(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-495-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, text);
  try { loadWorkflow(file); return null; } catch (e) { return e.message; }
}
const yamlWith = ({ agent = '', step = '' }) => [
  'agents:', '  dev:', '    provider: mock', ...(agent ? [`    ${agent}`] : []), '  rev:', '    provider: mock',
  'steps:', '  - id: build', '    agent: dev', '    prompt: Build it.', ...(step ? [`    ${step}`] : []),
  '    transitions:', '      - goto: gate',
  '  - id: gate', '    type: human_approval', '    transitions:', '      - when: approved', '        goto: end', '',
].join('\n');

// ---- the `contract` input -----------------------------------------------------------------------------------

test('#495 refactor.yaml: the input `contract` is keep, move or change, keep by default', () => {
  const input = loadRefactor().inputs?.contract;
  assert.deepEqual([input?.type, input?.enum, input?.default], ['string', KINDS, 'keep']);
  assert.deepEqual(Object.keys(input?.options || {}).sort(), [...KINDS].sort());
});

test('#495 the contract input has its labels in English and Portuguese', () => {
  const missing = [];
  for (const lang of ['en', 'pt-BR']) {
    const texts = JSON.parse(read(`packages/shared/i18n/${lang}.json`));
    for (const key of ['label', ...KINDS.map((k) => `opt_${k}`)]) {
      const full = `workflow_texts.refactor_contract_${key}`;
      if (!String(texts[full] || '').trim()) missing.push(`${lang}: ${full}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('#495 the kind is read from the run input, else from an issue labelled refactor:move / refactor:change, else keep', () => {
  const { refactorContract } = require('../../engine/refactor-contract');
  assert.deepEqual(
    [
      refactorContract({ inputs: { contract: 'move' }, issues: [] }),
      refactorContract({ inputs: { contract: 'change' }, issues: [{ labels: ['type:refactor'] }] }),
      refactorContract({ inputs: {}, issues: [{ labels: ['type:refactor', 'refactor:move'] }] }),
      refactorContract({ inputs: { contract: 'keep' }, issues: [{ labels: [{ name: 'area:engine' }, { name: 'refactor:change' }] }] }),
      refactorContract({ inputs: {}, issues: [{ labels: ['type:refactor'] }, 'https://github.com/o/r/issues/2'] }),
      refactorContract({ inputs: {}, issues: [] }),
    ],
    ['move', 'change', 'move', 'change', 'keep', 'keep'],
  );
});

// ---- edits_tests: paths ------------------------------------------------------------------------------------

test('#495 edits_tests accepts `paths` on an agent and on a step', (t) => {
  assert.deepEqual(
    [errorOf(t, yamlWith({ agent: 'edits_tests: paths' })), errorOf(t, yamlWith({ step: 'edits_tests: paths' }))],
    [null, null],
  );
});

test('#495 edits_tests refuses any other word and names the three values', (t) => {
  assert.deepEqual(
    [errorOf(t, yamlWith({ agent: "edits_tests: 'moves'" })), errorOf(t, yamlWith({ step: "edits_tests: 'imports'" }))],
    ['Agent "dev": edits_tests must be true, false or "paths".', 'Step "build": edits_tests must be true, false or "paths".'],
  );
});

// ---- change: the test writer migrates the callers' tests -----------------------------------------------------

test('#495 refactor.yaml: a test-writer step migrates the callers\' tests after the developer, before the suite', () => {
  const wf = loadRefactor();
  const steps = migrationSteps(wf);
  assert.notDeepEqual(steps.map((s) => s.id), [], 'a test_writer step besides pin_behaviour');
  const fromRefactor = reachable(wf, 'refactor');
  const ok = steps.filter((s) => fromRefactor.has(s.id) && reachable(wf, s.id).has('suite'));
  assert.notDeepEqual(ok.map((s) => s.id), [], `refactor → ${steps.map((s) => s.id).join('/')} → suite`);
});

test('#495 refactor.yaml: the test migration runs only for a contract change (every way in reads the contract)', () => {
  const wf = loadRefactor();
  const ids = new Set(migrationSteps(wf).map((s) => s.id));
  const into = wf.steps.flatMap((s) => (s.transitions || []).filter((tr) => ids.has(tr.goto)).map((tr) => ({ from: s.id, when: String(tr.when || '') })));
  assert.notDeepEqual(into, [], 'some step leads to the migration');
  assert.deepEqual(into.filter((tr) => !/\bcontract\b/.test(tr.when) || !/change/.test(tr.when)).map((tr) => tr.from), []);
});

test('#495 refactor.yaml: the reviewer checks the old → new contract map and the pinned tests', () => {
  const review = loadRefactor().steps.find((s) => s.id === 'review');
  const text = String(review?.prompt || '');
  assert.deepEqual(
    [/\bcontract\b/.test(text), /\bmove\b/.test(text), /\bchange\b/.test(text), /\bmap\b/i.test(text)],
    [true, true, true, true],
  );
});

// ---- docs ------------------------------------------------------------------------------------------------------

test('#495 the Refactor workflow\'s description names the three kinds', () => {
  const description = String(loadRefactor().metadata?.description || '');
  assert.deepEqual(KINDS.map((k) => new RegExp(`\\b${k}\\b`, 'i').test(description)), [true, true, true]);
});

test('#495 the agents\' docs explain the kinds and their labels refactor:move / refactor:change', () => {
  const dir = path.join(root, 'docs', 'agents');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.md'));
  const hits = files.filter((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    return text.includes('refactor:move') && text.includes('refactor:change') && /edits_tests: paths/.test(text);
  });
  assert.notDeepEqual(hits, []);
});
