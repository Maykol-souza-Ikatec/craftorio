// #202 review: a command terminal keeps its shell open after the command, so closing the tab of a followed suggested
// command (packages/ui-kit/term-dock.js closeTab → tab.onClose) counts as its end: packages/ui-kit/command-hint.js tells
// the onSuggestedCommandExit listeners, once per tab (an exit event and a close never tell twice).
// term-dock.js and command-hint.js are page scripts (globals): both run in one vm sandbox over mini-dom.js with the
// dock's markup, a fake xterm `Terminal` and a fake `api` (term:open / term:kill, the engine's boundary), the way
// term-dock-paste-746.test.js loads the dock. The run starts as the user starts it: a click on a data-run-command
// button with data-confirmed (the Quality tab's Install).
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
const INSTALL = 'python -m pip install --user lizard';

const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

function loadDockAndHint() {
  const { createDom } = require('../mini-dom.js');
  const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
  const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(UI_KIT, f), 'utf8')).join('\n');
  const dockSrc = fs.readFileSync(path.join(UI_KIT, 'term-dock.js'), 'utf8');
  const hintSrc = fs.readFileSync(path.join(UI_KIT, 'command-hint.js'), 'utf8');
  const pick = (re, what) => { const m = re.exec(appSrc); assert.ok(m, `${what} not found in app.js: the source moved`); return m[0]; };
  const helpers = [
    pick(/const esc = \(s\) => [^\n]+;/, 'esc'),
    pick(/const NEEDS_RESTART = [^\n]+;/, 'NEEDS_RESTART'),
    pick(/const missingChannel = [^\n]+;/, 'missingChannel'),
    pick(/const errMsg = \(e\) => \{[\s\S]*?\n\};/, 'errMsg'),
  ].join('\n');

  const calls = { termOpen: [], termKill: [], confirm: 0, toasts: [] };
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
  let nextId = 0;
  const sandbox = {
    Terminal,
    FitAddon: { FitAddon: class { fit() {} } },
    state: {},
    localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    setTimeout, clearTimeout, Date, Promise, console,
    navigator: { platform: '', clipboard: { readText: async () => '' } },
    confirmDialog: async () => { calls.confirm++; return true; },
    showToast: (title, detail) => { calls.toasts.push(`${title}: ${detail}`); },
    api: {
      platform: 'win32',
      termOpen: async (args) => { calls.termOpen.push(args.command); nextId++; return { id: `pty-${nextId}` }; },
      termInput() {},
      termResize() {},
      termKill: async (id) => { calls.termKill.push(id); },
    },
  };
  sandbox.window = sandbox;
  const { document, classes } = createDom({ window: sandbox });
  sandbox.document = document;
  document.body.innerHTML = DOCK_MARKUP;
  sandbox.$ = (sel) => document.querySelector(sel);
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(withI18n(sandbox));
  vm.runInContext(`${helpers}\n${dockSrc}\n${hintSrc}
    this.closeLast = () => closeTab(dock.tabs[dock.tabs.length - 1]);
    this.exitLast = (code) => markExited(dock.tabs[dock.tabs.length - 1], code);
    this.keepLast = () => { this.kept = dock.tabs[dock.tabs.length - 1]; };
    this.exitKept = (code) => markExited(this.kept, code);
    this.tabCount = () => dock.tabs.length;
    this.onSuggestedCommandExit = onSuggestedCommandExit;`, sandbox);

  const heard = [];
  sandbox.onSuggestedCommandExit(({ command, exitCode }) => { heard.push({ command, exitCode: exitCode ?? null }); });
  // the Quality tab's Install: a data-run-command button already confirmed by the screen
  const runInstall = async () => {
    const b = document.createElement('button');
    b.setAttribute('data-run-command', INSTALL);
    b.setAttribute('data-confirmed', '');
    document.body.appendChild(b);
    b.dispatchEvent(new classes.MouseEvent('click', { bubbles: true, cancelable: true }));
    await tick();
  };
  return { sandbox, calls, heard, runInstall };
}

test('#202 review: closing the tab of a followed command whose process still runs tells the exit listeners once', async () => {
  const { sandbox, calls, heard, runInstall } = loadDockAndHint();
  await runInstall();
  assert.deepEqual(calls.termOpen, [INSTALL], 'the command terminal opened with the command');
  assert.equal(calls.confirm, 0, 'data-confirmed: no second dialog');
  assert.equal(sandbox.tabCount(), 1);
  assert.deepEqual(heard, [], 'nothing told while it runs');
  sandbox.closeLast();
  await tick();
  assert.equal(sandbox.tabCount(), 0, 'the tab is gone');
  assert.deepEqual(heard, [{ command: INSTALL, exitCode: null }]);
  assert.deepEqual(calls.termKill, ['pty-1'], 'the running process is killed');
});

test('#202 review: a tab whose process already exited, then closed, tells the listeners once (no second notice on close)', async () => {
  const { sandbox, heard, runInstall } = loadDockAndHint();
  await runInstall();
  sandbox.exitLast(0);
  await tick();
  assert.deepEqual(heard, [{ command: INSTALL, exitCode: 0 }], 'told on the exit');
  sandbox.closeLast();
  await tick();
  assert.deepEqual(heard, [{ command: INSTALL, exitCode: 0 }], 'not told again on the close');
});

test('#202 review: a tab closed before its exit event arrives is told once, the late exit adds nothing', async () => {
  const { sandbox, heard, runInstall } = loadDockAndHint();
  await runInstall();
  sandbox.keepLast();
  sandbox.closeLast();
  await tick();
  sandbox.exitKept(1);
  await tick();
  assert.equal(heard.length, 1, JSON.stringify(heard));
  assert.equal(heard[0].command, INSTALL);
});

test('#202 review: two followed tabs are each told once', async () => {
  const { sandbox, heard, runInstall } = loadDockAndHint();
  await runInstall();
  sandbox.closeLast();
  await tick();
  await runInstall();
  sandbox.exitLast(0);
  sandbox.closeLast();
  await tick();
  assert.deepEqual(heard, [{ command: INSTALL, exitCode: null }, { command: INSTALL, exitCode: 0 }]);
});
