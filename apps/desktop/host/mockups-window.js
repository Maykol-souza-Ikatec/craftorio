// The mockup editor window (#625, D6): a BrowserWindow of its own for one project's mockup screen, opened
// from Plan & Design › Mockups (fronts/plan/views/mockups/mockup-editor.js on the app's page,
// `?window=mockup&project=<id>&slug=<slug>`). Pure of Electron, the Agents window's pattern
// (apps/desktop/host/agents-window.js): createMockupsWindow({ BrowserWindow, statePath, dirname, page?,
// devTools?, screen? }) → { open({ projectId, slug }), current() }. One window at a time (a second open
// focuses it and sends `mockups-window:show` with the asked screen); its bounds are remembered in
// `statePath` (a JSON file in the workspace). The same preload and isolation as the main window, and like
// it the window never navigates (apps/desktop/host/window-guards.js, #466).
// The canvas is a sandboxed iframe (allow-scripts, no allow-same-origin: an opaque origin without
// window.api) on the `mockup:` protocol. What it loads (resolveMockupRequest, serveMockup, MOCKUP_CSP: the
// path check, the inspector and axe injected, #835 `?at=<sha>`) lives in the engine since #195
// (packages/engine/domains/mockup/mockup-serve.js, also served over HTTP as /mockup/<projectId>/<path>)
// and is re-exported here; main.js registers the scheme and serves it with protocol.handle.
const path = require('path');
const {
  MOCKUP_CSP,
  resolveMockupRequest,
  serveMockup,
} = require('@craftorio/engine/domains/mockup/mockup-serve');
const {
  onScreenBounds,
  sideWindowOptions,
  windowState,
} = require('./side-window');
const { guardWindow } = require('./window-guards');

const DEFAULTS = { width: 1440, height: 900 };
const MIN = { width: 800, height: 560 };

function createMockupsWindow({ BrowserWindow, statePath, dirname, page = null, devTools = false, screen = null }) {
  let win = null;
  const { read: readState, write: writeState } = windowState(statePath, 'mockups-window');

  function current() {
    return win && !win.isDestroyed() ? win : null;
  }

  function open({ projectId = '', slug = '' } = {}) {
    const live = current();
    if (live) {
      if (live.isMinimized()) live.restore();
      live.show();
      live.focus();
      live.webContents.send('mockups-window:show', { projectId, slug });
      return live;
    }
    const bounds = onScreenBounds(readState(), MIN, screen);
    win = new BrowserWindow(sideWindowOptions({ dirname, devTools, min: MIN, defaults: DEFAULTS, bounds, title: 'Mockup · Craftorio' }));
    const opened = win;
    guardWindow(opened.webContents, { openExternal: (url) => require('electron').shell.openExternal(url) });
    opened.on('close', () => { try { writeState({ bounds: opened.getBounds() }); } catch { /* the window is gone */ } });
    opened.on('closed', () => { if (win === opened) win = null; });
    opened.loadFile(page || path.join(dirname, '..', 'renderer', 'index.html'), { query: { window: 'mockup', project: String(projectId), slug: String(slug) } });
    return opened;
  }

  return { open, current };
}

module.exports = {
  createMockupsWindow,
  MOCKUP_CSP,
  resolveMockupRequest,
  serveMockup,
};
