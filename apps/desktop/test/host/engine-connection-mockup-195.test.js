// #195 mockups with a remote engine (acceptance tests, written before the code): the desktop app showing a remote
// engine opens its own mockup editor window, served from that engine, the way its Settings › Execution › Engine
// opens the connection page (a path the window catches, the server never sees it). The contract assumed:
// - apps/web/renderer/api-http.js inside the desktop app (user agent with conn.CLIENT_MARK): openMockupEditor(projectId,
//   slug) opens `/__desktop__/mockup-editor?project=<id>&slug=<slug>` (window.open) and resolves { opened: true },
//   without asking the engine (whose answer would be "no host");
// - apps/desktop/host/engine-connection-window.js: the remote window's window-open handler, given that address on the
//   engine's origin, denies the popup and opens the desktop's mockup editor window: a BrowserWindow in the remote
//   session (conn.PARTITION: the token goes as `Authorization: Bearer` to the engine's origin, so the editor's page and
//   its canvas content, GET /mockup/<project>/<path>, load with it), isolated, no Node, sandboxed, loading a page of
//   the engine's origin with ?window=mockup&project=<id>&slug=<slug>, never the token in the address; nothing goes
//   to the system browser and no connection page opens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');
const conn = require('../../host/engine-connection');
const { createEngineConnection } = require('../../host/engine-connection-window');

const TOKEN = 'tok-0123456789abcdef';
const URL_ = 'http://my-pc.tail1234.ts.net:7300';
const HOST = 'my-pc.tail1234.ts.net:7300';
const EDITOR_PATH = '/__desktop__/mockup-editor';

function fakeElectron() {
  const windows = [];
  class FakeContents extends EventEmitter {
    constructor() { super(); this.sent = []; this.openHandler = null; }
    setWindowOpenHandler(fn) { this.openHandler = fn; }
    send(channel) { this.sent.push(channel); }
    getURL() { return this.url || ''; }
  }
  class FakeWindow extends EventEmitter {
    constructor(opts) { super(); this.opts = opts || {}; this.webContents = new FakeContents(); this.destroyed = false; windows.push(this); }
    loadURL(u) { this.loadedUrl = u; }
    loadFile(f, options) { this.loadedFile = f; this.loadOptions = options; }
    isDestroyed() { return this.destroyed; }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.emit('closed'); }
    close() { this.destroy(); }
    getBounds() { return { x: 0, y: 0, width: this.opts.width || 0, height: this.opts.height || 0 }; }
    isMinimized() { return false; }
    restore() {}
    show() {}
    focus() { this.focused = true; }
  }
  const handlers = new Map();
  const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn), on: (channel, fn) => handlers.set(channel, fn) };
  const shell = { opened: [], openExternal(u) { this.opened.push(u); } };
  const ses = {
    ua: 'Mozilla/5.0 Chrome/140 Electron/44.0.0',
    beforeSend: null,
    getUserAgent() { return this.ua; },
    setUserAgent(u) { this.ua = u; },
    setPermissionRequestHandler(fn) { this.request = fn; },
    setPermissionCheckHandler(fn) { this.check = fn; },
    webRequest: { onBeforeSendHeaders: (fn) => { ses.beforeSend = fn; } },
    protocol: { handle() {}, registerStreamProtocol() {}, isProtocolHandled: () => false },
  };
  const session = { partitions: [], fromPartition(p) { this.partitions.push(p); return ses; } };
  return { BrowserWindow: FakeWindow, windows, handlers, ipcMain, shell, session, ses };
}

async function remote() {
  const e = fakeElectron();
  const store = { value: { mode: 'remote', address: URL_, token: TOKEN }, read() { return { ...this.value }; }, write(c) { this.value = { ...c }; } };
  const c = createEngineConnection({
    ...e,
    dirname: path.join('app', 'apps', 'desktop', 'host'),
    store,
    version: { app: '9.9.9', contract: 'abc123' },
    mode: 'remote',
    windowOptions: { width: 1500, height: 950, title: 'Craftorio' },
    relaunch: () => {},
    fetch: async () => ({ status: 200, ok: true, json: async () => ({ app: '9.9.9', contract: 'abc123' }) }),
  });
  await c.startRemote({ mode: 'remote', url: URL_, host: HOST, token: TOKEN, address: URL_ });
  const w = e.windows.find((x) => x.loadedUrl && !x.destroyed);
  assert.ok(w, 'the remote window is open');
  return { e, c, w };
}

// api-http.js in a vm, as apps/desktop/test/host/engine-connection.test.js loads it; the fetches it makes recorded
function loadApiHttp({ userAgent, BroadcastChannel }) {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'web', 'renderer', 'api-http.js'), 'utf8');
  // the real manifest entries (packages/engine/service/manifest.js)
  const manifest = [
    { channel: 'mockups:open-editor', method: 'openMockupEditor', params: ['projectId', 'slug'] },
    { send: 'agents-window:navigate', method: 'navigateMainWindow', params: 'target', desktop: 'The Agents window' },
    { event: 'main-window:navigate', method: 'onMainWindowNavigate' },
  ];
  function FakeXHR() {}
  FakeXHR.prototype.open = function open() {};
  FakeXHR.prototype.send = function send() { this.status = 200; this.responseText = JSON.stringify({ result: manifest }); };
  function FakeWebSocket() { this.readyState = 0; }
  FakeWebSocket.OPEN = 1;
  const opened = [];
  const fetched = [];
  const sandbox = {
    window: { open: (url) => { opened.push(String(url)); return null; } },
    navigator: { clipboard: {}, userAgent },
    location: { protocol: 'http:', host: 'my-pc:7300' },
    XMLHttpRequest: FakeXHR,
    WebSocket: FakeWebSocket,
    fetch: async (url) => { fetched.push(String(url)); return { ok: true, status: 200, json: async () => ({ result: { opened: false, reason: 'no-host' } }) }; },
    setTimeout: () => 0,
    clearTimeout,
    console,
    ...(BroadcastChannel && { BroadcastChannel }),
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return { api: sandbox.window.api, opened, fetched };
}

test('#195 inside the desktop app showing a remote engine, openMockupEditor opens the editor path the window catches', async () => {
  const { api, opened, fetched } = loadApiHttp({ userAgent: `Mozilla/5.0 Chrome/140 Electron/44.0.0 ${conn.CLIENT_MARK}` });
  const out = await api.openMockupEditor('p1', 'orders');
  const asked = opened.map((u) => new URL(u, `${URL_}/`)).map((u) => [u.pathname, u.searchParams.get('project'), u.searchParams.get('slug')]);
  assert.deepEqual([out?.opened ?? null, asked], [true, [[EDITOR_PATH, 'p1', 'orders']]]);
  assert.equal(fetched.some((u) => u.includes('mockups:open-editor')), false, 'the engine is not asked');
});

test('#195 the remote window opens the desktop\'s own mockup editor window on the engine, in the remote session with the token', async () => {
  const { e, w } = await remote();
  assert.equal(typeof w.webContents.openHandler, 'function');
  const before = new Set(e.windows);
  const verdict = w.webContents.openHandler({ url: `${URL_}${EDITOR_PATH}?project=p1&slug=orders` });
  const editor = e.windows.find((x) => !before.has(x) && !x.destroyed);
  assert.equal(verdict?.action, 'deny', 'the popup itself is denied');
  assert.ok(editor, 'an editor window opened');
  assert.equal(editor.loadedFile, undefined, 'not a local file (the connection page)');
  const loaded = new URL(String(editor.loadedUrl));
  const prefs = editor.opts.webPreferences || {};
  assert.deepEqual(
    [loaded.origin, loaded.searchParams.get('window'), loaded.searchParams.get('project'), loaded.searchParams.get('slug'), String(editor.loadedUrl).includes(TOKEN)],
    [URL_, 'mockup', 'p1', 'orders', false],
    String(editor.loadedUrl),
  );
  assert.deepEqual([prefs.partition, prefs.contextIsolation, prefs.nodeIntegration, prefs.sandbox], [conn.PARTITION, true, false, true]);
  assert.deepEqual(e.shell.opened, [], 'nothing went to the system browser');
  // the session sends the token to the engine with the editor's canvas content
  let headers = null;
  e.ses.beforeSend({ url: `${URL_}/mockup/p1/screens/orders/index.html`, requestHeaders: {} }, (r) => { headers = r.requestHeaders; });
  assert.equal(headers?.Authorization, `Bearer ${TOKEN}`);
});

// a BroadcastChannel stand-in: every channel made, what it posted, its listeners (deliver() plays a message)
function fakeBroadcastChannel() {
  const channels = [];
  class FakeChannel {
    constructor(name) { this.name = String(name); this.posted = []; this.listeners = []; channels.push(this); }
    postMessage(data) { this.posted.push(data); }
    addEventListener(type, fn) { if (type === 'message') this.listeners.push(fn); }
    removeEventListener(type, fn) { if (type === 'message') this.listeners = this.listeners.filter((l) => l !== fn); }
    deliver(data) { for (const l of [...this.listeners]) l({ data }); }
  }
  return { FakeChannel, channels };
}
const DESKTOP_UA = `Mozilla/5.0 Chrome/140 Electron/44.0.0 ${conn.CLIENT_MARK}`;

test('#195 navigateMainWindow publishes the target on craftorio:main-window and opens the main-window path', async () => {
  const { FakeChannel, channels } = fakeBroadcastChannel();
  const { api, opened, fetched } = loadApiHttp({ userAgent: DESKTOP_UA, BroadcastChannel: FakeChannel });
  const out = await api.navigateMainWindow({ view: 'runs', runId: 'r-42' });
  const posted = channels.flatMap((c) => c.posted.map((d) => [c.name, d.view, d.runId]));
  assert.deepEqual(posted, [['craftorio:main-window', 'runs', 'r-42']]);
  assert.deepEqual(opened.map((u) => new URL(u, `${URL_}/`).pathname), ['/__desktop__/main-window']);
  assert.equal(out, true);
  assert.deepEqual(fetched, [], 'the engine is not asked');
});

test('#195 onMainWindowNavigate delivers the target to its handler, and the returned function stops listening', () => {
  const { FakeChannel, channels } = fakeBroadcastChannel();
  const { api } = loadApiHttp({ userAgent: DESKTOP_UA, BroadcastChannel: FakeChannel });
  const got = [];
  const stop = api.onMainWindowNavigate((target) => got.push(target?.view ?? null));
  const ch = channels.find((c) => c.name === 'craftorio:main-window');
  assert.ok(ch, 'listens on craftorio:main-window');
  ch.deliver({ view: 'discovery' });
  assert.equal(typeof stop, 'function');
  stop();
  ch.deliver({ view: 'runs' });
  assert.deepEqual([got, ch.listeners.length], [['discovery'], 0]);
});

test('#195 routeUrl: the main-window and mockup-editor paths of the engine\'s origin, not of another origin', () => {
  const origin = 'http://my-pc:7300';
  assert.equal(conn.MAIN_WINDOW_PATH, '/__desktop__/main-window');
  assert.equal(conn.MOCKUP_EDITOR_PATH, '/__desktop__/mockup-editor');
  assert.equal(conn.routeUrl('http://my-pc:7300/__desktop__/main-window', origin), 'main-window');
  assert.equal(conn.routeUrl('http://my-pc:7300/__desktop__/mockup-editor?project=p1&slug=home', origin), 'mockup-editor');
  assert.equal(conn.routeUrl('http://my-pc:7301/__desktop__/main-window', origin), 'external');
  assert.equal(conn.routeUrl('http://my-pc:7301/__desktop__/mockup-editor', origin), 'external');
});

// opens the editor window from the remote window (the handler as the engine's page reaches it)
function openEditor(e, w) {
  const before = new Set(e.windows);
  w.webContents.openHandler({ url: `${URL_}${EDITOR_PATH}?project=p1&slug=orders` });
  const editor = e.windows.find((x) => !before.has(x) && !x.destroyed);
  assert.ok(editor, 'an editor window opened');
  return editor;
}

test('#195 the editor\'s handoff (main-window path) is denied as a window and brings the engine\'s window to the front, restored', async () => {
  const { e, w } = await remote();
  const editor = openEditor(e, w);
  w.isMinimized = () => true;
  w.restore = () => { w.restored = true; };
  const count = e.windows.length;
  const verdict = editor.webContents.openHandler({ url: `${URL_}/__desktop__/main-window` });
  assert.deepEqual(
    [verdict?.action, w.restored === true, w.focused === true, e.windows.length, editor.destroyed, e.shell.opened.length],
    ['deny', true, true, count, false, 0],
  );
});

test('#195 the editor window goes when the engine\'s window closes', async () => {
  const { e, w } = await remote();
  const editor = openEditor(e, w);
  w.destroy();
  assert.equal(editor.destroyed, true);
});

test('#195 the editor window goes when the engine\'s window fails (the connection page replaces it)', async () => {
  const { e, w } = await remote();
  const editor = openEditor(e, w);
  w.webContents.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', `${URL_}/`, true);
  const page = e.windows.find((x) => x.loadedFile && !x.destroyed);
  assert.deepEqual([editor.destroyed, w.destroyed, Boolean(page)], [true, true, true]);
});
