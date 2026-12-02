// #220: the Portuguese-text checks that left the E2E suite shell/language (merged into about 8 tours, one
// launch each) when they do not need a walk through the app. Each test names the E2E scenario it replaces
// and checks the same texts at their source: the pt-BR catalog value of the key the screen shows (it has
// no English left over), or the shared function the screen calls with the interface in Português (Brasil).
// The screens' own renderer tests (e.g. fronts/ai/test/renderer-nightwatch-ptbr-110.test.js) stay as they are.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const SHARED = path.join(ROOT, 'packages', 'shared');
const I18n = require(path.join(SHARED, 'i18n.js'));
const en = require(path.join(SHARED, 'i18n', 'en.json'));
const pt = require(path.join(SHARED, 'i18n', 'pt-BR.json'));

// a catalog value as text (a plural reads its "other" form)
const text = (v) => (v && typeof v === 'object' ? v.other : v);
// the key's pt-BR value is translated: it exists, differs from the English and holds none of `english`
function portuguese(key, english = []) {
  const value = text(pt[key]);
  assert.equal(typeof value, 'string', `${key} has a pt-BR value`);
  assert.notEqual(value, text(en[key]), `${key} is translated`);
  for (const e of english) assert.equal(value.includes(e), false, `${key} reads "${value}", with "${e}" left in English`);
  return value;
}

test('#110 the Night watch screen and its turn-on form read in Portuguese (was "In Português (Brasil), the Night watch screen and its turn-on form show no English")', () => {
  assert.equal(portuguese('nightwatch.night_watch', ['Night watch']), 'Vigília noturna');
  assert.equal(pt['nav.nightwatch'], pt['nightwatch.night_watch'], 'the sidebar entry and the screen title read the same');
  portuguese('nightwatch.permissions_defaults', ['Defaults', 'retry and refresh only']);
  portuguese('nightwatch.perm_retry_label', ['Retry a failed roadmap item']);
  portuguese('nightwatch.perm_skip_label', ['Skip an item']);
  portuguese('nightwatch.perm_refresh_label', ['Refresh issue text']);
  portuguese('nightwatch.never_answer_gate', ['Answer a human gate']);
  portuguese('nightwatch.never_allowed', ['Never allowed']);
  portuguese('nightwatch.limits_keep_workflows', ["Runs keep each workflow's limits"]);
});

test('#110 the Setup\'s install hints for Grok Build and GitLab CLI read in Portuguese (was "In Português (Brasil), the Setup\'s install hints … show no English")', () => {
  const { installHintKey } = require(path.join(ROOT, 'packages', 'engine', 'domains', 'machine', 'install-commands.js'));
  const grok = installHintKey('grok', 'linux');
  const glab = installHintKey('glab', 'linux');
  assert.equal(grok, 'setup.install_text.grok');
  assert.equal(glab, 'setup.install_text.glab');
  portuguese(grok, ['install Grok Build from x.ai', 'which must be on the PATH']);
  portuguese(glab, ['the GitLab CLI', "distribution's package manager"]);
  portuguese('settings.clis.installing', ['Installing']);
});

test('#23 a new workspace\'s Oracle panel offers its suggestions and its Night watch in Portuguese (was "On a new workspace in Português (Brasil), the Oracle\'s panel …")', () => {
  portuguese('oracle.night_watch', ['Night watch']);
  portuguese('oracle.suggest_overnight', ['What happened overnight?']);
  portuguese('oracle.suggest_failed_runs', ['Which runs failed this week, and why?']);
  portuguese('oracle.suggest_tokens', ['Where do my tokens go?']);
  portuguese('oracle.suggest_next', ['What should I work on next?']);
});

test('#23 the wizard\'s review and the project\'s Next steps card read in Portuguese (was "In Português (Brasil), the wizard\'s review and the project\'s Next steps card show no English")', () => {
  assert.equal(portuguese('project_architecture.language_other', ['Other']), 'Outras');
  const city = I18n.t('onboarding.review_city', { files: 12, count: 3 }, 'pt-BR');
  assert.match(city, /bairro/);
  assert.doesNotMatch(city, /zonas|zones/);
  for (const key of ['onboarding.review_idea_help', 'onboarding.next_steps_idea_text', 'onboarding.next_steps_idea_done', 'onboarding.open_inbox']) {
    assert.match(portuguese(key, ['Inbox']), /Caixa de entrada/, `${key} names the Caixa de entrada`);
  }
});

test('#121 the Product Owner\'s plan names its calibration in Portuguese (was "In Português (Brasil), the Product Owner\'s plan names its calibration in Portuguese")', () => {
  assert.equal(portuguese('po.calibration_2', ['Speed-leaning']), 'Mais para Velocidade');
  portuguese('backlog_po.planned_for', ['Planned for']);
});

test('#28 the Backlog\'s platform select and the Product Owner\'s register-issue drawer read in Portuguese (was "In Português (Brasil), the Backlog and the Product Owner\'s drawer for registering an issue show no English")', () => {
  assert.equal(`Bitbucket ${portuguese('backlog.soon', ['soon'])}`, 'Bitbucket (em breve)');
  portuguese('backlog_po.describe_the_issue_in_a_few', ['Describe the issue in a few words']);
  portuguese('backlog_po.empty_issue', ['Describe the issue in a few words', 'Nothing is filed until you click']);
  portuguese('backlog_po.note_simulated', ['Simulated: no model is called', 'nothing is spent']);
  portuguese('backlog_po.note_filing_preview', ['Filing only previews']);
  assert.equal(portuguese('paste_image.paste_an_image', ['Paste an image']), 'Colar uma imagem (Ctrl+V)');
});

test('#41 the Product Owner\'s simulated draft and the Descoberta board read in Portuguese (was "In Português (Brasil), the Product Owner\'s simulated draft and the Descoberta board show no English")', () => {
  portuguese('po.simulated_draft', ['Simulated draft', 'no model was called', 'no code was read', 'Review it below, or tell me what to change']);
  portuguese('backlog_po.wf_default', ['(default)']);
  portuguese('discovery.skips_shape', ['This card skips Shape', 'only bugs and hotfixes take the fast lane']);
  assert.equal(portuguese('discovery.move_anyway', ['Move anyway']), 'Mover assim mesmo');
  portuguese('discovery.grill_me', ['Grill me']);
  portuguese('discovery.needs_grilling_the_bar_is_bar', ['needs grilling', 'the bar is', 'Grill me']);
  portuguese('discovery.at_or_above_the_bar_of', ['at or above the bar of']);
});

test('#70 committing a Descoberta card to the backlog reads in Portuguese (was "In Português (Brasil), committing a Descoberta card to the backlog shows no English")', () => {
  const english = ['Simulation: they only join', 'nothing reaches GitHub or GitLab', "They are filed on the project's repository", 'The card then leaves the board', 'for the Committed list and never comes back'];
  assert.match(portuguese('discovery_commit.where_simulated', english), /quadro/);
  assert.match(portuguese('discovery_commit.where_real', english), /quadro/);
  portuguese('discovery_commit.note_simulated', ['the split by the rules', 'no model was called']);
});

test('#36 a Roadmap card shows its meters, its mode and its stations in Portuguese (was "In Português (Brasil), a Roadmap card shows its meters, its mode and its stations in Portuguese")', () => {
  assert.equal(portuguese('backlog_roadmap.meter_cost', ['Cost']), 'Custo');
  assert.equal(portuguese('backlog_roadmap.meter_time', ['Time']), 'Tempo');
  portuguese('backlog_roadmap.no_estimate_yet', ['no estimate yet']);
  assert.equal(portuguese('workflow_texts.feature_validation_opt_auto', ['Automatic']), 'Automático');
  assert.equal(portuguese('workflow_texts.feature_validation_opt_validated', ['Validated']), 'Validado');
  assert.equal(portuguese('workflow_texts.feature_step_develop', ['Develop']), 'Desenvolver');
});

test('#437 in Português (Brasil) the status pills use short labels (was "In Português (Brasil), the status pills use short labels")', (t) => {
  const { statusLabel } = require(path.join(ROOT, 'packages', 'ui-kit', 'status-pill.js'));
  I18n.setLanguage('pt-BR');
  t.after(() => I18n.setLanguage('en'));
  assert.equal(statusLabel('running'), 'Rodando');
  assert.equal(statusLabel('success'), 'Sucesso');
  assert.equal(statusLabel('succeeded'), 'Sucesso');
  assert.equal(statusLabel('local'), 'Mesclado');
  assert.equal(statusLabel('parked'), 'Parado no gate');
  assert.equal(statusLabel('running', { waiting: true }), 'Esperando você');
});
