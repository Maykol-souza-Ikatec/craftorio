// #195 mockups with a remote engine (acceptance tests, written before the code): the Mockups screen
// (fronts/plan/views/mockups/mockups.js, mockups-kit.js, mockup-editor.js) in a browser, on the real page in the
// renderer harness (packages/ui-kit/test/renderer-app-harness.js, a fake DOM; the test reads markup and element
// fields, never compares nodes). The contract assumed:
// - the page is in a browser when window.api.platform is 'browser' (apps/web/renderer/api-http.js), served over
//   http(s) from the engine; there no mockup:// exists: the mockup content (the Kit tab's samples, the editor's
//   canvas) comes from the engine's route /mockup/<projectId>/<path> on the page's origin (relative or absolute),
//   same query as before, never the token in the address;
// - Open on a gallery card whose mockups:open-editor answers { opened: false, reason: 'no-host' } opens the editor
//   inside the page, full screen: the element #mockup-editor-page (data-testid="mockup-editor-page") shown, holding
//   the same editor (data-testid="mockup-editor", its mockup-canvas on the engine's route), and a Close button
//   (data-testid="mockup-editor-close", data-mockup-editor-close) that hides it again (back to the gallery);
//   no "The editor window opens in the desktop app" toast.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ORIGIN = 'http://my-pc:7300';
const PAGE = `${ORIGIN}/apps/web/renderer/index.html`;
const KIT = {
  tokensCss: ':root {\n  --amber: #f5b041;\n}\n',
  componentsCss: '.btn { background: var(--amber); }\n',
  kit: { tokens: [], components: [{ name: 'Button/primary', class: 'btn', html: "<a class='btn' href='#'>Go</a>" }], inferences: [] },
};
const SCREENS = [{ slug: 'home', title: 'Home' }];

// the page as a browser has it (api-http.js's window.api, the engine's origin), on the Mockups screen
async function browserPage(api = {}) {
  const toasts = [];
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      platform: 'browser',
      engineConnection: { mode: 'browser', host: 'my-pc:7300' },
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      ...api,
    },
  });
  Object.assign(app.sandbox.location, { protocol: 'http:', host: 'my-pc:7300', hostname: 'my-pc', port: '7300', origin: ORIGIN, href: PAGE, pathname: '/apps/web/renderer/index.html', search: '' });
  await app.boot();
  app.sandbox.showToast = (...args) => { toasts.push(args.map((a) => String(a ?? '')).join(' | ')); };
  app.run("showView('mockups')");
  await app.settle(10);
  return { app, toasts };
}

// an address as the page would load it: [scheme, pathname, query] (relative ones resolved on the page's address)
const where = (src) => {
  const raw = String(src || '').replace(/&amp;/g, '&');
  if (/^mockup:/i.test(raw)) return ['mockup:', raw, ''];
  const u = new URL(raw, PAGE);
  return [u.protocol, u.pathname, u.search];
};
const shown = (el) => !el.classList.contains('hidden') && el.hidden !== true && el.isConnected !== false && !('hidden' in el.attrs);
const allMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => String(e.innerHTML || '')).join('\n');

test('#195 in a browser the Kit tab draws its samples from the engine\'s /mockup/ route, not mockup://', async () => {
  const { app } = await browserPage({ listMockups: async () => [], readMockupKit: async () => JSON.parse(JSON.stringify(KIT)) });
  const body = app.el('#mockups-body');
  body.onclick({ target: { closest: (sel) => (sel === '[data-mockups-tab]' ? { dataset: { mockupsTab: 'kit' } } : null) } });
  await app.settle(5);
  const rawSrcs = [...String(body.innerHTML).matchAll(/<iframe\b[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const srcs = rawSrcs.map(where);
  assert.ok(srcs.length > 0, 'the Kit tab draws its samples in frames');
  assert.deepEqual(srcs, srcs.map(() => [new URL(PAGE).protocol, '/mockup/p1/kit/components.html', '?only=button-primary&size=s&bg=project']));
  // Only the frames' addresses: the Kit's own text ("N components · N tokens") is not an address.
  assert.deepEqual(rawSrcs.filter((s) => /token/i.test(s)), [], 'no token in the addresses');
});

test('#195 in a browser Open on a card with no host opens the editor inside the page, full screen, on the engine\'s route, with no toast', async () => {
  const { app, toasts } = await browserPage({ listMockups: async () => SCREENS, openMockupEditor: async () => ({ opened: false, reason: 'no-host' }) });
  await app.click('[data-mockups-open]', { dataset: { mockupsOpen: 'home' }, within: ['#mockups-body'] });
  await app.settle(10);
  const html = allMarkup(app);
  assert.equal(shown(app.el('#mockup-editor-page')), true, 'the in-page editor is shown');
  assert.deepEqual(['mockup-editor-page', 'mockup-editor', 'mockup-canvas', 'mockup-chat', 'mockup-editor-close'].map((id) => html.includes(`data-testid="${id}"`)), [true, true, true, true, true]);
  assert.deepEqual(where(app.el('#mockup-canvas').src).slice(0, 2), [new URL(PAGE).protocol, '/mockup/p1/screens/home/index.html']);
  assert.deepEqual(toasts.filter((x) => /desktop app/i.test(x)), [], 'no "opens in the desktop app" toast');
});

test('#195 Close on the in-page editor hides it again (back to the gallery)', async () => {
  const { app } = await browserPage({ listMockups: async () => SCREENS, openMockupEditor: async () => ({ opened: false, reason: 'no-host' }) });
  await app.click('[data-mockups-open]', { dataset: { mockupsOpen: 'home' }, within: ['#mockups-body'] });
  await app.settle(10);
  const openBefore = shown(app.el('#mockup-editor-page'));
  await app.click('[data-mockup-editor-close]', {
    dataset: { mockupEditorClose: '' },
    attrs: { 'data-testid': 'mockup-editor-close', 'data-mockup-editor-close': '' },
    within: ['#mockup-editor-page', '#mockups-body', '#view-mockups'],
  });
  await app.settle(5);
  assert.deepEqual([openBefore, shown(app.el('#mockup-editor-page'))], [true, false]);
});
