// #519: in pt-BR, Analytics › 24/7 showed the engine's idle hint in English ("Most idle time the app was closed or
// the machine asleep: turn on Keep Awake."): packages/engine/domains/run/occupancy.js builds the sentence and
// fronts/analyser/views/analytics/analytics-occupancy.js draws it as it comes. The hint here is the engine's own
// (idleHint of a window whose idle time is mostly each cause), the tab drawn with the pt-BR catalog, in a vm
// sandbox like renderer-analytics-occupancy-275.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n.js');
const { idleHint } = require('@craftorio/engine/domains/run/occupancy');

const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const FILE = pageFileOf('views/analytics/analytics-occupancy.js');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const idle = (cause) => ({ noWork: 0, blocked: 0, gate: 0, appClosed: 0, other: 0, [cause]: 9, total: 10 });
const side = { hours: 48, activeHours: 4, occupancy: 4 / 48, idleHours: idle('noWork'), issues: 0, costUsd: 0, lines: 0 };
function payload(cause) {
  return {
    empty: false, span: 7, appLog: true, partialSince: null, hint: idleHint(idle(cause)), running: false,
    occupancy: 0.1, activeHours: 4, costUsd: 0, issues: 0, lines: 0, streakMinutes: 0, idleNowMinutes: 30,
    avgConcurrent: 1, peakConcurrent: 1,
    cards: { day: { occupancy: 0.1, activeHours: 2.4, hours: 24 }, week: { occupancy: 0.1, activeHours: 4, hours: 48, longestGap: null }, month: { occupancy: 0.1, activeHours: 4, hours: 48 } },
    days: [], gaps: [], nights: [], calibration: [],
    nightWatch: { nights: 0, inside: side, outside: side },
    cost: { perActiveHour: null, perIssue: null, per100Lines: null },
  };
}

async function hintCardIn(lang, cause) {
  const data = payload(cause);
  assert.ok(data.hint, `the engine gives a hint for ${cause}`);
  const api = new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : async () => data) });
  const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const window = {};
  window.window = window;
  const sandbox = {
    window, console, api, esc, Intl, Date,
    navigator: { language: lang, languages: [lang] },
    fmtUsd: (n) => `$${(Number(n) || 0).toFixed(2)}`, fmtNum: (n) => String(n || 0), fmtDur: (ms) => `${Math.round((ms || 0) / 1000)}s`,
    dateOf: (s) => String(s).slice(0, 16).replace('T', ' '), timeOf: (s) => String(s).slice(11, 16),
    errMsg: (e) => String(e?.message || e), localStorage: storage(), sessionStorage: storage(),
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
    showView: () => {},
  };
  window.document = sandbox.document;
  window.navigator = sandbox.navigator;
  sandbox.I18n = I18n; sandbox.t = I18n.t; window.I18n = I18n; window.t = I18n.t;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), sandbox, { filename: FILE });
  const tab = window.AnalyticsTabs.occupancy;
  await tab.load();
  const body = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, dataset: {} };
  tab.render(body);
  const at = body.innerHTML.indexOf('data-testid="an-occ-hint"');
  assert.ok(at >= 0, 'the hint card is drawn');
  const card = body.innerHTML.slice(body.innerHTML.lastIndexOf('<', at), body.innerHTML.indexOf('</div>', at));
  return { card: card.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(), english: data.hint.text };
}

test.afterEach(() => I18n.setLanguage('en'));

for (const cause of ['appClosed', 'noWork', 'gate']) {
  test(`#519 pt-BR: Analytics 24/7 shows the ${cause} idle hint in Portuguese, not the engine's English sentence`, async () => {
    I18n.setLanguage('pt-BR');
    const { card, english } = await hintCardIn('pt-BR', cause);
    assert.equal(card.includes(english), false, `the card holds the English hint: ${card}`);
    assert.doesNotMatch(card, /Most idle time/, card);
    assert.match(card, /Na maior parte do tempo ocioso/, card);
  });
}

test('#519 English: Analytics 24/7 still shows the engine\'s hint as it is', async () => {
  const { card, english } = await hintCardIn('en', 'appClosed');
  assert.equal(card.includes(english), true, card);
});
