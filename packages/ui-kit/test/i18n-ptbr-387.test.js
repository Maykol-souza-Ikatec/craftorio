// #387 acceptance (code first): with the interface in pt-BR the UI kit's own words, money and dates read in
// Portuguese: the PR badge's tooltip (run-badges.js prTooltip: the state and "checked HH:MM"), a chat
// message's meta line (agent-chat.js messageHtml: date, cost, "N tokens"), the Keep awake status
// (keep-awake.js renderKeepAwake: "Not available in the browser client", "On", "Off") and the header
// widget's amounts (usage-widget.js fmtUsd, through I18n.formatCost and the display currency).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');

const plain = (s) => String(s).replace(/\s/g, ' '); // Intl puts a no-break space after the currency symbol

test.afterEach(() => {
  I18n.setLanguage('en');
  I18n.setCurrency(null);
});

test('#387 PR badge tooltip in pt-BR: the state and the time it was checked read in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const { prTooltip } = require('../run-badges');
  const tip = prTooltip({ number: 12, state: 'ready', checkedAt: '2026-12-07T12:00:00Z' });
  assert.match(tip, /^PR #12: pronto para merge/);
  assert.match(tip, /verificado às \d{2}:\d{2}$/);
  assert.doesNotMatch(tip, /checked|ready to merge|AM|PM/);
});

test('#387 PR badge tooltip in English still reads in English', () => {
  I18n.setLanguage('en');
  const { prTooltip } = require('../run-badges');
  const tip = prTooltip({ number: 3, state: 'merged', checkedAt: '2026-12-07T12:00:00Z' });
  assert.match(tip, /^PR #3: merged · checked /);
});

test('#387 chat message in pt-BR: the date, the cost and the token count follow the interface language', () => {
  I18n.setLanguage('pt-BR');
  const { messageHtml } = require('../agent-chat');
  const html = messageHtml({ role: 'assistant', text: 'Pronto.', ts: '2026-12-07T12:00:00Z', costUsd: 1.5, tokens: 12345 }, 'Supervisor');
  assert.match(html, /07\/12\/2026/);
  assert.match(plain(html), /US\$ 1,50/);
  assert.match(html, /12\.345 tokens/);
  assert.doesNotMatch(html, /\$1\.50|12,345/);
});

test('#387 chat message cost uses the display currency (R$ with the typed rate)', () => {
  I18n.setLanguage('pt-BR');
  I18n.setCurrency({ code: 'BRL', rate: 5 });
  const { messageHtml } = require('../agent-chat');
  const html = messageHtml({ role: 'assistant', text: 'ok', costUsd: 1.5 }, 'Supervisor');
  assert.match(plain(html), /R\$ 7,50/);
});

function keepAwakeStatus({ lang, browser, on }) {
  I18n.setLanguage(lang);
  const status = { textContent: '', title: '', className: '' };
  const sandbox = {
    api: { platform: browser ? 'browser' : 'linux', keepAwakeState: async () => null },
    state: { settings: { keepAwake: on } },
    $: () => null,
    document: { querySelectorAll: (sel) => (sel === '[data-keep-awake-status]' ? [status] : []) },
  };
  sandbox.window = sandbox;
  vm.createContext(withI18n(sandbox));
  vm.runInContext(`${fs.readFileSync(path.join(__dirname, '..', 'keep-awake.js'), 'utf8')}\nthis.renderKeepAwake = renderKeepAwake;`, sandbox);
  sandbox.renderKeepAwake();
  return status.textContent;
}

test('#387 Keep awake in pt-BR: "not available", "On" and "Off" read in Portuguese', () => {
  const browser = keepAwakeStatus({ lang: 'pt-BR', browser: true, on: false });
  const on = keepAwakeStatus({ lang: 'pt-BR', browser: false, on: true });
  const off = keepAwakeStatus({ lang: 'pt-BR', browser: false, on: false });
  assert.deepEqual([browser, on, off], ['Indisponível no cliente do navegador', 'Ligado', 'Desligado']);
});

test('#387 Keep awake in English keeps its English words', () => {
  assert.equal(keepAwakeStatus({ lang: 'en', browser: true, on: false }), 'Not available in the browser client');
  assert.equal(keepAwakeStatus({ lang: 'en', browser: false, on: true }), 'On');
});

function widgetFmtUsd() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'usage-widget.js'), 'utf8');
  const line = /const fmtUsd = [^\n]+/.exec(src)?.[0];
  assert.ok(line, 'fmtUsd not found in usage-widget.js: the source moved');
  const sandbox = withI18n({});
  vm.createContext(sandbox);
  vm.runInContext(`${line}\nthis.fmtUsd = fmtUsd;`, sandbox);
  return sandbox.fmtUsd;
}

test('#387 header widget money in pt-BR is drawn by formatCost: "US$ 1.234,50", never "$1,234.50"', () => {
  I18n.setLanguage('pt-BR');
  const fmtUsd = widgetFmtUsd();
  assert.equal(plain(fmtUsd(1234.5)), 'US$ 1.234,50');
  assert.equal(plain(fmtUsd(0)), 'US$ 0,00');
});

test('#387 header widget money follows the display currency and keeps the "≈" of an approximate amount', () => {
  I18n.setLanguage('pt-BR');
  I18n.setCurrency({ code: 'BRL', rate: 5 });
  const fmtUsd = widgetFmtUsd();
  assert.equal(plain(fmtUsd(2, true)), '≈ R$ 10,00');
});
