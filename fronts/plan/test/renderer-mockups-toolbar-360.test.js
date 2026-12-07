// #360 the Mockups editor's floating toolbar follows the approved, frozen frame (craftorio-docs
// assets/issues/mockups-redesign/Ca.dc.html, proposal C), not only #343's task list. The real page in the
// renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api, the interface in pt-BR
// (one check in en). The contract this file sets on top of renderer-mockups-shell-343.test.js:
// - Desenhar | Interagir is one segment (role group) of two buttons (data-mockups-mode="select" | "interact"),
//   each with its icon and its visible text, the active one filled (class active, aria-pressed="true");
//   Interagir is never drawn with the pan hand (panning stays a drag on the canvas);
// - the device sizes (data-mockup-frame) say Desktop | Tablet | Phone with their icons;
// - the zoom is one group "− Caber · N% +": only data-mockups-zoom="out" and "in" stay on the bar, the value
//   (#mockups-zoom-label, data-testid mockups-zoom-label) is a button (data-mockups-zoom-menu) whose click
//   opens a menu (data-testid mockups-zoom-menu) with 100% and 50% (data-mockups-zoom="100" | "50");
// - Foco (data-mockups-focus) shows its label.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'resumo-do-mes';
const STAGE = { width: 1100, height: 760 };

async function editor({ language = 'pt-BR' } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: language },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: language } }),
      listMockupVersions: async () => [{ commit: 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', message: 'First draft' }],
      readMockupChat: async () => [],
      readMockupKit: async () => ({ kit: { tokens: [], components: [], checks: {} } }), // #345 a built kit: Freeze needs one
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: 'Resumo do mês', components: 'static-kit' }],
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  const stage = app.el('#mockup-stage');
  Object.assign(stage, { clientWidth: STAGE.width, clientHeight: STAGE.height, offsetWidth: STAGE.width, offsetHeight: STAGE.height, scrollLeft: 0, setPointerCapture() {}, releasePointerCapture() {} });
  stage.getBoundingClientRect = () => ({ top: 0, left: 0, x: 0, y: 0, width: STAGE.width, height: STAGE.height, right: STAGE.width, bottom: STAGE.height });
  await app.boot();
  await app.settle(10);
  app.el('#mockup-canvas').contentWindow = { name: 'canvas window', postMessage() {} };
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, press };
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
const toolbar = (app) => {
  const live = String(app.elements.get('#mockups-toolbar')?.innerHTML || '');
  return live.trim() ? live : (sliceEl(rootHtml(app), 'mockups-toolbar') || sliceEl(allMarkup(app), 'mockups-toolbar'));
};
// the toolbar's own markup, without the zoom menu when it is drawn inside the bar
const barOnly = (app) => { const html = toolbar(app); const menu = sliceEl(html, 'mockups-zoom-menu'); return menu ? html.replace(menu, '') : html; };
// the buttons of some markup: { html, visible (its own text), attrs, pressed, active, svg }
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([whole, attrs, inner]) => ({
    html: whole,
    attrs,
    visible: text(inner),
    pressed: (/\saria-pressed="([^"]*)"/.exec(attrs) || [])[1] || '',
    active: /\sclass="[^"]*\bactive\b/.test(attrs),
    svg: /<svg\b/.test(inner),
  }));
}
const zoomLabel = (app) => {
  const el = app.elements.get('#mockups-zoom-label');
  return text(`${el?.innerHTML || ''} ${el?.textContent || ''}`) || text(sliceEl(rootHtml(app), 'mockups-zoom-label'));
};

// ---- the segments -----------------------------------------------------------------------------------

test('#360 Desenhar | Interagir is one labelled segment: icon and text in each button, the active one filled', async () => {
  const { app } = await editor();
  const modes = buttons(toolbar(app)).filter((b) => /data-mockups-mode=/.test(b.attrs));
  assert.deepEqual(modes.map((b) => `${b.visible}:${b.svg}:${b.pressed}:${b.active}`), ['Desenhar:true:true:true', 'Interagir:true:false:false']);
});

test('#360 Interagir is not drawn with the pan hand: panning stays a drag on the canvas', async () => {
  const { app } = await editor();
  const hand = String(app.sandbox.Icons.icon('hand'));
  const interact = buttons(toolbar(app)).find((b) => /data-mockups-mode="interact"/.test(b.attrs));
  assert.deepEqual([!!interact, hand.length > 0, !!interact && interact.html.includes(hand)], [true, true, false], interact?.html);
});

test('#360 the device sizes say Desktop | Tablet | Phone, each with its icon', async () => {
  const { app } = await editor();
  const frames = buttons(toolbar(app)).filter((b) => /data-mockup-frame=/.test(b.attrs));
  assert.deepEqual(frames.map((b) => `${b.visible}:${b.svg}:${b.pressed}`), ['Desktop:true:true', 'Tablet:true:false', 'Phone:true:false']);
});

test('#360 Foco shows its label next to its icon', async () => {
  const { app } = await editor();
  const focus = buttons(toolbar(app)).find((b) => /data-mockups-focus\b/.test(b.attrs));
  assert.deepEqual([focus?.visible, focus?.svg], ['Foco', true], focus?.html);
});

// ---- one zoom group --------------------------------------------------------------------------------

test('#360 the zoom is one group "− Caber · N% +": no loose Caber, 100% or 50% buttons on the bar', async () => {
  const { app } = await editor();
  const bar = barOnly(app);
  const zooms = buttons(bar).map((b) => (/data-mockups-zoom="([^"]*)"/.exec(b.attrs) || [])[1]).filter(Boolean);
  const value = /<button\b[^>]*\bid="mockups-zoom-label"[^>]*>/.exec(bar)?.[0] || '';
  assert.deepEqual([zooms, /data-mockups-zoom-menu\b/.test(value), /^Caber\s*·\s*\d+\s*%$/.test(zoomLabel(app))], [['out', 'in'], true, true], `${zooms} | ${value} | ${zoomLabel(app)}`);
});

test('#360 a click on the zoom value opens its menu with 100% and 50%, and a choice sets the zoom', async () => {
  const { app, press } = await editor();
  const markup = sliceEl(allMarkup(app), 'mockups-zoom-menu');
  // drawn closed (class hidden): the fake DOM parses no markup, so its live element starts as the markup says
  const before = /\bclass="[^"]*\bhidden\b/.test(markup.slice(0, markup.indexOf('>')));
  if (before) app.el('#mockups-zoom-menu').classList.add('hidden');
  await press('mockupsZoomMenu');
  const opened = !app.el('#mockups-zoom-menu').classList.contains('hidden') && app.el('#mockups-zoom-label').getAttribute('aria-expanded') === 'true';
  const items = buttons(markup).map((b) => (/data-mockups-zoom="([^"]*)"/.exec(b.attrs) || [])[1]).filter(Boolean);
  await press('mockupsZoom', '50');
  const after = app.el('#mockups-zoom-menu').classList.contains('hidden');
  assert.deepEqual([before, opened, ['100', '50'].every((v) => items.includes(v)), zoomLabel(app), after], [true, true, true, '50%', true], markup || '(no zoom menu)');
});

// ---- English -------------------------------------------------------------------------------------------

test('#360 in English the toolbar says Draw | Interact, Desktop | Tablet | Phone, Fit · N% and Focus', async () => {
  const { app } = await editor({ language: 'en' });
  const visible = buttons(barOnly(app)).map((b) => b.visible).filter(Boolean);
  assert.deepEqual([visible, /^Fit\s*·\s*\d+\s*%$/.test(zoomLabel(app))], [['Draw', 'Interact', 'Desktop', 'Tablet', 'Phone', 'Focus'], true], zoomLabel(app));
});
