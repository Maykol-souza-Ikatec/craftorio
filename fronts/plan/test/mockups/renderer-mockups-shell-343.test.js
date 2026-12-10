// #343 the Mockups screen redesign (Plan & Design › Mockups, the editor window's page
// fronts/plan/views/mockups/mockup-editor.js, index.html?window=mockup), written before the code. The real page in
// the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api, the interface in
// pt-BR (Settings › Language › Interface). The contract this file sets:
// - the slim header (#mockups-header, data-testid mockups-header) holds only the screen's full title (its
//   mockups:list title, never cut), the variant, the version and one health pill (#mockups-health-pill,
//   data-testid mockups-health-pill, data-mockups-health) whose count is in words ("1 problema"); a click opens
//   its details (data-testid mockups-health-details: the kit lint, axe and Storybook lines);
// - the floating toolbar (#mockups-toolbar, data-testid mockups-toolbar, drawn by
//   fronts/plan/views/mockups/mockups-toolbar.js): Desenhar | Interagir, the device sizes (data-mockup-frame,
//   1440 / 768 / 390), the zoom (label #mockups-zoom-label, data-testid mockups-zoom-label; buttons
//   data-mockups-zoom="fit" | "100" | "50" | "out" | "in") and Foco (data-mockups-focus); every button has an
//   <svg> icon and a title naming its shortcut (aria-keyshortcuts, its value inside the title), but the zoom
//   value, which opens the zoom menu (#360, renderer-mockups-toolbar-360.test.js);
// - the canvas: the iframe (#mockup-canvas) keeps the frame's real width (1440 / 768 / 390 px); the stage that
//   holds it (#mockup-stage) is measured (clientWidth / getBoundingClientRect) and the frame scaled to fit
//   (an element's style.transform `scale(n)` or style.scale); the zoom label starts "Caber · N%"; at 100% a
//   pointer drag on the stage scrolls the stage itself (scrollLeft);
// - the bottom bar (#mockups-bottom-bar, data-testid mockups-bottom-bar): Pedir ao designer, Versões
//   (data-mockups-versions), Kit, Mais (data-mockups-more) with icons, and the single filled next step
//   (#mockups-next-step, data-testid mockups-next-step, data-mockups-next-step, class primary): Revisar esta
//   tela → (review confirmed) Congelar → (version frozen) Preparar as issues / Iniciar uma run;
// - the Mais menu (data-testid mockups-more-menu, drawn when Mais is pressed): Exportar .zip, Anexar a um card
//   do Discovery, Preparar as issues (refused: "Congele uma versão antes"), Compartilhar (refused: the security
//   review), Excluir esta tela; a refused entry is `disabled` or aria-disabled="true" with its reason in its
//   title, aria-label or text;
// - focus mode: F (not while typing) adds the class mockups-focus to the editor root (#mockup-editor-root), or
//   hides the header, toolbar and bottom bar (class hidden); the chip #mockups-focus-exit (data-testid
//   mockups-focus-exit, data-mockups-focus-exit) says "Sair do foco"; Esc and the chip leave.
// The harness parses nothing: a region is read from its live innerHTML when the editor redraws it, else from
// the root's markup, plus the live text of the elements it names by id. Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'orders-dashboard';
const TITLE = 'Painel de pedidos com filtros por região, status e período de entrega do trimestre';
const COMMIT = 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const FROZEN = '/ws/mockups/p1/frozen/orders-dashboard@c41e2a9';
const STAGE = { width: 740, height: 900 };

async function editor({ api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: COMMIT, message: 'Smaller title' }],
      readMockupChat: async () => [],
      readMockupKit: async () => ({ kit: { tokens: [], components: [], checks: {} } }), // #345 a built kit: Freeze needs one
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit' }],
      freezeMockupVersion: async (projectId, slug, commit) => ({ ref: `${slug}@${commit}`, slug, commit, dir: FROZEN }),
      reviewMockupScreen: async () => ({ findings: [], costUsd: 0, model: 'simulated' }),
      ...api,
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  // the stage the canvas fits in, measured before the editor draws
  const stage = app.el('#mockup-stage');
  Object.assign(stage, { clientWidth: STAGE.width, clientHeight: STAGE.height, offsetWidth: STAGE.width, offsetHeight: STAGE.height, scrollLeft: 0, scrollWidth: 1440, setPointerCapture() {}, releasePointerCapture() {} });
  stage.getBoundingClientRect = () => ({ top: 0, left: 0, x: 0, y: 0, width: STAGE.width, height: STAGE.height, right: STAGE.width, bottom: STAGE.height });
  await app.boot();
  await app.settle(10);
  const frame = { name: 'canvas window', postMessage() {} };
  app.el('#mockup-canvas').contentWindow = frame;
  const post = async (data) => { app.sandbox.dispatchEvent({ type: 'message', source: frame, data }); await app.settle(); };
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, post, press };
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
// what the elements named by id inside `html` hold now (their text and markup set after the first draw)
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
const regionText = (app, testid, id) => { const html = region(app, testid, id); return text(html + liveOf(app, html)); };
const ownText = (app, id) => { const el = app.elements.get(`#${id}`); return el ? text(`${el.innerHTML || ''} ${el.textContent || ''}`) : ''; };
// the buttons of some markup: { html, name (text, else aria-label, else title), title, keys, disabled, svg }
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([whole, attrs, inner]) => {
    const attr = (k) => { const m = new RegExp(`\\s${k}="([^"]*)"`).exec(attrs); return m ? text(m[1]) : null; };
    return {
      html: whole,
      name: text(inner) || attr('aria-label') || attr('title') || '',
      title: attr('title') || '',
      aria: attr('aria-label') || '',
      keys: attr('aria-keyshortcuts') || '',
      testid: attr('data-testid') || '',
      cls: attr('class') || '',
      disabled: /\sdisabled(\s|=|$)/.test(attrs) || attr('aria-disabled') === 'true',
      svg: /<svg\b/.test(inner),
    };
  });
}
const nextStep = (app) => ownText(app, 'mockups-next-step') || text(sliceEl(region(app, 'mockups-bottom-bar', 'mockups-bottom-bar'), 'mockups-next-step'));
const zoomLabel = (app) => ownText(app, 'mockups-zoom-label') || text(sliceEl(rootHtml(app), 'mockups-zoom-label'));
// every scale an element of the page is drawn at (style.transform scale(n) or style.scale)
const scales = (app) => [...app.elements.values(), ...app.created].map((e) => {
  const tr = /scale\(\s*([\d.]+)/.exec(String(e.style?.transform || ''));
  return tr ? Number(tr[1]) : (e.style?.scale !== undefined && e.style.scale !== '' ? Number(e.style.scale) : null);
}).filter((n) => Number.isFinite(n));
const hidden = (app, id) => { const el = app.elements.get(`#${id}`); return !!el && (el.classList.contains('hidden') || el.hidden === true); };
const focused = (app) => app.el('#mockup-editor-root').classList.contains('mockups-focus')
  || ['mockups-header', 'mockups-toolbar', 'mockups-bottom-bar'].every((id) => hidden(app, id));
const keydown = async (app, key, target) => {
  app.sandbox.dispatchEvent({ type: 'keydown', key, target: target || app.sandbox.document.body, preventDefault() {}, stopPropagation() {} });
  await app.settle(5);
};

// ---- the slim header ------------------------------------------------------------------------------

test('#343 the header shows the full screen title, the variant, the version and one health pill', async () => {
  const { app } = await editor();
  const header = regionText(app, 'mockups-header', 'mockups-header');
  const html = region(app, 'mockups-header', 'mockups-header');
  assert.deepEqual([header.includes(TITLE), header.includes('main'), /\bv1\b/.test(header), html.split('data-testid="mockups-health-pill"').length - 1],
    [true, true, true, 1], header);
});

test('#343 nothing else of the old two-row header stays in the header', async () => {
  const { app } = await editor();
  const header = regionText(app, 'mockups-header', 'mockups-header');
  const html = region(app, 'mockups-header', 'mockups-header');
  const left = ['Comparar', 'Iniciar uma run', 'Revisar esta tela', 'Nova variante', 'Interagir', 'Compartilhar', 'Lint do kit', 'Axe:'].filter((s) => header.includes(s));
  assert.deepEqual([html.length > 0, left, html.includes('data-mockup-frame')], [true, [], false], header);
});

test('#343 the health pill says the problem count in words ("1 problema")', async () => {
  const { app, post } = await editor();
  await post({ type: 'mockup:axe', violations: [{ id: 'color-contrast', impact: 'serious', help: 'Elements must meet contrast', nodes: 2 }] });
  const pill = ownText(app, 'mockups-health-pill') || text(sliceEl(rootHtml(app), 'mockups-health-pill'));
  assert.deepEqual([/\b1 problema\b/.test(pill), pill.includes('problemas')], [true, false], pill);
});

test('#343 the health pill opens the lint, axe and Storybook details', async () => {
  const { app, post, press } = await editor();
  await post({ type: 'mockup:axe', violations: [{ id: 'color-contrast', impact: 'serious', help: 'Elements must meet contrast', nodes: 2 }] });
  await press('mockupsHealth');
  const html = allMarkup(app);
  const details = text(sliceEl(html, 'mockups-health-details') + liveOf(app, sliceEl(html, 'mockups-health-details')));
  assert.deepEqual([html.includes('data-testid="mockups-health-details"'), details.includes('color-contrast'), details.includes('Storybook')], [true, true, true], details);
});

// ---- the floating toolbar ---------------------------------------------------------------------------

test('#343 the floating toolbar has Desenhar, Interagir, the device sizes, the zoom and Foco', async () => {
  const { app } = await editor();
  const bar = regionText(app, 'mockups-toolbar', 'mockups-toolbar');
  const html = region(app, 'mockups-toolbar', 'mockups-toolbar');
  // #360 the device buttons say Desktop | Tablet | Phone, their widths in their tooltips
  const names = buttons(html).map((b) => `${b.name} ${b.title}`).join(' | ');
  assert.deepEqual(['Desenhar', 'Interagir', '1440', '768', '390', 'Caber', 'Foco'].map((s) => `${s}:${(bar + names).includes(s)}`),
    ['Desenhar:true', 'Interagir:true', '1440:true', '768:true', '390:true', 'Caber:true', 'Foco:true'], bar);
});

test('#343 every toolbar button has an icon and a tooltip naming its shortcut', async () => {
  const { app } = await editor();
  // #360 the zoom value (frame Ca: text only) opens the zoom menu, whose items name their shortcuts
  const all = buttons(region(app, 'mockups-toolbar', 'mockups-toolbar')).filter((b) => !/\sdata-mockups-zoom-menu\b/.test(b.html));
  const bad =all.filter((b) => !b.svg || !b.title || !b.keys || !b.title.includes(b.keys)).map((b) => b.name || b.html.slice(0, 80));
  const focus = all.find((b) => /Foco/.test(`${b.name} ${b.title} ${b.aria}`));
  assert.deepEqual([all.length >= 7, bad, focus?.keys.toUpperCase()], [true, [], 'F']);
});

// ---- the canvas: real size, scaled to fit, zoom ------------------------------------------------------

test('#343 the device sizes draw the mockup at its real width (1440, 768, 390)', async () => {
  const { app } = await editor();
  const widths = [String(app.el('#mockup-canvas').style.width)];
  for (const id of ['tablet-768', 'phone-390']) {
    await app.click('[data-mockup-frame]', { dataset: { mockupFrame: id }, within: ['#mockup-editor-root'] });
    widths.push(String(app.el('#mockup-canvas').style.width));
  }
  assert.deepEqual(widths, ['1440px', '768px', '390px']);
});

test('#343 by default the zoom is "Caber · N%" and the 1440 frame is scaled to fit the stage', async () => {
  const { app } = await editor();
  const label = zoomLabel(app);
  const m = /^Caber\s*·\s*(\d+)\s*%$/.exec(label);
  const n = m ? Number(m[1]) : NaN;
  const fit = Math.floor((STAGE.width / 1440) * 100);
  assert.deepEqual([!!m, n > 0 && n <= fit, scales(app).some((s) => Math.abs(s - n / 100) <= 0.006)], [true, true, true], `${label} ${JSON.stringify(scales(app))}`);
});

test('#343 the zoom offers 100% and 50%', async () => {
  const { app, press } = await editor();
  await press('mockupsZoom', '100');
  const at100 = [zoomLabel(app), scales(app).includes(1)];
  await press('mockupsZoom', '50');
  assert.deepEqual([...at100, zoomLabel(app), scales(app).includes(0.5)], ['100%', true, '50%', true]);
});

test('#343 − lowers and + raises the zoom', async () => {
  const { app, press } = await editor();
  const pct = () => Number((/(\d+)\s*%/.exec(zoomLabel(app)) || [])[1]);
  await press('mockupsZoom', '100');
  await press('mockupsZoom', 'out');
  const lower = pct();
  await press('mockupsZoom', 'in');
  await press('mockupsZoom', 'in');
  assert.deepEqual([lower < 100, pct() > 100], [true, true], zoomLabel(app));
});

test('#343 at 100% a drag on the stage pans the canvas inside itself', async () => {
  const { app, press } = await editor();
  await press('mockupsZoom', '100');
  const stage = app.el('#mockup-stage');
  const ev = (type, x) => ({ type, clientX: x, clientY: 300, pageX: x, pageY: 300, button: 0, buttons: 1, pointerId: 1, target: stage, currentTarget: stage, preventDefault() {}, stopPropagation() {} });
  stage.dispatchEvent(ev('pointerdown', 500));
  stage.dispatchEvent(ev('pointermove', 400));
  app.sandbox.dispatchEvent(ev('pointermove', 400));
  stage.dispatchEvent(ev('pointerup', 400));
  app.sandbox.dispatchEvent(ev('pointerup', 400));
  await app.settle(5);
  assert.equal(Math.round(Number(stage.scrollLeft) || 0), 100);
});

// ---- the bottom bar and its one next step ---------------------------------------------------------------

test('#343 the bottom bar offers Pedir ao designer, Versões, Kit and Mais, each with an icon', async () => {
  const { app } = await editor();
  const all = buttons(region(app, 'mockups-bottom-bar', 'mockups-bottom-bar'));
  const find = (label) => all.find((b) => `${b.name} ${b.aria} ${b.title}`.includes(label));
  assert.deepEqual(['Pedir ao designer', 'Versões', 'Kit', 'Mais'].map((l) => `${l}:${!!find(l)}:${!!find(l)?.svg}`),
    ['Pedir ao designer:true:true', 'Versões:true:true', 'Kit:true:true', 'Mais:true:true']);
});

test('#343 the editor has exactly one filled button, the next step "Revisar esta tela", with an icon', async () => {
  const { app } = await editor();
  const dialogs = [...rootHtml(app).matchAll(/data-testid="(mockup-[\w-]*dialog)"/g)].map((m) => sliceEl(rootHtml(app), m[1]));
  const page = dialogs.reduce((html, d) => html.replace(d, ''), rootHtml(app));
  const filled = buttons(page).filter((b) => /\bprimary\b/.test(b.cls));
  const step = buttons(region(app, 'mockups-bottom-bar', 'mockups-bottom-bar')).filter((b) => b.testid === 'mockups-next-step');
  assert.deepEqual([nextStep(app), filled.length, filled[0]?.testid, step.length, !!step[0]?.svg], ['Revisar esta tela', 1, 'mockups-next-step', 1, true]);
});

test('#343 the next step is never duplicated: no other control says "Revisar esta tela"', async () => {
  const { app } = await editor();
  const html = rootHtml(app);
  const rest = html.replace(sliceEl(html, 'mockups-next-step'), '');
  assert.deepEqual([nextStep(app), text(rest).includes('Revisar esta tela')], ['Revisar esta tela', false]);
});

// #346 the freeze names the version ("Congelar a v1") and needs the project's UI kit (#345)
const KIT = { readMockupKit: async () => ({ tokens: {} }) };

test('#343 once the review is confirmed the next step becomes "Congelar"', async () => {
  const { app, press } = await editor({ api: KIT });
  await press('mockupsNextStep');
  await press('mockupReviewConfirm');
  assert.deepEqual([app.callsTo('reviewMockupScreen').length, nextStep(app)], [1, 'Congelar a v1']);
});

test('#343 Congelar freezes the current version, then the next step prepares the issues or starts a run', async () => {
  const { app, press } = await editor({ api: KIT });
  await press('mockupsNextStep');
  await press('mockupReviewConfirm');
  await press('mockupsNextStep');
  const frozen = app.callsTo('freezeMockupVersion').map((a) => [a[0], a[1], a[2]]);
  assert.deepEqual([frozen, /^(Preparar as issues|Iniciar uma run)/.test(nextStep(app))], [[['p1', SLUG, COMMIT]], true], nextStep(app));
});

// ---- the Mais menu ------------------------------------------------------------------------------------------

async function moreMenu() {
  const ctx = await editor();
  await ctx.press('mockupsMore');
  const html = sliceEl(allMarkup(ctx.app), 'mockups-more-menu');
  return { ...ctx, html, items: buttons(html) };
}
const entry = (items, label) => items.find((b) => `${b.name} ${b.aria}`.includes(label));

test('#343 Mais lists Exportar .zip, Anexar a um card do Discovery, Preparar as issues, Compartilhar and Excluir esta tela, each with an icon', async () => {
  const { items } = await moreMenu();
  const labels = ['Exportar .zip', 'Anexar a um card do Discovery', 'Preparar as issues', 'Compartilhar', 'Excluir esta tela'];
  assert.deepEqual(labels.map((l) => `${l}:${!!entry(items, l)}:${!!entry(items, l)?.svg}`), labels.map((l) => `${l}:true:true`));
});

test('#343 Preparar as issues in Mais is refused until a version is frozen: "Congele uma versão antes"', async () => {
  const { html, items } = await moreMenu();
  const item = entry(items, 'Preparar as issues');
  const why = `${item?.title || ''} ${item?.aria || ''} ${text(html)}`;
  assert.deepEqual([item?.disabled, why.includes('Congele uma versão antes')], [true, true], item?.html);
});

test('#343 Compartilhar in Mais is refused and says it waits for the security review', async () => {
  const { items } = await moreMenu();
  const item = entry(items, 'Compartilhar');
  assert.deepEqual([item?.disabled, /revisão de segurança|security review/i.test(`${item?.title || ''} ${item?.aria || ''} ${item?.name || ''}`)], [true, true], item?.html);
});

// ---- focus mode ---------------------------------------------------------------------------------------------

test('#343 F enters focus mode: only the "Sair do foco" chip stays', async () => {
  const { app } = await editor();
  const before = focused(app);
  await app.key('f');
  const chip = ownText(app, 'mockups-focus-exit') || text(sliceEl(allMarkup(app), 'mockups-focus-exit'));
  assert.deepEqual([before, focused(app), chip.includes('Sair do foco'), hidden(app, 'mockups-focus-exit')], [false, true, true, false]);
});

test('#343 F typed in the chat does not enter focus mode', async () => {
  const { app } = await editor();
  await keydown(app, 'f', { tagName: 'TEXTAREA', isContentEditable: false, closest: () => null, matches: () => false });
  assert.equal(focused(app), false);
});

test('#343 Esc leaves focus mode', async () => {
  const { app } = await editor();
  await app.key('f');
  const on = focused(app);
  await app.key('Escape');
  assert.deepEqual([on, focused(app)], [true, false]);
});

test('#343 the "Sair do foco" chip leaves focus mode', async () => {
  const { app, press } = await editor();
  await app.key('f');
  const on = focused(app);
  await press('mockupsFocusExit');
  assert.deepEqual([on, focused(app)], [true, false]);
});

// ---- nothing is lost ------------------------------------------------------------------------------------------

test('#343 every action of the old header and right column stays reachable', async () => {
  const { app, press } = await editor();
  await press('mockupsVersions');
  await press('mockupsMore');
  const all = text(allMarkup(app));
  const actions = ['Nova variante', 'Comparar', 'Versões', 'Flows', 'Exportar .zip', 'Anexar a um card do Discovery', 'Excluir esta tela'];
  assert.deepEqual(actions.filter((a) => !all.includes(a)), []);
});

// ---- review findings (round 1) ----------------------------------------------------------------------------------

// picks the entry `id` of the open Mais menu (window.Menu's data-menu-id; the fake DOM has no real entry to click)
async function pickMore(app, press, id) {
  await press('mockupsMore');
  await app.settle(5);
  const menu = app.el('.ui-menu');
  menu.contains = () => true;
  const item = { getAttribute: (k) => (k === 'data-menu-id' ? id : null), closest() { return this; } };
  menu.dispatchEvent({ type: 'click', target: item, preventDefault() {}, stopPropagation() {} });
  await app.settle(10);
}
// the box that keeps the scaled screen's room in the stage takes none: hidden, or no height
function sizerTakesNoRoom(app) {
  const s = app.el('#mockup-frame-sizer');
  return s.classList.contains('hidden') || s.hidden === true || s.style.display === 'none' || ['', '0', '0px'].includes(String(s.style.height || ''));
}

test('#343 with Compare open the two versions start at the top of the stage, not under an empty canvas-sized box', async () => {
  const OLDER = 'b17f00dbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const { app, press } = await editor({ api: {
    listMockupVersions: async () => [{ commit: COMMIT, message: 'Smaller title' }, { commit: OLDER, message: 'First' }],
    compareMockupVersions: async () => ({ before: {}, after: {}, changed: ['m1'] }),
  } });
  await press('mockupCompare');
  const shown = !app.el('#mockup-compare').classList.contains('hidden');
  assert.deepEqual([shown, sizerTakesNoRoom(app)], [true, true], `sizer height ${app.el('#mockup-frame-sizer').style.height}`);
});

test('#343 the first version\'s loader and its failure (#192) start at the top of the stage, not under an empty canvas-sized box', async () => {
  const seen = [];
  for (const designer of [{ runId: 'r1', startedAt: new Date().toISOString() }, { runId: 'r1', failed: true, error: 'boom' }]) {
    const { app } = await editor({ api: {
      listMockupVersions: async () => [],
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit', designer }],
      estimateMockupCost: async () => ({ model: 'opus', min: 0.4, max: 1.2 }),
    } });
    seen.push([designer.failed ? 'failed' : 'drawing', !app.el('#mockup-designer').classList.contains('hidden'), sizerTakesNoRoom(app)]);
  }
  assert.deepEqual(seen, [['drawing', true, true], ['failed', true, true]]);
});

test('#343 a screen attached to a Discovery card from Mais in the same session ends on "Preparar as issues" once reviewed and frozen', async () => {
  const cards = [{ id: 'card-1', title: 'Pedidos', attachments: [] }];
  const { app, press } = await editor({ api: {
    ...KIT,
    listDiscoveryCards: async () => cards.map((c) => ({ ...c, attachments: [...c.attachments] })),
    mockupAttachment: async (projectId, slug, commit) => ({ name: `${slug}@${String(commit).slice(0, 7)}.mockup.json`, commit, title: TITLE }),
    addDiscoveryAttachment: async (projectId, cardId, _dir, name) => { cards.find((c) => c.id === cardId).attachments.push(name); return { name }; },
  } });
  app.sandbox.btoa = (s) => Buffer.from(String(s), 'binary').toString('base64'); // the browser's, absent from the sandbox
  await pickMore(app, press, 'attach');
  app.el('#mockup-attach-card').value = 'card-1';
  app.el('#mockup-attach-form').dispatchEvent({ type: 'submit', preventDefault() {} });
  await app.settle(10);
  await press('mockupsNextStep');
  await press('mockupReviewConfirm');
  await press('mockupsNextStep');
  assert.deepEqual([app.callsTo('addDiscoveryAttachment').map((a) => [a[1], a[3]]), nextStep(app)],
    [[['card-1', `${SLUG}@c41e2a9.mockup.json`]], 'Preparar as issues desta tela']);
});

// the editor at 100% with the inspector installed in a fake canvas window; fire(type, x, buttons) sends a
// pointer / mouse event to the screen inside the canvas (buttons: 1 while pressed, 0 after release by default)
async function editorWithScreen() {
  const { install } = require('../../views/mockups/mockup-inspector.js');
  const { app, press } = await editor();
  // the canvas' window: the inspector runs in it; what it posts reaches the editor as a message from the canvas
  const winListeners = {};
  const docListeners = {};
  const canvasWindow = { postMessage: (data) => { for (const fn of winListeners.message || []) fn({ source: parent, data: JSON.parse(JSON.stringify(data)) }); } };
  const parent = { postMessage: (data) => app.sandbox.dispatchEvent({ type: 'message', source: canvasWindow, data: JSON.parse(JSON.stringify(data)) }) };
  const frameWin = {
    parent,
    addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); },
    removeEventListener: (type, fn) => { winListeners[type] = (winListeners[type] || []).filter((f) => f !== fn); },
    document: {
      addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
      removeEventListener: (type, fn) => { docListeners[type] = (docListeners[type] || []).filter((f) => f !== fn); },
      querySelector: () => null,
      documentElement: {},
      body: {},
    },
  };
  assert.equal(install(frameWin), true);
  const canvas = app.el('#mockup-canvas');
  canvas.contentWindow = canvasWindow;
  canvas.dispatchEvent({ type: 'load', target: canvas });
  await app.settle(5);
  await press('mockupsZoom', '100');
  const screenEl = { nodeType: 1, tagName: 'DIV', localName: 'div', attrs: {}, dataset: {}, getAttribute: () => null, hasAttribute: () => false, matches: () => false, closest: () => null, parentElement: null };
  const fire = (type, x, buttons = type.endsWith('up') ? 0 : 1) => {
    const ev = { type, clientX: x, clientY: 300, screenX: x, screenY: 300, pageX: x, pageY: 300, button: 0, buttons, pointerId: 1, target: screenEl, preventDefault() {}, stopPropagation() {} };
    for (const fn of [...(docListeners[type] || []), ...(winListeners[type] || [])]) fn(ev);
  };
  return { app, fire };
}

test('#343 at 100% a drag that starts over the screen itself (the canvas iframe) pans the stage', async () => {
  const { app, fire } = await editorWithScreen();
  for (const [kind, x] of [['down', 500], ['move', 450], ['move', 400], ['up', 400]]) { fire(`pointer${kind}`, x); fire(`mouse${kind}`, x); }
  await app.settle(5);
  assert.equal(Math.round(Number(app.el('#mockup-stage').scrollLeft) || 0), 100);
});

// a drag released outside (over the side panel, another window): the release never reaches where it started;
// the pointer coming back with no button pressed must not keep panning
test('#343 a drag on the stage released outside it stops panning when the pointer comes back without a button', async () => {
  const { app, press } = await editor();
  await press('mockupsZoom', '100');
  const stage = app.el('#mockup-stage');
  const ev = (type, x, buttons) => ({ type, clientX: x, clientY: 300, pageX: x, pageY: 300, button: 0, buttons, pointerId: 1, target: stage, currentTarget: stage, preventDefault() {}, stopPropagation() {} });
  stage.dispatchEvent(ev('pointerdown', 500, 1));
  stage.dispatchEvent(ev('pointermove', 400, 1));
  app.sandbox.dispatchEvent(ev('pointerup', 900, 0));
  stage.dispatchEvent(ev('pointermove', 200, 0));
  app.sandbox.dispatchEvent(ev('pointermove', 200, 0));
  await app.settle(5);
  assert.equal(Math.round(Number(stage.scrollLeft) || 0), 100);
});

test('#343 a drag over the screen released outside the canvas stops panning when the pointer comes back without a button', async () => {
  const { app, fire } = await editorWithScreen();
  for (const [kind, x] of [['down', 500], ['move', 450], ['move', 400]]) { fire(`pointer${kind}`, x); fire(`mouse${kind}`, x); }
  // released over the side panel: the canvas never gets the pointerup; the pointer comes back unpressed
  fire('pointermove', 200, 0);
  fire('mousemove', 200, 0);
  await app.settle(5);
  assert.equal(Math.round(Number(app.el('#mockup-stage').scrollLeft) || 0), 100);
});

test('#343 the linked document line in Mais opens the document the screen is linked to', async () => {
  const DOC = '/ws/projects/p1/documents/orders-design.md';
  const { app, press } = await editor({ api: {
    listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit', document: { path: DOC, title: 'Design dos pedidos' } }],
    openPath: async () => '',
  } });
  await pickMore(app, press, 'document');
  assert.deepEqual(app.callsTo('openPath'), [[DOC]]);
});
