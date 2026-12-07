// #387 acceptance (code first): with the interface in pt-BR the Build front reads in Portuguese:
// - the run chat (views/runchat/run-chat-model.js): "… reached its monthly budget: turn blocked" and a
//   simulated action's note ("[mock] local merge not executed", the engine's message_key);
// - the Supervisor drawer's note (views/supervisor/supervisor.js render: "Simulated (Simulation mode)…",
//   "Conversation cost …");
// - Sessions (views/sessions/sessions.js ago / dayGroup): "now", "Today", and dates in the interface language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const TimeZone = require('@craftorio/shared/time-zone');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { RunChatModel } = require('../views/runchat/run-chat-model');

const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);

test.afterEach(() => {
  I18n.setLanguage('en');
  I18n.setCurrency(null);
});

// ---- run chat -------------------------------------------------------------------------------------
const RUN = 'r-387';
function systemLines(lang, ...events) {
  I18n.setLanguage(lang);
  const model = new RunChatModel();
  let seq = 0;
  const ev = (type, fields) => ({ seq: ++seq, run_id: RUN, ts: '2026-12-07T12:00:00.000Z', type, ...fields });
  model.apply(ev('workflow.started', { workflow: 'w', file: 'w.yaml', inputs: { task: 'x' }, mock: true }));
  for (const [type, fields] of events) model.apply(ev(type, fields));
  return model.items.filter((it) => it.kind === 'system').map((it) => it.text);
}

test('#387 run chat in pt-BR: a blocked monthly budget reads in Portuguese', () => {
  const lines = systemLines('pt-BR', ['budget.exceeded', { provider: 'claude', blocked: true }]);
  assert.equal(lines.includes('claude atingiu o orçamento mensal: turno bloqueado'), true, lines.join('\n'));
  assert.equal(lines.some((l) => /reached its monthly budget/.test(l)), false);
});

test('#387 run chat in English keeps the budget line in English', () => {
  const lines = systemLines('en', ['budget.exceeded', { provider: 'claude', blocked: false }]);
  assert.equal(lines.includes('claude reached its monthly budget (not blocking)'), true, lines.join('\n'));
});

test('#387 run chat in pt-BR: the simulated local merge (engine message_key) reads in Portuguese', () => {
  const lines = systemLines('pt-BR', ['action.executed', {
    command: 'merge', skipped: true, exit_code: 0, output: '[mock] local merge not executed', message_key: 'engine.mock_local_merge',
  }]);
  const line = lines.find((l) => l.startsWith('$ merge')) || '';
  assert.match(line, /merge local não executado/);
  assert.doesNotMatch(line, /local merge not executed/);
});

test('#387 run chat in pt-BR: a simulated command without a message key says "não executado: simulação"', () => {
  const lines = systemLines('pt-BR', ['action.executed', { command: 'npm test', skipped: true, exit_code: 0 }]);
  const line = lines.find((l) => l.startsWith('$ npm test')) || '';
  assert.match(line, /não executado: simulação/);
  assert.doesNotMatch(line, /not executed/);
});

// ---- supervisor drawer note ----------------------------------------------------------------------
function supervisorNote(lang, simulated, cost) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/supervisor/supervisor.js'), 'utf8');
  const line = /const note = [^\n]+/.exec(src)?.[0];
  assert.ok(line, 'the drawer note not found in supervisor.js: the source moved');
  const sandbox = withI18n({ fmtCost: (n) => I18n.formatCost(n), simulated, cost });
  vm.createContext(sandbox);
  vm.runInContext(`${line}\nthis.note = note;`, sandbox);
  return String(sandbox.note).replace(/\s/g, ' ');
}

test('#387 Supervisor drawer in pt-BR: the simulation note and the conversation cost read in Portuguese', () => {
  const note = supervisorNote('pt-BR', true, 0.5);
  assert.match(note, /^Simulado \(modo simulação\)/);
  assert.match(note, /Custo da conversa: US\$ 0,50\./);
  assert.doesNotMatch(note, /Simulated|Conversation cost|no model is called/);
});

test('#387 Supervisor drawer in pt-BR: the subscription note reads in Portuguese', () => {
  const note = supervisorNote('pt-BR', false, 0);
  assert.doesNotMatch(note, /Each message is one call to the model/);
  assert.match(note, /assinatura/);
});

// ---- sessions dates --------------------------------------------------------------------------------
function sessionsHelpers(lang) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/sessions/sessions.js'), 'utf8');
  const ago = /function ago\(iso\) \{[\s\S]*?\n {2}\}/.exec(src)?.[0];
  const dayGroup = /function dayGroup\(iso\) \{[\s\S]*?\n {2}\}/.exec(src)?.[0];
  assert.ok(ago && dayGroup, 'ago / dayGroup not found in sessions.js: the source moved');
  const sandbox = withI18n({ TimeZone: { ...TimeZone, current: () => 'America/Sao_Paulo' }, Date, Number, Math });
  vm.createContext(sandbox);
  vm.runInContext(`${ago}\n${dayGroup}\nthis.ago = ago; this.dayGroup = dayGroup;`, sandbox);
  return { ago: sandbox.ago, dayGroup: sandbox.dayGroup };
}

test('#387 Sessions in pt-BR: "now", "Today" and an older month read in Portuguese', () => {
  const { ago, dayGroup } = sessionsHelpers('pt-BR');
  const now = new Date().toISOString();
  assert.equal(ago(now), 'agora');
  assert.equal(dayGroup(now), 'Hoje');
  assert.equal(dayGroup('2025-01-15T15:00:00Z'), 'janeiro de 2025');
});

test('#387 Sessions in pt-BR: a session older than a week shows its date in Portuguese', () => {
  const { ago } = sessionsHelpers('pt-BR');
  const text = ago('2025-12-07T15:00:00Z');
  assert.match(text, /^7 de dez/);
  assert.doesNotMatch(text, /Dec/);
});

test('#387 Sessions in English keep the English words and dates', () => {
  const { ago, dayGroup } = sessionsHelpers('en');
  assert.equal(dayGroup(new Date().toISOString()), 'Today');
  assert.equal(dayGroup('2025-01-15T15:00:00Z'), 'January 2025');
  assert.equal(ago('2025-12-07T15:00:00Z'), 'Dec 7');
});
