// #345 the UI kit inside the Mockups editor (Plan & Design › Mockups, the editor window's page
// fronts/plan/views/mockups/mockup-editor.js, index.html?window=mockup), written before the code, after the frozen
// frames craftorio-docs assets/issues/mockups-redesign/Ci.dc.html (a project without a kit) and Cj.dc.html (the
// Kit drawer). The UI kit is a prerequisite to FREEZE, not to open or draw. The real page in the renderer harness
// (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api, the interface in pt-BR. The contract this
// file sets (the developer adds these names):
// - the editor reads the project's kit with api.readMockupKit(projectId) (mockups:kit, null before it is built)
//   and the screen's markup with api.readMockupScreen(projectId, slug) (mockups:screen);
// - no kit: the canvas shows the empty state (#mockups-kit-empty, data-testid mockups-kit-empty) "Este projeto
//   ainda não tem um UI kit"; the one filled next step (#mockups-next-step) is "Gerar o UI kit do projeto"
//   (api.buildMockupKit(projectId)); a secondary, not filled, "Desenhar um rascunho sem kit" (data-mockups-kit-sketch);
// - while the kit builds: "Gerando o UI kit do projeto", the elapsed time ("N s"), the usual duration
//   ("costuma levar ~N min") and the three moments "Lendo o código", "Montando os componentes", "Verificando lint
//   e axe"; the engine's pushed event mockups:kit-progress (api.onMockupKitProgress(fn), payload
//   { projectId, moment: 'reading-code' | 'components' | 'checks', startedAt }) marks the current moment with
//   aria-current="step";
// - a draft without a kit: the canvas chip (#mockups-version-chip, or #mockups-draft-chip) says "Rascunho · sem
//   kit"; the next step stays "Gerar o UI kit do projeto", never Revisar / Congelar, and the bar (its text or the
//   next step's title) says "gere o UI kit antes de congelar"; any Congelar control is disabled with that reason;
// - the Kit drawer (#mockups-kit-drawer, data-testid mockups-kit-drawer, opened by the bottom bar's Kit,
//   data-mockups-kit) "UI kit neste mockup": "Usados neste mockup · N componentes do kit" with one row per kit
//   component the markup uses (elements data-kit="<slug>", the slug of MockupModel.kitCatalogue: Button/primary
//   → button-primary) and its count ("3 usos", "1 uso"); "Novos neste mockup · N" with the data-kit slugs the kit
//   does not have, each with "Promover ao kit" (an icon); a row is a button data-mockups-kit-component="<slug>"
//   whose click posts { type: 'mockup:highlight', mids } to the canvas (the inspector's existing outline, #835)
//   with the data-mid of each use;
// - the health pill's details (data-testid mockups-health-details) carry the kit build's checks
//   (readMockupKit().kit.checks = { lint: { problems }, axe: { violations }, storybook: { available } }); a
//   missing value is unknown ("desconhecido" / "sem dados" / "não verificado"), never a pass ("limpo").
// Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'resumo-do-mes';
const TITLE = 'Resumo do mês';
const COMMIT = 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const STAGE = { width: 1100, height: 760 };
// the screen: three kit buttons, one kit card, one element the kit does not have (bar-chart)
const MARKUP = '<!doctype html><html><head></head><body><main data-mid="m1">'
  + '<button class="btn" data-kit="button-primary" data-mid="m2">A</button>'
  + '<button class="btn" data-kit="button-primary" data-mid="m3">B</button>'
  + '<button class="btn" data-kit="button-primary" data-mid="m4">C</button>'
  + '<section class="post-card" data-kit="card-post" data-mid="m5"><h3 data-mid="m6">T</h3></section>'
  + '<figure class="bars" data-kit="bar-chart" data-mid="m7"></figure>'
  + '</main></body></html>';
const kitWith = (checks) => ({
  tokensCss: ':root { --amber: #f5b041; }\n',
  componentsCss: '.btn { background: var(--amber); }\n',
  kit: {
    tokens: [],
    components: [
      { name: 'Button/primary', class: 'btn', html: '<a class="btn">x</a>' },
      { name: 'Card/post', class: 'post-card', html: '<a class="post-card">x</a>' },
      { name: 'Layout/page', class: 'top', html: '<header class="top">x</header>' },
    ],
    inferences: [],
    ...(checks === undefined ? {} : { checks }),
  },
});
const KIT = kitWith({ lint: { problems: 0 }, axe: { violations: 2 }, storybook: { available: false } });

// review of round 1: a screen of a project without a kit that already has a version (v1) is a DRAFT (its canvas
// shown, the chip "Rascunho · sem kit", as the E2E scenario of the draft); the empty state covers a screen with no
// version yet. `versions` picks which one a test opens.
const V1 = [{ commit: COMMIT, message: 'First draft' }];
async function editor({ kit = null, api = {}, versions = kit ? V1 : [] } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => versions.map((v) => ({ ...v })),
      readMockupChat: async () => [],
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit' }],
      readMockupKit: async () => (kit ? JSON.parse(JSON.stringify(kit)) : null),
      readMockupScreen: async () => MARKUP,
      reviewMockupScreen: async () => ({ findings: [], costUsd: 0, model: 'simulated' }),
      // the build stays running: the building state is what is read
      buildMockupKit: () => new Promise(() => {}),
      ...api,
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  const stage = app.el('#mockup-stage');
  Object.assign(stage, { clientWidth: STAGE.width, clientHeight: STAGE.height, offsetWidth: STAGE.width, offsetHeight: STAGE.height, scrollLeft: 0, setPointerCapture() {}, releasePointerCapture() {} });
  stage.getBoundingClientRect = () => ({ top: 0, left: 0, x: 0, y: 0, width: STAGE.width, height: STAGE.height, right: STAGE.width, bottom: STAGE.height });
  await app.boot();
  await app.settle(10);
  // what the editor posts to the canvas (the inspector inside it outlines on mockup:highlight)
  const posted = [];
  app.el('#mockup-canvas').contentWindow = { name: 'canvas window', postMessage: (data) => posted.push(JSON.parse(JSON.stringify(data))) };
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, press, posted };
}

// ---- reading the page ---------------------------------------------------------------------------

const rootHtml = (app) => String(app.el('#mockup-editor-root').innerHTML || '');
const allMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => `${String(e.innerHTML || '')}\n${String(e.textContent || '')}`).join('\n');
// the element marked data-testid="<testid>" in `html`, its tags balanced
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
// what the elements named by id inside `html` hold now
function liveOf(app, html) {
  const ids = [...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]);
  return ids.map((id) => {
    const el = app.elements.get(`#${id}`);
    return el ? ` ${String(el.innerHTML || '')} ${String(el.textContent || '')} ` : '';
  }).join('');
}
// a region: its live innerHTML when the editor redraws it, else its markup in the root (or anywhere)
function region(app, testid, id) {
  const live = String(app.elements.get(`#${id}`)?.innerHTML || '');
  return live.trim() ? live : (sliceEl(rootHtml(app), testid) || sliceEl(allMarkup(app), testid));
}
const regionHtml = (app, testid, id) => { const html = region(app, testid, id); return html + liveOf(app, html); };
const regionText = (app, testid, id) => text(regionHtml(app, testid, id));
const ownText = (app, id) => { const el = app.elements.get(`#${id}`); return el ? text(`${el.innerHTML || ''} ${el.textContent || ''}`) : ''; };
const hidden = (app, id) => { const el = app.elements.get(`#${id}`); return !el || el.classList.contains('hidden') || el.hidden === true; };
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([whole, attrs, inner]) => {
    const attr = (k) => { const m = new RegExp(`\\s${k}="([^"]*)"`).exec(attrs); return m ? text(m[1]) : null; };
    return {
      html: whole,
      attrs,
      name: text(inner) || attr('aria-label') || attr('title') || '',
      title: attr('title') || '',
      aria: attr('aria-label') || '',
      testid: attr('data-testid') || '',
      cls: attr('class') || '',
      disabled: /\sdisabled(\s|=|$)/.test(attrs) || attr('aria-disabled') === 'true',
      svg: /<svg\b/.test(inner),
    };
  });
}
const nextStep = (app) => ownText(app, 'mockups-next-step') || text(sliceEl(region(app, 'mockups-bottom-bar', 'mockups-bottom-bar'), 'mockups-next-step'));
// the page without its modal dialogs (their submit buttons are filled too)
function pageWithoutDialogs(app) {
  const html = `${rootHtml(app)}\n${regionHtml(app, 'mockups-kit-empty', 'mockups-kit-empty')}`;
  const dialogs = [...html.matchAll(/data-testid="(mockup-[\w-]*dialog)"/g)].map((m) => sliceEl(html, m[1]));
  return dialogs.reduce((h, d) => h.replace(d, ''), html);
}
const KIT_PROGRESS = (app) => app.apiHandlers.onMockupKitProgress || [];

// ---- a project without a kit ----------------------------------------------------------------------

test('#345 without a kit the canvas says the project has no UI kit and the one filled next step is "Gerar o UI kit do projeto"', async () => {
  const { app } = await editor();
  const empty = regionText(app, 'mockups-kit-empty', 'mockups-kit-empty');
  const filled = buttons(pageWithoutDialogs(app)).filter((b) => /\bprimary\b/.test(b.cls));
  assert.deepEqual([empty.includes('Este projeto ainda não tem um UI kit'), nextStep(app), filled.length, filled[0]?.testid],
    [true, 'Gerar o UI kit do projeto', 1, 'mockups-next-step'], empty);
});

test('#345 without a kit the empty state offers the secondary "Desenhar um rascunho sem kit", with an icon, not filled', async () => {
  const { app } = await editor();
  const sketch = buttons(regionHtml(app, 'mockups-kit-empty', 'mockups-kit-empty')).find((b) => b.name.includes('Desenhar um rascunho sem kit'));
  assert.deepEqual([!!sketch, !!sketch?.svg, /\bprimary\b/.test(sketch?.cls || ''), /data-mockups-kit-sketch\b/.test(sketch?.attrs || '')], [true, true, false, true], sketch?.html);
});

test('#345 "Gerar o UI kit do projeto" builds the kit and shows its three moments in order', async () => {
  const { app, press } = await editor();
  await press('mockupsNextStep');
  const shown = regionText(app, 'mockups-kit-empty', 'mockups-kit-empty');
  const at = ['Lendo o código', 'Montando os componentes', 'Verificando lint e axe'].map((m) => shown.indexOf(m));
  assert.deepEqual([app.callsTo('buildMockupKit').map((a) => a[0]), at.every((i) => i >= 0), at[0] < at[1] && at[1] < at[2]], [['p1'], true, true], shown);
});

test('#345 while the kit builds the canvas shows the elapsed time and the usual duration', async () => {
  const { app, press } = await editor();
  await press('mockupsNextStep');
  const shown = regionText(app, 'mockups-kit-empty', 'mockups-kit-empty');
  assert.deepEqual([shown.includes('Gerando o UI kit do projeto'), /\b\d+\s*s\b/.test(shown), /costuma levar ~\s*\d+\s*min/.test(shown)], [true, true, true], shown);
});

test('#345 the engine\'s kit-progress event marks the current moment of the build', async () => {
  const { app, press } = await editor();
  await press('mockupsNextStep');
  const startedAt = new Date().toISOString();
  for (const fn of KIT_PROGRESS(app)) fn({ projectId: 'p1', moment: 'components', startedAt });
  await app.settle(5);
  const html = regionHtml(app, 'mockups-kit-empty', 'mockups-kit-empty');
  const current = [...html.matchAll(/<(\w+)\b[^>]*aria-current="step"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => text(m[2]));
  assert.deepEqual([KIT_PROGRESS(app).length > 0, current], [true, ['Montando os componentes']], html);
});

// frame Ci: while the kit builds the bottom bar holds no next step, only the hint with the elapsed time and the usual
// duration (its tick runs on setInterval, a no-op in the harness: not checked here)
test('#345 while the kit builds the bar hides the next step and its hint says "Gerando o UI kit · <elapsed> · costuma levar ~N min"', async () => {
  const { app, press } = await editor();
  const before = hidden(app, 'mockups-next-step');
  await press('mockupsNextStep');
  const hint = ownText(app, 'mockups-next-hint');
  assert.deepEqual([before, hidden(app, 'mockups-next-step'), /^Gerando o UI kit · \S*\d\S*(?: \d+\s*s)? · costuma levar ~\s*\d+\s*min$/.test(hint)],
    [false, true, true], hint);
});

test('#345 without a kit the empty state shows the kit build\'s estimate before "Gerar o UI kit do projeto" (D15)', async () => {
  const { app } = await editor();
  const shown = regionText(app, 'mockups-kit-empty', 'mockups-kit-empty');
  // MockupModel's build-kit estimate: $1.50 to $4.00
  assert.deepEqual([/1[.,]50/.test(shown), /4[.,]00/.test(shown), app.callsTo('buildMockupKit').length], [true, true, 0], shown);
});

// review of round 2: while the designer draws the screen's first version (or after it failed), its loader / failure
// holds the canvas; the no-kit card never covers it
for (const [state, designer, testid] of [
  ['drawing', { runId: 'r-345', startedAt: new Date().toISOString() }, 'mockup-designer-loader'],
  ['failed', { failed: true, error: 'boom' }, 'mockup-designer-failed'],
]) {
  test(`#345 without a kit or a version, a designer ${state} the first version shows its own card, not the no-kit card`, async () => {
    const { app } = await editor({ api: { listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit', designer: { ...designer } }] } });
    const box = String(app.el('#mockup-designer').innerHTML || '');
    assert.deepEqual([hidden(app, 'mockups-kit-empty'), hidden(app, 'mockup-designer'), box.includes(`data-testid="${testid}"`)], [true, false, true], box);
  });
}

// frame Ci: toolsOff / toolsWhy — the bottom bar's Pedir ao designer, Versões and Mais wait for the kit or a draft
const TOOLS = ['mockups-designer-btn', 'mockups-versions-btn', 'mockups-more-btn'];
const toolState = (app) => TOOLS.map((id) => {
  const el = app.el(`#${id}`);
  return [id, !!el && el.disabled === true, /Gere o UI kit ou comece um rascunho primeiro/i.test(String(el?.title || ''))];
});

test('#345 without a kit and before a draft the bar\'s Pedir ao designer, Versões and Mais are disabled and say why', async () => {
  const { app } = await editor();
  assert.deepEqual(toolState(app), TOOLS.map((id) => [id, true, true]));
});

test('#345 choosing "Desenhar um rascunho sem kit" enables the bar\'s Pedir ao designer, Versões and Mais', async () => {
  const { app, press } = await editor();
  await press('mockupsKitSketch');
  assert.deepEqual(toolState(app).map(([id, off]) => [id, off]), TOOLS.map((id) => [id, false]));
});

// ---- a draft without a kit -------------------------------------------------------------------------

test('#345 a screen that already has v1 in a project without a kit opens as a draft: canvas uncovered, chip "Rascunho · sem kit"', async () => {
  const { app } = await editor({ versions: V1 });
  const chips = ['mockups-version-chip', 'mockups-draft-chip'].filter((id) => !hidden(app, id)).map((id) => ownText(app, id));
  assert.deepEqual([hidden(app, 'mockups-kit-empty'), chips.some((c) => c.includes('Rascunho · sem kit')), nextStep(app)],
    [true, true, 'Gerar o UI kit do projeto'], JSON.stringify(chips));
});

test('#345 a draft without a kit shows the chip "Rascunho · sem kit" on the canvas', async () => {
  const { app, press } = await editor();
  await press('mockupsKitSketch');
  const chips = ['mockups-version-chip', 'mockups-draft-chip'].filter((id) => !hidden(app, id)).map((id) => ownText(app, id));
  assert.equal(chips.some((c) => c.includes('Rascunho · sem kit')), true, JSON.stringify(chips));
});

test('#345 in a draft without a kit freezing never becomes the next step: it stays "Gerar o UI kit do projeto"', async () => {
  const { app, press } = await editor();
  await press('mockupsKitSketch');
  assert.equal(nextStep(app), 'Gerar o UI kit do projeto');
});

test('#345 in a draft without a kit the bar says "gere o UI kit antes de congelar" and every Congelar is disabled with that reason', async () => {
  const { app, press } = await editor();
  await press('mockupsKitSketch');
  const step = app.el('#mockups-next-step');
  const bar = `${regionText(app, 'mockups-bottom-bar', 'mockups-bottom-bar')} ${String(step.title || '')} ${String(step.getAttribute?.('aria-description') || '')}`;
  // the next step itself is test 7's; here every other Congelar the page draws (the versions strip, a menu)
  const freezes = buttons(allMarkup(app)).filter((b) => /^Congelar/.test(b.name));
  const bad = freezes.filter((b) => !b.disabled || !/gere o UI kit antes de congelar/i.test(`${b.title} ${b.aria}`)).map((b) => b.html);
  assert.deepEqual([/gere o UI kit antes de congelar/i.test(bar), bad], [true, []], bar);
});

test('#345 guard: with a kit there is no draft chip and Congelar is reached after the review', async () => {
  const { app, press } = await editor({ kit: KIT });
  const chips = ['mockups-version-chip', 'mockups-draft-chip'].filter((id) => !hidden(app, id)).map((id) => ownText(app, id));
  const first = nextStep(app);
  await press('mockupsNextStep');
  await press('mockupReviewConfirm');
  // #346 names the freeze step after the version it creates (mockups.freeze_version)
  assert.deepEqual([chips.some((c) => c.includes('Rascunho')), first, nextStep(app)], [false, 'Revisar esta tela', 'Congelar a v1']);
});

// ---- the Kit drawer ---------------------------------------------------------------------------------

async function drawer(opts) {
  const ctx = await editor({ kit: KIT, ...opts });
  await ctx.press('mockupsKit');
  return { ...ctx, html: regionHtml(ctx.app, 'mockups-kit-drawer', 'mockups-kit-drawer') };
}
// a drawer row: the component button for `slug` (data-mockups-kit-component), its text
const row = (html, slug) => buttons(html).find((b) => b.attrs.includes(`data-mockups-kit-component="${slug}"`));

test('#345 the Kit drawer lists the kit components this mockup uses with their counts from the markup', async () => {
  const { html } = await drawer();
  const all = text(html);
  assert.deepEqual([all.includes('UI kit neste mockup'), all.includes('Usados neste mockup · 2 componentes do kit'), row(html, 'button-primary')?.name, row(html, 'card-post')?.name, !!row(html, 'layout-page')],
    [true, true, 'Button/primary 3 usos', 'Card/post 1 uso', false], all);
});

test('#345 the Kit drawer lists what is new in this mockup with "Promover ao kit"', async () => {
  const { html } = await drawer();
  const all = text(html);
  const promote = buttons(html).filter((b) => b.name === 'Promover ao kit');
  assert.deepEqual([all.includes('Novos neste mockup · 1'), row(html, 'bar-chart')?.name, promote.length, promote.every((b) => b.svg)],
    [true, 'bar-chart 1 uso', 1, true], all);
});

test('#345 clicking a component in the Kit drawer outlines its uses on the canvas', async () => {
  const { press, posted } = await drawer();
  posted.length = 0;
  await press('mockupsKitComponent', 'button-primary');
  const highlights = posted.filter((m) => m?.type === 'mockup:highlight').map((m) => [...(m.mids || [])].sort());
  assert.deepEqual(highlights.at(-1), ['m2', 'm3', 'm4'], JSON.stringify(posted));
});

test('#345 choosing another component of the Kit drawer replaces the outlines, and choosing it again clears them', async () => {
  const { press, posted } = await drawer();
  await press('mockupsKitComponent', 'button-primary');
  posted.length = 0;
  await press('mockupsKitComponent', 'card-post');
  const afterOther = posted.filter((m) => m?.type === 'mockup:highlight').map((m) => [...(m.mids || [])].sort()).at(-1);
  posted.length = 0;
  await press('mockupsKitComponent', 'card-post');
  const afterAgain = posted.filter((m) => m?.type === 'mockup:highlight').map((m) => [...(m.mids || [])].sort()).at(-1);
  assert.deepEqual([afterOther, afterAgain], [['m5'], []], JSON.stringify(posted));
});

test('#345 opening Pedir ao designer with a component chosen in the Kit drawer clears its outlines on the canvas', async () => {
  const { press, posted } = await drawer();
  await press('mockupsKitComponent', 'button-primary');
  posted.length = 0;
  await press('mockupsDesigner');
  const highlights = posted.filter((m) => m?.type === 'mockup:highlight').map((m) => [...(m.mids || [])]);
  assert.deepEqual(highlights.at(-1), [], JSON.stringify(posted));
});

test('#345 choosing "Revisar esta tela" with a component chosen in the Kit drawer clears its outlines on the canvas', async () => {
  const { app, press, posted } = await drawer();
  await press('mockupsKitComponent', 'button-primary');
  posted.length = 0;
  const step = nextStep(app);
  await press('mockupsNextStep');
  const highlights = posted.filter((m) => m?.type === 'mockup:highlight').map((m) => [...(m.mids || [])]);
  assert.deepEqual([step, highlights.at(-1)], ['Revisar esta tela', []], JSON.stringify(posted));
});

test('#345 "Promover ao kit" in the Kit drawer promotes the new component\'s element under the name given', async () => {
  const { app, press } = await drawer({ api: { promoteMockupToKit: async () => ({ ok: true }) } });
  await press('mockupsKitPromote', 'bar-chart');
  const dialogOpen = !hidden(app, 'mockup-name-dialog');
  app.el('#mockup-name-input').value = 'Bar chart';
  const form = app.el('#mockup-name-form');
  const ev = { type: 'submit', target: form, currentTarget: form, preventDefault() {}, stopPropagation() {} };
  if (typeof form.onsubmit === 'function') await form.onsubmit(ev); else form.dispatchEvent(ev);
  await app.settle(10);
  assert.deepEqual([dialogOpen, app.callsTo('promoteMockupToKit')], [true, [['p1', SLUG, 'm7', 'Bar chart']]]);
});

// ---- the kit's health, real data only ------------------------------------------------------------------

const healthDetails = async (kit) => {
  const { app, press } = await editor({ kit });
  await press('mockupsHealth');
  return regionText(app, 'mockups-health-details', 'mockups-health-details');
};

test('#345 the health pill\'s details show the kit build\'s lint, axe and Storybook', async () => {
  const details = await healthDetails(KIT);
  assert.deepEqual([/Lint do kit:?\s*limpo/.test(details), /Axe:?\s*2 problemas/i.test(details), /não tem Storybook/.test(details)], [true, true, true], details);
});

test('#345 a health value the kit build did not report is unknown, never a pass', async () => {
  const details = await healthDetails(kitWith({ storybook: { available: false } }));
  assert.deepEqual([/limpo/i.test(details), /0 problemas/.test(details), /desconhecid|sem dados|não verificad/i.test(details)], [false, false, true], details);
});

test('#345 after a designer turn whose lint found nothing the lint line says clean, not unknown', async () => {
  // the kit build reported no lint; the turn's own lint (sendMockupChat's problems) did, and found none
  const { app, press } = await editor({
    kit: kitWith({ storybook: { available: false } }),
    api: { sendMockupChat: async () => ({ commit: 'd00d', problems: [], reply: 'Feito.', costUsd: 0.05 }) },
  });
  const input = app.el('[data-testid="agent-chat-input"]');
  for (const fn of app.el('[data-agent-chat-form]').listeners.submit || []) {
    input.value = 'Troque o título';
    fn({ type: 'submit', preventDefault() {}, stopPropagation() {} });
  }
  await app.settle(20);
  await press('mockupsHealth');
  const details = regionText(app, 'mockups-health-details', 'mockups-health-details');
  assert.deepEqual([app.callsTo('sendMockupChat').length, /Lint[^·\n]*limpo/i.test(details), /Lint[^·\n]*desconhecid/i.test(details)], [1, true, false], details);
});
