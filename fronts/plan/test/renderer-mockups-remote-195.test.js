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

// ---- the desktop's mockup editor window on a remote engine (index.html?window=mockup) ------------------------
// Its window.api is api-http.js's inside the desktop app: platform 'browser', navigateMainWindow an async method
// that resolves true (the BroadcastChannel handoff); emulated here with that shape.
const COMMIT = 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const FROZEN = '/ws/mockups/p1/frozen/home@c41e2a9';

async function remoteEditorWindow({ api = {}, designer = null, desktopCapture = null } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      platform: 'browser',
      engineConnection: { mode: 'remote', host: 'my-pc:7300' },
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockupVersions: async () => [{ commit: COMMIT, message: 'First' }],
      readMockupChat: async () => [],
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: 'home', title: 'Home', ...(designer ? { designer } : {}) }],
      freezeMockupVersion: async (projectId, slug, commit) => ({ ref: `${slug}@${commit}`, slug, commit, dir: FROZEN }),
      saveMockupCrops: async (projectId, slug, commit, regions) => regions.map((r, i) => ({ mid: r.mid, file: `refs/crop${i}.png`, name: `${slug}-${r.mid}.png` })),
      navigateMainWindow: async () => true,
      ...api,
    },
  });
  Object.assign(app.sandbox.location, { protocol: 'http:', host: 'my-pc:7300', hostname: 'my-pc', port: '7300', origin: ORIGIN, href: `${PAGE}?window=mockup&project=p1&slug=home`, pathname: '/apps/web/renderer/index.html', search: '?window=mockup&project=p1&slug=home' });
  if (desktopCapture) app.sandbox.desktopCapture = desktopCapture;
  await app.boot();
  await app.settle(10);
  const frame = { name: 'canvas window', postMessage() {} };
  app.el('#mockup-canvas').contentWindow = frame;
  const post = async (data) => { app.sandbox.dispatchEvent({ type: 'message', source: frame, data }); await app.settle(); };
  const press = async (key) => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: '' }, within: ['#mockup-editor-root'] });
    await app.settle(10);
  };
  const sent = (name) => app.callsTo('navigateMainWindow').map(([m]) => JSON.parse(JSON.stringify(m ?? null))).filter((m) => m?.name === name);
  const errorText = () => String(app.el('#mockup-error').textContent || '');
  return { app, post, press, sent, errorText };
}

test('#195 in the remote editor window Open run hands the designer\'s run to navigateMainWindow', async () => {
  const { press, sent, errorText } = await remoteEditorWindow({ designer: { runId: 'r-195', startedAt: new Date().toISOString() } });
  await press('mockupOpenRun');
  assert.deepEqual([sent('mockups:open-run').map((m) => m.target?.runId), errorText()], [['r-195'], '']);
});

test('#195 in the remote editor window a refused Open run handoff shows its error instead of throwing', async () => {
  const { press, errorText } = await remoteEditorWindow({
    designer: { runId: 'r-195', startedAt: new Date().toISOString() },
    api: { navigateMainWindow: async () => { throw new Error('The Agents window is only available in the desktop app.'); } },
  });
  await press('mockupOpenRun');
  assert.equal(errorText().includes('only available in the desktop app'), true, errorText());
});

test('#195 in the remote editor window Start run hands the frozen mockup to navigateMainWindow', async () => {
  const { press, sent, errorText } = await remoteEditorWindow();
  await press('mockupStartRun');
  assert.deepEqual([sent('mockups:start-run').map((m) => [m.target?.projectId, m.target?.inputs?.mockup]), errorText()], [[['p1', FROZEN]], '']);
});

test('#195 in the remote editor window Prepare issues hands the crops to navigateMainWindow', async () => {
  const { post, press, sent, errorText } = await remoteEditorWindow();
  await post({ type: 'mockup:select', mid: 'm2', selector: 'main > h1', text: 'Orders', box: [0, 0, 200, 40] });
  await press('mockupPrepareIssues');
  const out = sent('mockups:prepare-issues');
  assert.deepEqual(
    [out.length, out[0]?.target?.projectId, out[0]?.target?.slug, (out[0]?.target?.crops || []).map((c) => [c.mid, c.file]), errorText()],
    [1, 'p1', 'home', [['m2', 'refs/crop0.png']], ''],
  );
});

// window.desktopCapture (remote-window-preload.js) answers the window's own pixels: a 3200px-wide shot of a
// 1600px window (the harness's innerWidth), so every box is cropped at twice its size
function fakeCapture(app) {
  const drawn = [];
  app.sandbox.Image = class {
    set src(v) { this._src = v; this.naturalWidth = 3200; this.width = 3200; setTimeout(() => this.onload?.(), 0); }
    get src() { return this._src; }
  };
  const create = app.sandbox.document.createElement;
  app.sandbox.document.createElement = (tag) => {
    const el = create(tag);
    if (String(tag).toLowerCase() === 'canvas') {
      el.getContext = () => ({ drawImage: (_img, ...a) => drawn.push(a.join(',')) });
      el.toDataURL = () => `data:image/png;base64,CROP${el.width}x${el.height}`;
    }
    return el;
  };
  return drawn;
}

test('#195 Prepare issues in a remote desktop window crops each region from window.desktopCapture', async () => {
  const shots = [];
  const { app, post, press } = await remoteEditorWindow({ desktopCapture: { capturePage: async () => { shots.push(1); return 'data:image/png;base64,SHOT'; } } });
  const drawn = fakeCapture(app);
  app.el('#mockup-canvas').getBoundingClientRect = () => ({ left: 10, top: 20, width: 800, height: 600 });
  await post({ type: 'mockup:select', mid: 'm2', selector: 'main > h1', text: 'Orders', box: [0, 0, 200, 40] });
  await post({ type: 'mockup:select', mid: 'm5', selector: 'main > button', text: 'Pay', box: [0, 50, 80, 30], add: true });
  await press('mockupPrepareIssues');
  const regions = app.callsTo('saveMockupCrops').map((a) => JSON.parse(JSON.stringify(a[3])));
  assert.equal(shots.length, 1, 'the page captured itself once');
  assert.deepEqual(regions.map((rs) => rs.map((r) => [r.mid, r.data])), [[['m2', 'data:image/png;base64,CROP400x80'], ['m5', 'data:image/png;base64,CROP160x60']]]);
  assert.deepEqual(drawn, ['20,40,400,80,0,0,400,80', '20,140,160,60,0,0,160,60']);
});

test('#195 Prepare issues without window.desktopCapture sends the regions uncropped', async () => {
  const { app, post, press } = await remoteEditorWindow();
  await post({ type: 'mockup:select', mid: 'm2', selector: 'main > h1', text: 'Orders', box: [0, 0, 200, 40] });
  await press('mockupPrepareIssues');
  const regions = app.callsTo('saveMockupCrops').map((a) => JSON.parse(JSON.stringify(a[3])));
  assert.deepEqual(regions.map((rs) => rs.map((r) => [r.mid, 'data' in r])), [[['m2', false]]]);
});
