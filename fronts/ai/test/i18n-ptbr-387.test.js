// #387 acceptance (code first): with the interface in pt-BR the AI front reads in Portuguese, and its money
// and dates follow the interface language and the display currency (I18n.formatCost):
// - Usage (views/usage/usage.js): shortDate, the plan's credits and "resets …", the monthly budget meters;
// - Night watch (views/nightwatch/nightwatch.js): times, days, amounts and token counts;
// - Oracle (views/oracle/oracle.js startNightWatch): "Pick an end time in the future."
// The functions are pulled out of the source and run in a vm sandbox (as renderer-usage.test.js does),
// with the real I18n and TimeZone (zone fixed to America/Sao_Paulo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const TimeZone = require('@craftorio/shared/time-zone');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');

const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
const plain = (s) => String(s).replace(/\s/g, ' '); // Intl's no-break spaces
const ZONE = 'America/Sao_Paulo';
const tz = () => ({ ...TimeZone, current: () => ZONE });

test.afterEach(() => {
  I18n.setLanguage('en');
  I18n.setCurrency(null);
});

// ---- Usage -----------------------------------------------------------------------------------------
function usagePieces(lang) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/usage/usage.js'), 'utf8');
  const shortDate = /const shortDate = [^\n]+/.exec(src)?.[0];
  const planBlock = /function planBlock\(p, u\) \{[\s\S]*?\n\}/.exec(src)?.[0];
  const providerCard = /function providerCard\(p, u\) \{[\s\S]*?\n\}/.exec(src)?.[0];
  assert.ok(shortDate && planBlock && providerCard, 'shortDate / planBlock / providerCard not found in usage.js: the source moved');
  const sandbox = withI18n({
    TimeZone: tz(),
    esc: (s) => String(s ?? ''),
    fmtNum: (n) => I18n.formatNumber(n),
    fmtTok: (n) => String(n),
    fmtUsd: (n) => I18n.formatCost(n),
    fmtCostOf: () => '',
    costInTokens: () => false,
    ioTok: () => 0,
    approxTip: () => '',
    meterHtml: (label, pct, used, limit) => `<METER ${label}: ${used} / ${limit}>`,
    meterRaw: (label, pct, detail) => `<METER ${label}: ${detail}>`,
    commandHint: () => '',
    STATUS_TEXT: {},
    state: {},
  });
  vm.createContext(sandbox);
  vm.runInContext(`function orchestratorSplit() { return ''; }\n${shortDate}\n${planBlock}\n${providerCard}\n`
    + 'this.shortDate = shortDate; this.planBlock = planBlock; this.providerCard = providerCard;', sandbox);
  return sandbox;
}

test('#387 Usage in pt-BR: a date reads in Portuguese (month and 24-hour time), not "Dec 7, 12:05 PM"', () => {
  const { shortDate } = usagePieces('pt-BR');
  const text = shortDate('2026-12-07T15:05:00Z');
  assert.match(text, /^7 de dez/);
  assert.match(text, /12:05/);
  assert.doesNotMatch(text, /Dec|PM/);
});

test('#387 Usage in pt-BR: the plan block reads its credits and "resets" in Portuguese', () => {
  const { planBlock } = usagePieces('pt-BR');
  const html = planBlock({ plan: {
    planType: 'max', credits: { unlimited: true }, updatedAt: '2026-12-07T15:05:00Z',
    windows: [{ usedPercent: 40, resetsAt: '2026-12-08T15:05:00Z' }],
  } }, {});
  assert.match(html, /créditos ilimitados/);
  assert.match(html, /renova em 8 de dez/);
  assert.doesNotMatch(html, /unlimited credits|resets|window:/);
});

test('#387 Usage in pt-BR: the monthly budget meters are labelled in Portuguese and their money uses formatCost', () => {
  const { providerCard } = usagePieces('pt-BR');
  const html = plain(providerCard({
    id: 'claude', name: 'Claude Code', installed: true, month: { costUsd: 12.5, tokens: { total: 10 } }, today: {},
    budget: { monthlyUsd: 100, monthlyTokens: 1000 }, usedPctUsd: 0.125, usedPctTokens: 0.01,
  }, {}));
  assert.match(html, /<METER Orçamento mensal de custo: US\$ 12,50 \/ US\$ 100,00>/);
  assert.match(html, /<METER Orçamento mensal de tokens: /);
  assert.doesNotMatch(html, /Monthly USD budget|Monthly token budget/);
});

// ---- Night watch -----------------------------------------------------------------------------------
function nightFormatters(lang) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/nightwatch/nightwatch.js'), 'utf8');
  const head = /const zone = [\s\S]*?\n\s*const num = [^\n]+/.exec(src)?.[0];
  const dollars = /const dollars = [^\n]+/.exec(src)?.[0];
  assert.ok(head && dollars, 'the Night watch formatters (zone … num, dollars) not found in nightwatch.js: the source moved');
  const sandbox = withI18n({ TimeZone: tz() });
  vm.createContext(sandbox);
  vm.runInContext(`${head}\n${dollars}\nthis.f = { hm, day, usd, num, dollars };`, sandbox);
  return sandbox.f;
}

test('#387 Night watch in pt-BR: times are 24-hour and days read in Portuguese', () => {
  const f = nightFormatters('pt-BR');
  assert.equal(f.hm('2026-12-07T15:05:00Z'), '12:05');
  assert.match(f.day('2026-12-07T15:05:00Z'), /^7 de dez/);
});

test('#387 Night watch in pt-BR: amounts and counts follow the interface language and the display currency', () => {
  const f = nightFormatters('pt-BR');
  assert.equal(plain(f.usd(1234.5)), 'US$ 1.234,50');
  assert.equal(f.num(12345), '12.345');
  assert.equal(plain(f.dollars(3)), 'US$ 3');
  I18n.setCurrency({ code: 'BRL', rate: 5 });
  assert.equal(plain(f.usd(2)), 'R$ 10,00');
});

test('#387 Night watch in English keeps "$" amounts and English days', () => {
  const f = nightFormatters('en');
  assert.equal(f.usd(1234.5), '$1,234.50');
  assert.equal(f.day('2026-12-07T15:05:00Z'), 'Dec 7');
});

// Limits tonight (#337) with R$ and a rate that is not whole: the line and the Customize rows
function nightLimits(lang) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/nightwatch/nightwatch.js'), 'utf8');
  const block = /const MULTIPLIERS = [\s\S]*?\n {2}function limitRowsHtml\(day, values, disabled\) \{[\s\S]*?\n {2}\}/.exec(src)?.[0];
  assert.ok(block, 'the Limits tonight block (MULTIPLIERS … limitRowsHtml) not found in nightwatch.js: the source moved');
  const sandbox = withI18n({ esc: (s) => String(s ?? ''), nw: {} });
  sandbox.t = (k, p) => I18n.t(k, p);
  vm.createContext(sandbox);
  vm.runInContext(`${block}\nthis.f = { limitsSummary, limitRowsHtml };`, sandbox);
  return sandbox.f;
}
const DAY_LIMITS = { context: 40e6, cost: 240, duration: 8 * 3600e3, budget: 12.5 };

test('#387 Night watch in pt-BR with R$ 5,43: the limits line converts the amounts and reads no "US$" nor "$"', () => {
  const f = nightLimits('pt-BR');
  I18n.setCurrency({ code: 'BRL', rate: 5.43 });
  const line = plain(f.limitsSummary(DAY_LIMITS, { multiplier: 2 }));
  // cost 480 US$ × 5,43 = 2.606,4 (a whole US$ amount is shown without cents); budget 25 US$ × 5,43 = 135,75
  assert.match(line, /R\$ 2\.606\b/);
  assert.match(line, /R\$ 135,75|R\$ 136\b/);
  assert.doesNotMatch(line, /US\$|(^|[^R])\$/);
});

test('#387 Night watch in pt-BR with R$ 5,43: the Customize rows show the day amounts in R$, the inputs stay in US$', () => {
  const f = nightLimits('pt-BR');
  I18n.setCurrency({ code: 'BRL', rate: 5.43 });
  const html = plain(f.limitRowsHtml(DAY_LIMITS, {}, false));
  const row = (id) => new RegExp(`data-testid="nw-limits-row-${id}"[\\s\\S]*?</div>`).exec(html)?.[0] || '';
  // day cost 240 US$ × 5,43 = 1.303,2; day budget 12,5 US$ × 5,43 = 67,875 → 67,88
  assert.match(row('cost'), /R\$ 1\.303\b/);
  assert.match(row('budget'), /R\$ 67,88/);
  // the input is what the engine records: US$, value unchanged by the rate
  assert.match(row('cost'), /value="240"/);
  assert.match(row('cost'), />US\$</);
});

test('#387 Night watch in English without a rate keeps "$240" and "$12.50"', () => {
  const f = nightLimits('en');
  const line = f.limitsSummary(DAY_LIMITS, { values: { cost: 240, budget: 12.5 } });
  assert.match(line, /\$240\b/);
  assert.match(line, /\$12\.50/);
});

// ---- Oracle: the Night watch form --------------------------------------------------------------------
function startNightWatchError(lang) {
  I18n.setLanguage(lang);
  const src = fs.readFileSync(pageFileOf('views/oracle/oracle.js'), 'utf8');
  const fn = /async function startNightWatch\(\) \{[\s\S]*?\n {2}\}/.exec(src)?.[0];
  assert.ok(fn, 'startNightWatch not found in oracle.js: the source moved');
  const sandbox = withI18n({ TimeZone: tz(), Date, or: { nightForm: { until: '2020-01-01T08:00' } }, render: () => {}, api: {} });
  vm.createContext(sandbox);
  vm.runInContext(`${fn}\nthis.startNightWatch = startNightWatch;`, sandbox);
  return sandbox.startNightWatch().then(() => sandbox.or.nightForm.error);
}

test('#387 Oracle in pt-BR: an end time in the past says so in Portuguese', async () => {
  assert.equal(await startNightWatchError('pt-BR'), 'Escolha um horário de término no futuro.');
});

test('#387 Oracle in English keeps "Pick an end time in the future."', async () => {
  assert.equal(await startNightWatchError('en'), 'Pick an end time in the future.');
});
