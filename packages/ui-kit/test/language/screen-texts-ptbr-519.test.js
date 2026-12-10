// #519: texts a few screens drew in English whatever the interface language: Keep awake's status ("Not available in
// the browser client", the host's "Active: 2 runs, roadmap stage 3/6"), the run list's "Stopped at <step>",
// Sessions' "All / Today / Yesterday / This week", Artifacts' "Expand all", the agent editor's colours, eyes,
// emblems and preview states. Keep awake is run in a vm (its English must stay the host's keepAwakeLabel word for
// word); the others are read from their sources: the English literal is gone and its catalog key reads in pt-BR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const { keepAwakeLabel } = require('../../../../apps/desktop/host/keep-awake');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);
const EN = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', 'en.json'), 'utf8'));
const PT = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', 'pt-BR.json'), 'utf8'));

function keepAwakeSandbox() {
  const sandbox = { api: { platform: 'win32' }, state: { settings: {} }, document: { querySelectorAll: () => [] }, $: () => null, console };
  sandbox.window = sandbox;
  sandbox.I18n = I18n;
  sandbox.t = I18n.t;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'keep-awake-label.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', 'keep-awake.js'), 'utf8'), sandbox);
  return sandbox;
}

const STATES = [
  { enabled: false, holding: false, work: { active: false } },
  { enabled: true, holding: false, work: { active: false } },
  { enabled: true, holding: true, work: { active: true, runs: 2, roadmaps: [{ stage: 3, of: 6 }], queued: 1 } },
  { enabled: true, holding: true, work: { active: true, runs: 1, roadmaps: [{ stage: 3, of: 6, disabled: 1 }], queued: 0 } },
  { enabled: true, holding: false, work: { active: true, runs: 0, roadmaps: [{ stage: 1, of: 2 }, { stage: 2, of: 3 }], queued: 0 } },
];

test.afterEach(() => I18n.setLanguage('en'));

test('#519 English: Keep awake\'s status is the host\'s label word for word', () => {
  const s = keepAwakeSandbox();
  for (const state of STATES) assert.equal(s.keepAwakeText(state), keepAwakeLabel(state));
});

// review: one rule, not two copies: the host and the page both say the status with packages/shared/keep-awake-label.js
test('#519 Keep awake\'s status is one shared rule, the host\'s label in English whatever the interface language', () => {
  for (const file of ['apps/desktop/host/keep-awake.js', 'packages/ui-kit/keep-awake.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(src, /keepAwakeStatus/, `${file} uses the shared rule`);
    assert.doesNotMatch(src, /roadmap stage \$\{|keep_awake\.roadmap_stage/, `${file} has no copy of the rule`);
  }
  I18n.setLanguage('pt-BR');
  assert.deepEqual(STATES.map((state) => keepAwakeLabel(state)), [
    'Off',
    'On: waiting for work',
    'Active: 2 runs, roadmap stage 3/6, 1 queued',
    'Active: 1 run, roadmap stage 3/6 (1 disabled)',
    'On: 2 roadmaps',
  ]);
});

test('#519 pt-BR: Keep awake\'s status reads in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const s = keepAwakeSandbox();
  assert.deepEqual(STATES.map((state) => s.keepAwakeText(state)), [
    'Desligado',
    'Ligado: esperando trabalho',
    'Ativo: 2 execuções, etapa 3/6 do roadmap, 1 na fila',
    'Ativo: 1 execução, etapa 3/6 do roadmap (1 desativada(s))',
    'Ligado: 2 roadmaps',
  ]);
});

// the agent editor shows a built-in agent's description and prompt by its key while the engine's English is the
// key's: the two stay word for word the same
test('#519 the built-in agents\' descriptions and prompts are their catalog keys\' English, with a pt-BR text', () => {
  const agents = require('@craftorio/engine/domains/agents/agents');
  const ids = [agents.SUPERVISOR_ID, agents.PRODUCT_OWNER_ID, agents.ORACLE_ID];
  // the definitions are module constants, read from the source as written (single-quoted, \' escaped)
  const src = fs.readFileSync(path.join(ROOT, 'packages', 'engine', 'domains', 'agents', 'agents.js'), 'utf8');
  for (const id of ids) {
    for (const field of ['description', 'prompt']) {
      const key = `agents.system_${id.replace(/[^a-z0-9]+/gi, '_')}_${field}`;
      assert.ok(EN[key] && PT[key] && PT[key] !== EN[key], `${key} in both catalogs, translated`);
      assert.ok(src.includes(`${field}: '${EN[key].replace(/'/g, "\\'")}'`), `${key} is the engine's ${field}`);
    }
  }
});

// [file, English literals that are gone, catalog keys it reads instead]
const SCREENS = [
  ['packages/ui-kit/keep-awake.js', ["'Not available in the browser client'"], ['keep_awake.not_available_browser', 'keep_awake.on', 'keep_awake.off']],
  ['packages/ui-kit/run-list.js', ['`Stopped at ', '`Also: '], ['run_list.stopped_at_step', 'run_list.also_agents']],
  [pageFileOf('views/sessions/sessions.js'), ["'Today'", "'Yesterday'", "'This week'", "'All'", "'en-US'"], ['sessions.filter_all', 'sessions.group_today', 'sessions.group_yesterday', 'sessions.group_this_week']],
  [pageFileOf('views/artifacts/artifacts.js'), ["'Collapse all'", "'Expand all'"], ['artifacts.collapse_all', 'artifacts.expand_all']],
  [pageFileOf('views/agents/agents.js'), ["'Main color'", "'Thinking'", "'Slits'", "'Panel (no emblem)'", "'What this changes"], ['agents.color_body', 'agents.state_thinking', 'agents.eyes_slits', 'agents.emblem_none', 'agents.effort_hint']],
];

for (const [file, gone, keys] of SCREENS) {
  const rel = path.relative(ROOT, path.resolve(ROOT, file));
  test(`#519 ${rel}: no English literal left, its keys read in pt-BR`, () => {
    const src = fs.readFileSync(path.resolve(ROOT, file), 'utf8');
    for (const s of gone) assert.equal(src.includes(s), false, `${rel} still holds ${s}`);
    for (const k of keys) {
      assert.ok(EN[k] && PT[k], `${k} in both catalogs`);
      if (!['agents.color_visor'].includes(k)) assert.notDeepEqual(PT[k], EN[k], `${k} translated`);
    }
  });
}
