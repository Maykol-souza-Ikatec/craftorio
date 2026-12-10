// #275 (acceptance tests, written before the code): the terminal buttons (packages/ui-kit/term-dock.js
// termAction, called by the Run screen's session detail, the run lists and the run chat) pass the
// session id they were given, the orchestrator's being 'orchestrator', to the dock (api.termOpen) and to
// the ↗ external window (api.openSessionTerminal); with no session id for a session terminal (live / cli)
// they ask the engine nothing and answer an inline error, so no tab titled "undefined" opens.
// term-dock.js is a page script: it runs in a vm sandbox over test/mini-dom.js with the dock's markup,
// a fake xterm `Terminal` and a fake `api` (the engine boundary), as term-dock-paste-746.test.js does.
// Seam: the page's termAction(btn, { sessionId, runId, label }).
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('../page-registries');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const UI_KIT = path.join(__dirname, '..', '..');
const DOCK_MARKUP = `<section id="term-dock" class="term-dock hidden"><div id="term-resize"></div><div class="term-bar">
  <div id="term-tabs"></div><span id="term-msg" class="muted small term-msg"></span>
  <button id="btn-term-popout"></button><button id="btn-term-collapse"></button></div>
  <div id="term-body" class="term-body"></div></section>`;

function loadDock({ openSessionTerminal } = {}) {
  const { createDom } = require('../mini-dom.js');
  const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
  const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(UI_KIT, f), 'utf8')).join('\n');
  const dockSrc = fs.readFileSync(path.join(UI_KIT, 'term-dock.js'), 'utf8');
  const pick = (re, what) => { const m = re.exec(appSrc); assert.ok(m, `${what} not found in app.js: the source moved`); return m[0]; };
  const helpers = [
    pick(/const esc = \(s\) => [^\n]+;/, 'esc'),
    pick(/const NEEDS_RESTART = [^\n]+;/, 'NEEDS_RESTART'),
    pick(/const missingChannel = [^\n]+;/, 'missingChannel'),
    pick(/const errMsg = \(e\) => \{[\s\S]*?\n\};/, 'errMsg'),
  ].join('\n');

  const calls = { termOpen: [], external: [] };
  class Terminal {
    constructor(options) { this.options = { ...options }; this.cols = 80; this.rows = 24; }
    open(parent) { this.element = sandbox.document.createElement('div'); parent.appendChild(this.element); }
    loadAddon() {}
    onData() { return { dispose() {} }; }
    onResize() { return { dispose() {} }; }
    attachCustomKeyEventHandler() {}
    hasSelection() { return false; }
    getSelection() { return ''; }
    clearSelection() {}
    focus() {}
    write() {}
    dispose() {}
  }
  const sandbox = {
    Terminal,
    FitAddon: { FitAddon: class { fit() {} } },
    state: {},
    localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    setTimeout, clearTimeout, Date, Promise, console,
    navigator: { platform: '', clipboard: { readText: async () => '' } },
    api: {
      platform: 'linux',
      termOpen: async (opts) => { calls.termOpen.push({ kind: opts.kind, runId: opts.runId, sessionId: opts.sessionId }); return { id: `pty-${calls.termOpen.length}` }; },
      openSessionTerminal: async (sessionId, mode, runId) => {
        calls.external.push([sessionId, mode, runId]);
        return openSessionTerminal ? openSessionTerminal(sessionId, mode, runId) : true;
      },
      termInput() {},
      termResize() {},
      termKill: async () => {},
    },
  };
  sandbox.window = sandbox;
  const { document } = createDom({ window: sandbox });
  sandbox.document = document;
  document.body.innerHTML = DOCK_MARKUP;
  sandbox.$ = (sel) => document.querySelector(sel);
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(withI18n(sandbox));
  vm.runInContext(`${helpers}\n${dockSrc}\nthis.termAction = termAction; this.openTerminal = openTerminal; this.popOutActive = popOutActive;`, sandbox);
  return {
    calls,
    termAction: (btn, opts) => sandbox.termAction(btn, opts),
    // the dock bar's ↗ (#btn-term-popout) pops the active tab out; resolves to nothing (a primitive is compared)
    openTerminal: async (opts) => { await sandbox.openTerminal(opts); },
    popOut: () => sandbox.popOutActive(),
    message: () => ({ text: String(document.querySelector('#term-msg').textContent || ''), error: document.querySelector('#term-msg').classList.contains('error') }),
    tabTitles: () => Array.from(document.querySelectorAll('#term-tabs *')).map((el) => String(el.textContent || '')).join(' | '),
    panes: () => document.querySelectorAll('[data-testid="term-pane"], .term-pane').length,
  };
}

const button = (kind, ext = false) => ({ dataset: ext ? { term: kind, ext: '1' } : { term: kind } });

test('#275 the orchestrator\'s Live terminal opens the dock with sessionId "orchestrator" and the run id', async () => {
  const d = loadDock();
  const r = await d.termAction(button('live'), { sessionId: 'orchestrator', runId: 'r-275', label: 'orchestrator' });
  assert.equal(r.error, false, `no inline error: ${r.text}`);
  assert.deepEqual(d.calls.termOpen, [{ kind: 'live', runId: 'r-275', sessionId: 'orchestrator' }]);
});

test('#275 the orchestrator\'s ↗ opens the external window with sessionId "orchestrator" and the run id', async () => {
  const d = loadDock();
  const r = await d.termAction(button('live', true), { sessionId: 'orchestrator', runId: 'r-275', label: 'orchestrator' });
  assert.equal(r.error, false, `no inline error: ${r.text}`);
  assert.deepEqual(d.calls.external, [['orchestrator', 'live', 'r-275']]);
});

test('#275 a session terminal button with no session id asks the engine nothing and answers an inline error', async () => {
  const d = loadDock();
  for (const kind of ['live', 'cli']) {
    for (const sessionId of [undefined, null, '']) {
      for (const ext of [false, true]) {
        const r = await d.termAction(button(kind, ext), { sessionId, runId: 'r-275', label: undefined });
        assert.equal(r.error, true, `${kind}${ext ? ' ↗' : ''} with sessionId ${JSON.stringify(sessionId)}: an inline error`);
        assert.equal(typeof r.text === 'string' && r.text.length > 0, true, 'the error says why');
        assert.equal(/undefined/.test(r.text), false, `the message never reads "undefined": ${r.text}`);
      }
    }
  }
  assert.equal(d.calls.termOpen.length, 0, 'no term:open');
  assert.equal(d.calls.external.length, 0, 'no session:terminal');
  assert.equal(d.panes(), 0, 'no terminal tab opened');
  assert.equal(/undefined/.test(d.tabTitles()), false, `no tab titled undefined: ${d.tabTitles()}`);
});

// The dock bar's ↗ (popOutActive) pops the active tab out with the session id that tab was opened with.
test('#275 the dock bar\'s ↗ pops the orchestrator\'s Live tab out with sessionId "orchestrator" and the run id', async () => {
  const d = loadDock();
  await d.openTerminal({ kind: 'live', sessionId: 'orchestrator', runId: 'r-275', label: 'orchestrator' });
  await d.popOut();
  assert.deepEqual(d.calls.external, [['orchestrator', 'live', 'r-275']]);
  assert.equal(d.message().error, false, `no error: ${d.message().text}`);
  assert.equal(/undefined/.test(d.message().text), false, d.message().text);
});

test('#275 the dock bar\'s ↗ on a tab with no session id shows the engine\'s refusal, never a success', async () => {
  // the engine refuses a missing session id with a client error (service terminalSpec, requireId)
  const refusal = Object.assign(new Error('Missing session id: expected a name.'), { status: 400 });
  const d = loadDock({ openSessionTerminal: async () => { throw refusal; } });
  await d.openTerminal({ kind: 'preview', runId: 'r-275', label: 'Run the app', open: async () => ({ id: 'pty-preview' }) });
  await d.popOut();
  const msg = d.message();
  assert.equal(msg.error, true, `an error is shown: ${msg.text}`);
  assert.match(msg.text, /session id/i);
  assert.equal(/external window/i.test(msg.text), false, `not reported as opened: ${msg.text}`);
});
