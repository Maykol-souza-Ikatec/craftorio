// #220: the Portuguese-text checks that left the E2E suites build/backlog, build/projects, build/product-owner,
// plan/documents and shell/setup-and-clis when their scenarios merged into journeys walked in English. Each test
// names the E2E scenario it replaces and checks the same texts at their source: the pt-BR catalog value of the
// key the screen shows (translated, no English left over), or the shared function the screen calls.
// The Portuguese tours of shell/language and i18n-ptbr-journeys-220.test.js stay as they are.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const SHARED = path.join(ROOT, 'packages', 'shared');
const I18n = require(path.join(SHARED, 'i18n.js'));
const DocModel = require(path.join(SHARED, 'doc-model.js'));
const en = require(path.join(SHARED, 'i18n', 'en.json'));
const pt = require(path.join(SHARED, 'i18n', 'pt-BR.json'));

const text = (v) => (v && typeof v === 'object' ? v.other : v);
// the key's pt-BR value is translated: it exists, differs from the English and holds none of `english`
function portuguese(key, english = []) {
  const value = text(pt[key]);
  assert.equal(typeof value, 'string', `${key} has a pt-BR value`);
  assert.notEqual(value, text(en[key]), `${key} is translated`);
  for (const e of english) assert.equal(value.includes(e), false, `${key} reads "${value}", with "${e}" left in English`);
  return value;
}

test('#35 #39 the Backlog and the Roadmap of a project with no repository read as a local backlog in Portuguese (was "In Português (Brasil), the Backlog and the Roadmap of a project with no repository …")', () => {
  assert.equal(portuguese('backlog.sync', ['Sync']), 'Sincronizar');
  assert.equal(portuguese('backlog.new_issue', ['New issue']), 'Nova issue…');
  portuguese('backlog.local_backlog_description', ['Local backlog', 'workspace issues']);
  assert.equal(portuguese('backlog_roadmap.no_roadmap_yet', ['No roadmap yet']), 'Nenhum roadmap ainda');
  assert.equal(portuguese('backlog_roadmap.product_owner_proposal'), 'Proposta do Product Owner…');
  // the old "no repository" notice of the Backlog and the Roadmap is gone from the catalog (the Pull requests'
  // empty state keeps its own "não tem repositório remoto")
  const notice = Object.entries(pt).filter(([k, v]) => /^backlog/.test(k) && String(text(v)).includes('não tem repositório'));
  assert.deepEqual(notice, [], 'no Backlog/Roadmap text says the project has no repository');
});

test('#73 a local merge leaves no push status, and that status reads in Portuguese (was "In Português (Brasil), a local merge of a project with no repository leaves no push status on the Backlog")', () => {
  assert.equal(portuguese('backlog.push_status_unknown', ['Push status unknown']), 'Status do push desconhecido');
});

test('#730 a project\'s page tabs read in Portuguese, in order, with no Refactor or Architecture tab (was "In Português (Brasil) a project\'s page has the tabs Resumo, Execuções, …")', () => {
  const tabs = ['summary', 'runs', 'code', 'quality', 'security', 'reports', 'settings'].map((t) => portuguese(`project.tab_${t}`));
  assert.deepEqual(tabs, ['Resumo', 'Execuções', 'Código', 'Qualidade', 'Segurança', 'Relatórios', 'Configurações']);
  assert.equal(pt['project.tab_refactor'], undefined, 'no Refatoração tab');
  assert.equal(pt['project.tab_architecture'], undefined, 'no Arquitetura tab');
  assert.equal(portuguese('project.city', ['City']), 'Cidade');
  assert.equal(portuguese('nav.projects', ['Projects']), 'Projetos');
});

test('#182 an item in a dated folder shows its name without the date and its creation date in Portuguese (was "In Português (Brasil), an item in a dated folder shows its name without the date and its creation date")', () => {
  const id = '2026-11-29-modular-monolith';
  assert.equal(DocModel.itemLabel(id), 'modular-monolith');
  const day = DocModel.itemDate(id);
  assert.equal(day, '2026-11-29');
  // the Documents list's dateText (fronts/plan/views/docs/docs-list.js): the day in the interface's locale, UTC
  const [y, m, d] = day.split('-').map(Number);
  assert.equal(new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { timeZone: 'UTC' }), '29/11/2026');
});

test('#111 Agents & CLIs\' Codex models warning reads in Portuguese (was "In Português (Brasil), Agents & CLIs shows the Codex models warning and still lets Codex be chosen")', () => {
  portuguese('setup.codex_models_fallback');
  const warning = I18n.t('setup.codex_models_fallback', { pairs: 'gpt-6 → gpt-6-luna' }, 'pt-BR').replace(/\bgpt-[\w.-]+/g, '');
  assert.doesNotMatch(warning, /\b(the|this|account|instead|will|offers?|models|available|doesn't|cannot|can't)\b/i);
  assert.equal(portuguese('settings.tabs.agents', ['Agents']), 'Agentes &amp; CLIs');
});

test('#785 the Product Owner\'s drawer offers its suggestions in Portuguese (was "The drawer offers three translated suggestions and \\"+ opções\\" …")', () => {
  assert.equal(portuguese('backlog_po.suggest_analyze_the_backlog'), 'Analisar o backlog e propor runs');
  assert.equal(portuguese('backlog_po.suggest_build_a_roadmap'), 'Montar um roadmap');
  assert.equal(portuguese('backlog.register_an_issue'), 'Registrar uma issue');
  assert.equal(portuguese('backlog_po.suggestions_more'), '+ opções');
  assert.equal(portuguese('backlog_po.suggest_not_together'), 'O que não deve rodar junto?');
  assert.equal(portuguese('backlog_po.suggest_too_big_or_unclear'), 'Quais issues estão grandes ou pouco claras?');
  assert.equal(portuguese('backlog_po.suggest_too_big_for_one_run'), 'Quais issues são grandes demais para um run?');
  assert.equal(portuguese('backlog_po.suggest_organize_into_epics'), 'Organizar as issues abertas em épicos');
});

test('#785 #806 #95 a recommendation\'s decisions, its Edit form and the Roadmap item editor read in Portuguese (was "A backend fork project\'s plan goes to the roadmap … marked \\"do projeto\\"" and "A recommendation shows its decisions grouped, and Editar changes E2E tests …")', () => {
  assert.equal(portuguese('backlog_po.add_to_roadmap'), 'Colocar no roadmap');
  assert.equal(portuguese('backlog_po.decisions_edit'), 'Editar');
  assert.equal(portuguese('backlog_po.decisions_more'), 'Mais');
  assert.equal(portuguese('workflow_inputs.from_project'), 'do projeto');
  assert.equal(portuguese('workflow_inputs.from_item'), 'neste item');
  assert.equal(portuguese('workflow_inputs.from_workflow'), 'do workflow');
  const labels = {
    feature_developer_model_label: 'Modelo do desenvolvedor',
    feature_e2e_tests_label: 'Testes E2E',
    feature_e2e_tests_opt_off: 'Desligado',
    feature_e2e_tests_opt_write: 'Escrever',
    feature_mode_label: 'Modo',
    feature_screenshots_label: 'Capturas de tela',
    feature_screenshots_opt_off: 'Desligado',
    feature_test_command_label: 'Comando de testes',
    feature_test_order_label: 'Ordem dos testes',
    feature_test_order_opt_code_first: 'Código primeiro',
  };
  for (const [key, value] of Object.entries(labels)) assert.equal(portuguese(`workflow_texts.${key}`), value, key);
  assert.equal(pt['workflow_texts.feature_mode_opt_fork'], 'Fork + PR');
});

test('#162 a run over the strategy\'s cap warns in Portuguese and still goes to the roadmap "mesmo assim" (was "A run over the strategy\'s cap shows a Portuguese warning …")', () => {
  const warning = I18n.t('po.group_over_cap', { complexity: 8, max: 6, name: 'Velocidade' }, 'pt-BR');
  assert.match(warning, /^Complexidade 8: acima de 6/);
  for (const e of ['Complexity', 'Split it', 'context limit']) assert.equal(warning.includes(e), false, `"${e}" left in English`);
  assert.equal(portuguese('backlog_po.add_to_roadmap_anyway'), 'Colocar no roadmap mesmo assim');
});
