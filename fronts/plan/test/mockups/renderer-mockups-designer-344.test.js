// #344 Mockups: the designer as a drawer, with its moments, a queue and failures (Plan & Design › Mockups, the
// editor window's page fronts/plan/views/mockups/mockup-editor.js, index.html?window=mockup), written before the
// code. Design frames: craftorio-docs assets/issues/mockups-redesign/Cd (chat open), Ce (drawing), Cf (failed).
// Two seams:
//
// 1. The pure module fronts/plan/views/mockups/mockups-designer.js (UMD like mockup-inspector.js / duo-issue.js:
//    window.MockupsDesigner in the page, module.exports in Node, texts through @craftorio/shared/i18n's t):
//    - drawingText({ version, elapsedMs, usualMs? }) → the drawing moment, `version` the one being drawn:
//        en    "Drawing v3 · 1:05 · usually takes ~2 min"
//        pt-BR "Desenhando a v3 · 1:05 · costuma levar ~2 min"
//      elapsed as m:ss (h:mm:ss from an hour); usual as "~N s" under a minute, else "~N min" (rounded);
//      usualMs unknown (undefined / null / 0): the "usually" part is LEFT OUT ("Drawing v3 · 1:05");
//    - versionChip({ current, drawing?, failed? }) → the chip over the canvas, `current` the version shown:
//        drawing: en "v3 on its way · you are seeing v2" (starts "v3 on its way"), pt-BR starts "v3 a caminho";
//        failed:  en "v3 failed · v2 kept" exactly, pt-BR "v3 falhou · v2 mantida" exactly; neither: '';
//    - failedText({ current, reason? }) → what failed in words: names the version that failed (v<current+1>),
//      the reason when given, and that v<current> stays; never "undefined" without a reason;
//    - createQueue({ send }) → { submit(text), queued(), flush(), busy() }: submit sends at once (send(text),
//      async) unless a send is in flight, then the text waits in queued(); once the turn ends the queue goes in
//      ONE send (its texts joined by a blank line), automatically or on flush() (flush is a no-op when empty or
//      busy).
//
// 2. The real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js), interface pt-BR,
//    designer state fed through api.listMockups' item `designer` ({ runId, startedAt } while a version is
//    drawn, { failed: true, error } after it failed), here on a screen that already has v1 and v2. Contract:
//    - the designer drawer: #mockups-designer-drawer (data-testid mockups-designer-drawer), CLOSED by default;
//      its state is set on the live element at each draw (class `hidden`, like the side panel's renderSide);
//      the bottom bar's "Pedir ao designer" ([data-mockups-designer]) opens it; selecting on the canvas alone
//      does not open it;
//    - the drawer's context: #mockups-designer-context (data-testid mockups-designer-context) names the
//      selected element (its text or kit name);
//    - the drawer's cost, discreet: #mockups-designer-cost (data-testid mockups-designer-cost), the next turn's
//      estimate (chat-edit, $0.03–$0.30) and this mockup's total so far; no cost in the header (mockups-header);
//    - the drawer's moment: #mockups-designer-moment (data-testid mockups-designer-moment): drawingText while
//      drawing ("Desenhando a v3 · …"), failedText after a failure (the reason in words); "costuma levar" only
//      from the chat's measured turns (a request's `at` → the answer's `at`), never an assumed time;
//    - a queued request and Try again send the element selected when the request was made (sendMockupChat's
//      selection); a turn belongs to its screen: another screen shows neither its chip nor "Tentar de novo";
//    - the selection bar: #mockups-selection-bar (data-testid mockups-selection-bar), shown when a canvas element
//      is selected (mockup:select), with Pedir ao designer [data-mockups-selection-ask], Vincular a uma tela
//      [data-mockups-selection-link] and Promover ao kit [data-mockups-selection-promote];
//    - the canvas chip: #mockups-version-chip (data-testid mockups-version-chip, data-mockups-version-chip
//      "incoming" | "failed"): versionChip's text; while drawing the canvas keeps showing the current version
//      (#mockup-canvas src on v2's commit);
//    - a failed version: the next step (#mockups-next-step) is "Tentar de novo";
//    - the versions strip, a bottom drawer: #mockups-versions-strip (data-testid mockups-versions-strip) opened
//      by Versões ([data-mockups-versions]), listing the versions (v2, v1) and the variants; Compare is a mode of
//      it: its button data-testid mockup-compare-open, data-mockup-compare; Compare on keeps the strip
//      open and the button says "Fechar comparação".
// The new module is required inside each test (load()), so this file loads before it exists. Values are
// compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const load = () => require('../../views/mockups/mockups-designer.js');

const SLUG = 'resumo-do-mes';
const TITLE = 'Resumo do mês';
const V2 = '9dd465caaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const V1 = '1b2c3d4bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const HISTORY = [
  { role: 'user', text: 'Desenhe a tela Resumo do mês' },
  { role: 'agent', text: 'v1', costUsd: 0.05 },
  { role: 'user', text: 'Inclua Sem categoria' },
  { role: 'agent', text: 'v2', costUsd: 0.1 },
];
const REASON = 'o pedido cita a situação da meta, mas a spec ainda não diz como ela aparece numa tela';

async function editor({ designer = null, api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: V2, message: 'Sem categoria' }, { commit: V1, message: 'Primeira versão' }],
      readMockupChat: async () => HISTORY,
      readMockupKit: async () => ({ kit: { tokens: [], components: [], checks: {} } }), // #345 a built kit: Freeze needs one
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }, { name: 'ideia-2' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit', ...(designer ? { designer } : {}) }],
      compareMockupVersions: async () => ({ before: {}, after: {}, changed: ['m1'] }),
      ...api,
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  const stage = app.el('#mockup-stage');
  Object.assign(stage, { clientWidth: 740, clientHeight: 900, offsetWidth: 740, offsetHeight: 900, scrollLeft: 0, setPointerCapture() {}, releasePointerCapture() {} });
  await app.boot();
  await app.settle(10);
  const frame = { name: 'canvas window', postMessage() {} };
  app.el('#mockup-canvas').contentWindow = frame;
  const post = async (data) => { app.sandbox.dispatchEvent({ type: 'message', source: frame, data }); await app.settle(5); };
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, post, press };
}

// ---- reading the page (as in renderer-mockups-shell-343.test.js) -------------------------------------------

const rootHtml = (app) => String(app.el('#mockup-editor-root').innerHTML || '');
const allMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => `${String(e.innerHTML || '')}\n${String(e.textContent || '')}`).join('\n');
function sliceEl(html, testid) {
  const at = html.indexOf(`data-testid="${testid}"`);
  if (at < 0) return '';
  const start = html.lastIndexOf('<', at);
  const tag = (/^<([a-zA-Z][\w-]*)/.exec(html.slice(start)) || [])[1];
  if (!tag) return '';
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (!depth) return html.slice(start, m.index + m[0].length);
  }
  return html.slice(start);
}
function liveOf(app, html) {
  const ids = [...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]);
  return ids.map((id) => {
    const el = app.elements.get(`#${id}`);
    return el ? ` ${String(el.innerHTML || '')} ${String(el.textContent || '')} ` : '';
  }).join('');
}
function region(app, testid, id) {
  const live = String(app.elements.get(`#${id}`)?.innerHTML || '');
  return live.trim() ? live : (sliceEl(rootHtml(app), testid) || sliceEl(allMarkup(app), testid));
}
const regionText = (app, testid, id) => { const html = region(app, testid, id); return text(html + liveOf(app, html)); };
const ownText = (app, id) => { const el = app.elements.get(`#${id}`); return el ? text(`${el.innerHTML || ''} ${el.textContent || ''}`) : ''; };
const shown = (app, id, testid) => {
  const el = app.elements.get(`#${id}`);
  return !!el && !el.classList.contains('hidden') && el.hidden !== true && allMarkup(app).includes(`data-testid="${testid}"`);
};
const closed = (app, id) => { const el = app.elements.get(`#${id}`); return !!el && (el.classList.contains('hidden') || el.hidden === true); };
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => {
    const attr = (k) => { const m = new RegExp(`\\s${k}="([^"]*)"`).exec(attrs); return m ? text(m[1]) : null; };
    return { name: text(inner) || attr('aria-label') || attr('title') || '', attrs };
  });
}
const nextStep = (app) => ownText(app, 'mockups-next-step') || text(sliceEl(region(app, 'mockups-bottom-bar', 'mockups-bottom-bar'), 'mockups-next-step'));
const chip = (app) => ownText(app, 'mockups-version-chip') || text(sliceEl(allMarkup(app), 'mockups-version-chip'));
const moment = (app) => ownText(app, 'mockups-designer-moment') || text(sliceEl(allMarkup(app), 'mockups-designer-moment'));
const select = { type: 'mockup:select', mid: 'm7', selector: 'main > div.row', kit: 'CategoryRow', text: 'Alimentação', box: [0, 0, 10, 10], html: '<div class="row">' };
const inLanguage = (t, lang) => { t.after(() => I18n.setLanguage('en')); I18n.setLanguage(lang); };

// ---- the designer drawer --------------------------------------------------------------------------------------

test('#344 the designer drawer is closed by default', async () => {
  const { app } = await editor();
  assert.deepEqual([allMarkup(app).includes('data-testid="mockups-designer-drawer"'), closed(app, 'mockups-designer-drawer')], [true, true]);
});

test('#344 "Pedir ao designer" in the bottom bar opens the designer drawer', async () => {
  const { app, press } = await editor();
  const before = closed(app, 'mockups-designer-drawer');
  await press('mockupsDesigner');
  assert.deepEqual([before, shown(app, 'mockups-designer-drawer', 'mockups-designer-drawer')], [true, true]);
});

test('#344 the drawer shows the cost discreetly (each turn\'s estimate and the total) and the header shows none', async () => {
  const { app, press } = await editor();
  await press('mockupsDesigner');
  const cost = ownText(app, 'mockups-designer-cost') || text(sliceEl(allMarkup(app), 'mockups-designer-cost'));
  const header = regionText(app, 'mockups-header', 'mockups-header');
  assert.deepEqual(
    [/0[.,]03/.test(cost), /0[.,]30/.test(cost), /0[.,]15/.test(cost), /US\$|\$\s?\d/.test(header)],
    [true, true, true, false], `cost: ${cost} | header: ${header}`,
  );
});

// ---- the selection bar ------------------------------------------------------------------------------------------

test('#344 selecting an element shows the selection bar with Pedir ao designer, Vincular a uma tela and Promover ao kit', async () => {
  const { app, post } = await editor();
  await post(select);
  const names = buttons(region(app, 'mockups-selection-bar', 'mockups-selection-bar')).map((b) => b.name).join(' | ');
  assert.deepEqual(
    [shown(app, 'mockups-selection-bar', 'mockups-selection-bar'), ...['Pedir ao designer', 'Vincular a uma tela', 'Promover ao kit'].map((l) => `${l}:${names.includes(l)}`)],
    [true, 'Pedir ao designer:true', 'Vincular a uma tela:true', 'Promover ao kit:true'], names,
  );
});

test('#344 a selection alone leaves the drawer closed; the bar\'s Pedir ao designer opens it with the element as context', async () => {
  const { app, post, press } = await editor();
  await post(select);
  const afterSelect = closed(app, 'mockups-designer-drawer');
  await press('mockupsSelectionAsk');
  const context = ownText(app, 'mockups-designer-context') || text(sliceEl(allMarkup(app), 'mockups-designer-context'));
  assert.deepEqual([afterSelect, shown(app, 'mockups-designer-drawer', 'mockups-designer-drawer'), context.includes('Alimentação')], [true, true, true], context);
});

// ---- drawing: the moment, the chip, the queue ---------------------------------------------------------------------

test('#344 the drawing moment says the version, the elapsed time and how long it usually takes', () => {
  const { drawingText } = load();
  assert.deepEqual(
    [drawingText({ version: 3, elapsedMs: 65000, usualMs: 120000 }), drawingText({ version: 4, elapsedMs: 40000, usualMs: 45000 })],
    ['Drawing v3 · 1:05 · usually takes ~2 min', 'Drawing v4 · 0:40 · usually takes ~45 s'],
  );
});

test('#344 the drawing moment leaves "usually takes" out when the usual time is unknown', () => {
  const { drawingText } = load();
  assert.deepEqual(
    [drawingText({ version: 3, elapsedMs: 65000 }), drawingText({ version: 3, elapsedMs: 65000, usualMs: null }), drawingText({ version: 3, elapsedMs: 65000, usualMs: 0 })],
    ['Drawing v3 · 1:05', 'Drawing v3 · 1:05', 'Drawing v3 · 1:05'],
  );
});

test('#344 the moment and the chips are translated in pt-BR', (t) => {
  const { drawingText, versionChip } = load();
  inLanguage(t, 'pt-BR');
  const drawing = versionChip({ current: 2, drawing: true });
  assert.deepEqual(
    [drawingText({ version: 3, elapsedMs: 65000, usualMs: 120000 }), drawing.startsWith('v3 a caminho'), versionChip({ current: 2, failed: true })],
    ['Desenhando a v3 · 1:05 · costuma levar ~2 min', true, 'v3 falhou · v2 mantida'], drawing,
  );
});

test('#344 while v3 is drawn the canvas keeps v2 under a "v3 on its way" chip and the drawer shows the moment', async () => {
  const { app } = await editor({ designer: { runId: 'r3', startedAt: new Date(Date.now() - 65000).toISOString() } });
  const src = String(app.el('#mockup-canvas').src || '');
  assert.deepEqual(
    [src.includes(V2), chip(app).startsWith('v3 a caminho'), chip(app).includes('v2'), /^Desenhando a v3 · \d+:\d{2}/.test(moment(app))],
    [true, true, true, true], `src: ${src} | chip: ${chip(app)} | moment: ${moment(app)}`,
  );
});

// review of #344: the usual time comes from the chat's measured turns (a request's `at` → the designer's answer
// `at`); with none measured the moment leaves "costuma levar" out instead of assuming one
test('#344 on a screen whose chat has no measured turn the drawing moment leaves "costuma levar" out', async () => {
  const { app } = await editor({ designer: { runId: 'r3', startedAt: new Date(Date.now() - 65000).toISOString() } });
  assert.deepEqual([/^Desenhando a v3 · \d+:\d{2}/.test(moment(app)), moment(app).includes('costuma levar')], [true, false], moment(app));
});

test('#344 on a screen whose chat measured its turns the drawing moment says how long a turn usually takes', async () => {
  const at = (s) => new Date(Date.UTC(2026, 11, 6, 10, 0, s)).toISOString();
  const measured = [
    { role: 'user', text: 'Desenhe a tela Resumo do mês', at: at(0) },
    { role: 'agent', text: 'v1', costUsd: 0.05, at: at(20) },
    { role: 'user', text: 'Inclua Sem categoria', at: at(30) },
    { role: 'agent', text: 'v2', costUsd: 0.1, at: at(50) },
  ];
  const { app } = await editor({
    designer: { runId: 'r3', startedAt: new Date(Date.now() - 65000).toISOString() },
    api: { readMockupChat: async () => measured },
  });
  assert.ok(moment(app).includes('costuma levar ~20 s'), moment(app));
});

test('#344 the version chip: "v3 on its way" while drawing, "v3 failed · v2 kept" after a failure, nothing otherwise', () => {
  const { versionChip } = load();
  const drawing = versionChip({ current: 2, drawing: true });
  assert.deepEqual([drawing.startsWith('v3 on its way'), versionChip({ current: 2, failed: true }), versionChip({ current: 2 })], [true, 'v3 failed · v2 kept', ''], drawing);
});

test('#344 requests made while the designer draws wait in a queue and nothing is sent', async () => {
  const { createQueue } = load();
  const sent = [];
  const q = createQueue({ send: (msg) => { sent.push(String(msg)); return new Promise(() => {}); } });
  q.submit('Barra mais fina');
  q.submit('Inclua Sem categoria');
  q.submit('Título menor');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([sent, [...q.queued()].map(String), q.busy()], [['Barra mais fina'], ['Inclua Sem categoria', 'Título menor'], true]);
});

test('#344 once the turn ends the queued requests go together in one send', async () => {
  const { createQueue } = load();
  const sent = [];
  const turns = [];
  const q = createQueue({ send: (msg) => { sent.push(String(msg)); return new Promise((resolve) => { turns.push(resolve); }); } });
  q.submit('Barra mais fina');
  q.submit('Inclua Sem categoria');
  q.submit('Título menor');
  turns[0]({ commit: 'v3' });
  await new Promise((r) => setImmediate(r));
  if (q.queued().length) await Promise.race([q.flush(), new Promise((r) => setImmediate(r))]);
  await new Promise((r) => setImmediate(r));
  const second = sent[1] || '';
  assert.deepEqual([sent.length, second.includes('Inclua Sem categoria'), second.includes('Título menor'), q.queued().length], [2, true, true, 0], JSON.stringify(sent));
});

// ---- review of #344: the selected element travels with a queued request and with Try again ---------------------
// Through the page: Send in the designer chat (its form's submit, as renderer-mockups-model-194.test.js) and
// api.sendMockupChat(projectId, slug, text, selection, refs, …): `selection` (args[3]) names the selected elements.

async function sendChat(app, message) {
  const input = app.el('[data-testid="agent-chat-input"]');
  for (const fn of app.el('[data-agent-chat-form]').listeners.submit || []) {
    input.value = message;
    fn({ type: 'submit', preventDefault() {}, stopPropagation() {} });
  }
  await app.settle(20);
}
const selectionOf = (call) => JSON.stringify((call || [])[3] ?? null);
const pick = (mid, label) => ({ ...select, mid, text: label });

test('#344 a request queued while the designer draws is sent with the element selected when it was asked', async () => {
  const turns = [];
  const { app, post } = await editor({ api: { sendMockupChat: () => new Promise((resolve) => { turns.push(resolve); }) } });
  await post(pick('m7', 'Alimentação'));
  await sendChat(app, 'Barra mais fina');
  await post(pick('m8', 'Transporte'));
  await sendChat(app, 'Título menor');
  const queuedCalls = app.callsTo('sendMockupChat').length;
  turns[0]?.({ commit: null, problems: [], reply: 'Feito.', costUsd: 0.05 });
  await app.settle(30);
  const calls = app.callsTo('sendMockupChat');
  const second = calls[1] || [];
  assert.deepEqual(
    [queuedCalls, calls.length, String(second[2] || '').includes('Título menor'), selectionOf(second).includes('m8')],
    [1, 2, true, true], `selection sent with the queue: ${selectionOf(second)}`,
  );
});

test('#344 "Tentar de novo" sends the failed request again with the element that was selected', async () => {
  let n = 0;
  const { app, post, press } = await editor({
    api: { sendMockupChat: async () => { n += 1; if (n === 1) throw new Error('o modelo não devolveu html'); return { commit: null, problems: [], reply: 'Feito.', costUsd: 0.05 }; } },
  });
  await post(pick('m7', 'Alimentação'));
  await sendChat(app, 'Barra mais fina');
  const step = nextStep(app);
  await press('mockupRetryTurn');
  await app.settle(20);
  const calls = app.callsTo('sendMockupChat');
  const retry = calls[1] || [];
  assert.deepEqual(
    [step, calls.length, String(retry[2] || ''), selectionOf(retry).includes('m7')],
    ['Tentar de novo', 2, 'Barra mais fina', true], `selection sent again: ${selectionOf(retry)}`,
  );
});

// ---- review of #344: a turn belongs to its screen ------------------------------------------------------------------
// Interact mode with a flow (as renderer-mockup-interact-835.test.js): a click on a linked element loads the next
// screen; the turn in flight or failed on the first screen shows no chip and no "Tentar de novo" on the other.

const FLOW = { name: 'checkout', links: [{ from: { screen: SLUG, mid: 'm1' }, to: 'pagamento' }] };
async function twoScreens(sendMockupChat, extra = {}) {
  const ctx = await editor({
    api: {
      ...extra,
      sendMockupChat,
      listMockupFlows: async () => [{ name: 'checkout' }],
      readMockupFlow: async () => FLOW,
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit' }, { slug: 'pagamento', title: 'Pagamento', components: 'static-kit' }],
    },
  });
  const { app, post } = ctx;
  const goNext = async () => {
    const root = app.el('#mockup-editor-root');
    for (const fn of root.listeners.change || []) await fn({ target: { id: 'mockup-flow-select', value: 'checkout' } });
    await app.settle(5);
    await app.click('#mockup-interact', { dataset: { mockupInteract: '' }, within: ['#mockup-editor-root'] });
    await app.settle(5);
    await post({ type: 'mockup:navigate', mid: 'm1' });
    await app.settle(10);
  };
  const loadedSlugs = () => app.callsTo('listMockupVersions').map((args) => args[1]);
  return { ...ctx, goNext, loadedSlugs };
}

test('#344 another screen opened while a turn is drawn shows no "a caminho" chip', async () => {
  const { app, goNext, loadedSlugs } = await twoScreens(() => new Promise(() => {}));
  await sendChat(app, 'Barra mais fina');
  const before = chip(app);
  await goNext();
  assert.deepEqual(
    [before.startsWith('v3 a caminho'), loadedSlugs().at(-1), chip(app), /^Desenhando/.test(moment(app))],
    [true, 'pagamento', '', false], `before: ${before} | after: ${chip(app)} | moment: ${moment(app)}`,
  );
});

test('#344 another screen opened after a turn failed shows no failed chip and no "Tentar de novo"', async () => {
  const { app, goNext, loadedSlugs } = await twoScreens(async () => { throw new Error('o modelo não devolveu html'); });
  await sendChat(app, 'Barra mais fina');
  const before = [chip(app), nextStep(app)];
  await goNext();
  assert.deepEqual(
    [before, loadedSlugs().at(-1), chip(app), nextStep(app) === 'Tentar de novo'],
    [['v3 falhou · v2 mantida', 'Tentar de novo'], 'pagamento', '', false], `after: ${chip(app)} | next: ${nextStep(app)}`,
  );
});

// ---- a failed version ----------------------------------------------------------------------------------------------

test('#344 a failed v3 says what failed in words and keeps v2: "v3 falhou · v2 mantida"', async () => {
  const { app, press } = await editor({ designer: { runId: 'r3', failed: true, error: REASON } });
  await press('mockupsDesigner');
  const src = String(app.el('#mockup-canvas').src || '');
  assert.deepEqual([chip(app), moment(app).includes(REASON), moment(app).includes('v3'), src.includes(V2)], ['v3 falhou · v2 mantida', true, true, true], `moment: ${moment(app)} | src: ${src}`);
});

test('#344 after a failure the next step is "Tentar de novo"', async () => {
  const { app } = await editor({ designer: { runId: 'r3', failed: true, error: REASON } });
  assert.equal(nextStep(app), 'Tentar de novo');
});

test('#344 failedText names the failed version, the reason and the version kept', () => {
  const { failedText } = load();
  const why = failedText({ current: 2, reason: 'the spec does not say how the goal shows on a screen' });
  const bare = failedText({ current: 2 });
  assert.deepEqual(
    [/\bv3\b/.test(why), why.includes('the spec does not say how the goal shows on a screen'), /\bv2\b/.test(why), /\bv3\b/.test(bare), bare.includes('undefined')],
    [true, true, true, true, false], `${why} | ${bare}`,
  );
});

// ---- the versions strip ----------------------------------------------------------------------------------------------

test('#344 Versões opens a bottom strip with the versions and the variants', async () => {
  const { app, press } = await editor();
  await press('mockupsVersions');
  const strip = regionText(app, 'mockups-versions-strip', 'mockups-versions-strip');
  assert.deepEqual(
    [shown(app, 'mockups-versions-strip', 'mockups-versions-strip'), /\bv2\b/.test(strip), /\bv1\b/.test(strip), strip.includes('ideia-2')],
    [true, true, true, true], strip,
  );
});

test('#344 Compare is a mode of the versions strip: it stays open and the button says "Fechar comparação"', async () => {
  const { app, press } = await editor();
  await press('mockupsVersions');
  const hasButton = region(app, 'mockups-versions-strip', 'mockups-versions-strip').includes('data-testid="mockup-compare-open"');
  await press('mockupCompare');
  const strip = regionText(app, 'mockups-versions-strip', 'mockups-versions-strip');
  assert.deepEqual(
    [hasButton, !app.el('#mockup-compare').classList.contains('hidden'), shown(app, 'mockups-versions-strip', 'mockups-versions-strip'), strip.includes('Fechar comparação')],
    [true, true, true, true], strip,
  );
});

// ---- review round 2: one bottom drawer at a time ---------------------------------------------------------------------

test('#344 opening Versões closes the designer drawer, and Pedir ao designer closes the versions strip', async () => {
  const { app, press } = await editor();
  await press('mockupsDesigner');
  await press('mockupsVersions');
  const afterVersions = [closed(app, 'mockups-designer-drawer'), shown(app, 'mockups-versions-strip', 'mockups-versions-strip')];
  await press('mockupsDesigner');
  const afterAsk = [shown(app, 'mockups-designer-drawer', 'mockups-designer-drawer'), closed(app, 'mockups-versions-strip')];
  assert.deepEqual([afterVersions, afterAsk], [[true, true], [true, true]]);
});

test('#344 the selection bar\'s Vincular a uma tela closes the designer drawer and opens the versions strip', async () => {
  const { app, post, press } = await editor();
  await post(select);
  await press('mockupsSelectionAsk');
  const before = shown(app, 'mockups-designer-drawer', 'mockups-designer-drawer');
  await press('mockupsSelectionLink');
  assert.deepEqual(
    [before, closed(app, 'mockups-designer-drawer'), shown(app, 'mockups-versions-strip', 'mockups-versions-strip')],
    [true, true, true],
  );
});

// ---- review round 2: the 1 s tick only touches the elapsed time --------------------------------------------------
// Through MockupsDesigner.createDrawer(ed, hooks) (the editor's drawer wiring): renderMoment draws the chip, the moment
// and the queue; tickMoment, called by the editor's 1 s timer, updates [data-mockups-moment-text] alone.

function fakeEl() {
  const classes = new Set();
  return {
    innerHTML: '', textContent: '', className: '', attrs: {},
    classList: { toggle: (c, on) => { if (on ?? !classes.has(c)) classes.add(c); else classes.delete(c); }, contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    setAttribute(k, v) { this.attrs[k] = String(v); },
  };
}

test('#344 the 1 s tick updates only the moment\'s elapsed time and leaves the moment and the queue as drawn', () => {
  const { createDrawer } = load();
  const els = { '#mockups-version-chip': fakeEl(), '#mockups-designer-moment': fakeEl(), '#mockups-designer-queue': fakeEl(), '[data-mockups-moment-text]': fakeEl() };
  const ed = { slug: SLUG, versions: [{ commit: V2 }, { commit: V1 }], history: [], refs: [], selection: [], turn: null, designer: { runId: 'r3', startedAt: Date.now() - 5000 } };
  const drawer = createDrawer(ed, { q: (sel) => els[sel] || null, sendChat: async () => ({}), saveRef: async () => 'refs/x.png', loaded: async () => {}, redraw() {}, retryScreen() {}, errText: (e) => String(e?.message || e) });
  drawer.renderMoment();
  els['#mockups-designer-moment'].innerHTML = 'MOMENT AS DRAWN';
  els['#mockups-designer-queue'].innerHTML = 'QUEUE AS DRAWN';
  ed.designer = { runId: 'r3', startedAt: Date.now() - 65000 };
  drawer.tickMoment();
  drawer.renderMoment(); // a redraw with the same state rebuilds nothing either
  assert.deepEqual(
    [els['#mockups-designer-moment'].innerHTML, els['#mockups-designer-queue'].innerHTML, els['[data-mockups-moment-text]'].textContent],
    ['MOMENT AS DRAWN', 'QUEUE AS DRAWN', 'Drawing v3 · 1:05'],
  );
});

// ---- review round 2: a queued request's image stays on its screen ------------------------------------------------
// The image is pasted in the chat box (AgentChat's paste: a FileReader data URL, saved by api.saveMockupRef as a
// ref) and sent with a request queued on the first screen; that screen is left before the queue goes.

test('#344 an image pasted in a request queued on one screen is not sent with a turn on another screen', async () => {
  const turns = [];
  const { app, goNext } = await twoScreens(() => new Promise((resolve) => { turns.push(resolve); }), {
    saveMockupRef: async () => 'refs/referencia.png',
  });
  app.sandbox.FileReader = class { readAsDataURL() { this.result = 'data:image/png;base64,QUFB'; this.onload?.(); } };
  await sendChat(app, 'Barra mais fina');
  const input = app.el('[data-testid="agent-chat-input"]');
  const file = { name: 'referencia.png', type: 'image/png', size: 3 };
  for (const fn of input.listeners.paste || []) fn({ type: 'paste', clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] }, preventDefault() {} });
  await app.settle(5);
  await sendChat(app, 'Use esta imagem');
  const saved = app.callsTo('saveMockupRef').length;
  await goNext();
  turns[0]?.({ commit: null, problems: [], reply: 'Feito.', costUsd: 0.05 });
  await app.settle(30);
  await sendChat(app, 'Título menor');
  const onB = app.callsTo('sendMockupChat').find((c) => c[1] === 'pagamento') || [];
  assert.deepEqual(
    [saved, String(onB[2] || ''), JSON.stringify(onB[4] ?? []).includes('referencia')],
    [1, 'Título menor', false], `refs sent on the other screen: ${JSON.stringify(onB[4] ?? null)}`,
  );
});

// ---- review round 2: the designer knows which queued request is about which element ----------------------------
// Either the combined text carries each request's element in the request's own paragraph, or each element sent
// names its own request (and not the other one).

test('#344 two queued requests about different elements reach the designer telling which is about which', async () => {
  const { createQueue } = load();
  const sent = [];
  const turns = [];
  const q = createQueue({ send: (msg, selection) => { sent.push({ text: String(msg), selection: selection || [] }); return new Promise((resolve) => { turns.push(resolve); }); } });
  q.submit('Primeiro pedido', []);
  q.submit('Barra mais fina', [pick('m7', 'Alimentação')]);
  q.submit('Título menor', [pick('m8', 'Transporte')]);
  turns[0]({ commit: 'v3' });
  await new Promise((r) => setImmediate(r));
  if (q.queued().length) await Promise.race([q.flush(), new Promise((r) => setImmediate(r))]);
  await new Promise((r) => setImmediate(r));
  const combined = sent[1] || { text: '', selection: [] };
  const paragraphs = combined.text.split(/\n{2,}/);
  const tells = (request, other, mid, label) => paragraphs.some((p) => p.includes(request) && !p.includes(other) && (p.includes(label) || p.includes(mid)))
    || combined.selection.some((s) => s && s.mid === mid && JSON.stringify(s).includes(request) && !JSON.stringify(s).includes(other));
  assert.deepEqual(
    [sent.length, tells('Barra mais fina', 'Título menor', 'm7', 'Alimentação'), tells('Título menor', 'Barra mais fina', 'm8', 'Transporte')],
    [2, true, true], JSON.stringify(combined),
  );
});
