// #196: the Security tab's Install button for a tool Craftorio downloads itself (OSV-Scanner and gitleaks on Linux
// and on macOS without Homebrew), in a mini DOM like project-security-actions-154.test.js. The rows are the
// engine's own (security-tools.js rowOf) built from install-commands.js with the platform injected.
// The contract this file pins:
// - a not_installed row with `installDownload: true` draws the Install button (data-testid
//   "security-install-<id>", as the command one) with data-psec-download="<id>" and no data-run-command; a
//   row with a command keeps data-run-command (Windows' winget); a row with only installText draws no button;
// - the install note (data-testid "security-install-note-<id>") of a row with `installError` shows the prose
//   (with its releases link) and the error;
// - a click on the download Install calls api.installSecurityTool({ projectId, toolId }) (channel
//   security:installTool), then reads the tools again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const Select = require('@craftorio/ui-kit/select');
const installs = require('@craftorio/engine/domains/machine/install-commands');
const store = require('@craftorio/engine/domains/security/security-findings');
const tools = require('@craftorio/engine/domains/security/security-tools');

// what detect() says of a project with a lock file and a git repository: OSV-Scanner and gitleaks apply
const DETECTED = { exists: true, npmLock: null, packageManager: null, lockfiles: ['go.mod'], git: true, platform: null, host: '', repo: '', dockerfile: null, workflows: false, electron: false, code: null, web: false };
const OSV_RELEASES = 'https://github.com/google/osv-scanner/releases';

function installFacts(id, platform, opts = {}) {
  const download = typeof installs.installDownload === 'function' ? installs.installDownload(id, platform, opts) : undefined;
  return { command: installs.installCommand(id, platform, opts), text: installs.installHint(id, platform, opts), textKey: installs.installHintKey(id, platform, opts), download };
}
// the rows of security:tools with `missing` CLIs not installed on `platform`
function rowsFor({ missing = [], platform = 'linux', brew = false, error = null, download } = {}) {
  return tools.toolsFor(DETECTED).map((tool) => {
    if (tool.soon || !tool.applies) return tools.rowOf(tool);
    if (!missing.includes(tool.cli)) return tools.rowOf(tool);
    const facts = installFacts(tool.cli, platform, { brew });
    return tools.rowOf(tool, { installed: false, install: { ...facts, ...(download === undefined ? {} : { download }), ...(error ? { error } : {}) } });
  });
}

function loadWindow(api = {}) {
  const sandbox = {
    console, setTimeout, clearTimeout, queueMicrotask, Promise,
    api, Select,
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    errMsg: (e) => String(e?.message || e), showToast: () => {},
    dateOf: (iso) => String(iso).slice(0, 16).replace('T', ' '), fmtRelative: () => '48 min ago', uiLocale: () => 'en-US',
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const file of ['views/project/project-security-view.js', 'views/project/project-security.js']) vm.runInContext(fs.readFileSync(pageFileOf(file), 'utf8'), sandbox, { filename: path.basename(file) });
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  return { sandbox, dom, box };
}

// the first-run cards of these rows, as the tab draws them
function cards(rows) {
  const { sandbox, box } = loadWindow();
  box.innerHTML = sandbox.ProjectSecurityView.first({ tools: rows, ran: false, busy: false });
  return (testid) => box.querySelector(`[data-testid="${testid}"]`);
}
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const attr = (el, name) => (el ? el.getAttribute(name) : undefined);

test('#196 Linux: a missing OSV-Scanner or gitleaks gets the Install button, the download one (no shell command)', () => {
  const q = cards(rowsFor({ missing: ['osv-scanner', 'gitleaks'], platform: 'linux' }));
  for (const id of ['osv-scanner', 'gitleaks']) {
    const button = q(`security-install-${id}`);
    assert.ok(button, `${id}: the Install button`);
    assert.equal(attr(button, 'data-psec-download'), id);
    assert.equal(attr(button, 'data-run-command'), null, `${id}: not run in a terminal`);
  }
});

test('#196 macOS without Homebrew: the same download Install button', () => {
  const q = cards(rowsFor({ missing: ['osv-scanner', 'gitleaks'], platform: 'darwin', brew: false }));
  for (const id of ['osv-scanner', 'gitleaks']) assert.equal(attr(q(`security-install-${id}`), 'data-psec-download'), id, id);
});

test('#196 Windows keeps winget: the Install button runs its command behind the confirmation', () => {
  const q = cards(rowsFor({ missing: ['osv-scanner'], platform: 'win32' }));
  const button = q('security-install-osv-scanner');
  assert.match(String(attr(button, 'data-run-command')), /^winget install /);
  assert.equal(attr(button, 'data-psec-download'), null);
});

test('#196 a row with only the prose (no command, no download) draws no Install button, the prose instead', () => {
  const q = cards(rowsFor({ missing: ['osv-scanner'], platform: 'linux', download: false }));
  assert.equal(q('security-install-osv-scanner'), null);
  assert.ok(text(q('security-install-note-osv-scanner')).includes(OSV_RELEASES), text(q('security-install-note-osv-scanner')));
});

test('#196 a download that failed: the note keeps the prose with the releases link and shows the error', () => {
  const error = 'The download failed: HTTP 403 (API rate limit exceeded).';
  const q = cards(rowsFor({ missing: ['osv-scanner'], platform: 'linux', error }));
  const note = text(q('security-install-note-osv-scanner'));
  assert.ok(note.includes(OSV_RELEASES), note);
  assert.ok(note.includes('HTTP 403 (API rate limit exceeded)'), note);
});

test('#196 a click on the download Install calls security:installTool for that tool, then reads the tools again', async () => {
  const calls = [];
  let reads = 0;
  const api = {
    securityTools: async () => { reads++; return { running: false, lastRun: null, tools: rowsFor({ missing: ['osv-scanner'], platform: 'linux' }) }; },
    securityFindings: async () => ({ ...store.view(store.emptyState(), { now: new Date('2026-11-30T10:00:00Z') }), lastRun: null, ran: false }),
    installSecurityTool: async (opts) => { calls.push(JSON.parse(JSON.stringify(opts))); return { ok: true, path: '/data/tools/bin/osv-scanner' }; },
  };
  const { sandbox, dom, box } = loadWindow(api);
  const PS = sandbox.ProjectSecurity;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  await PS.show('p1', box);
  await settle();
  const before = reads;
  const button = box.querySelector('[data-testid="security-install-osv-scanner"]');
  assert.ok(button, 'the Install button');
  button.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle();
  assert.deepEqual(calls, [{ projectId: 'p1', toolId: 'osv-scanner' }]);
  assert.ok(reads > before, 'the tools are read again');
});

// the tab open on a Linux row with OSV-Scanner missing, security:installTool answered by `answer` (a promise)
async function openWithInstall(answer) {
  const calls = [];
  const api = {
    securityTools: async () => ({ running: false, lastRun: null, tools: rowsFor({ missing: ['osv-scanner'], platform: 'linux' }) }),
    securityFindings: async () => ({ ...store.view(store.emptyState(), { now: new Date('2026-11-30T10:00:00Z') }), lastRun: null, ran: false }),
    installSecurityTool: (opts) => { calls.push(String(opts.toolId)); return answer(); },
  };
  const { sandbox, dom, box } = loadWindow(api);
  const toasts = [];
  sandbox.showToast = (...args) => { toasts.push(args.map(String).join(' | ')); };
  const PS = sandbox.ProjectSecurity;
  dom.document.addEventListener('click', (e) => PS.onClick(e));
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  await PS.show('p1', box);
  await settle();
  const q = (testid) => box.querySelector(`[data-testid="${testid}"]`);
  const click = () => q('security-install-osv-scanner').dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { calls, toasts, settle, q, click };
}

test('#196 while the download runs: the progress shows, the Install button is disabled and a second click asks nothing more', async () => {
  let finish;
  const tab = await openWithInstall(() => new Promise((r) => { finish = r; }));
  assert.equal(tab.q('security-install-progress-osv-scanner') === null, true, 'no progress before the click');
  tab.click();
  await tab.settle();
  assert.equal(tab.q('security-install-progress-osv-scanner') === null, false, 'the progress');
  assert.equal(tab.q('security-install-osv-scanner').hasAttribute('disabled'), true, 'the button is disabled');
  tab.click();
  await tab.settle();
  assert.deepEqual(tab.calls, ['osv-scanner']);
  finish({ ok: true, path: '/data/tools/bin/osv-scanner' });
  await tab.settle();
  assert.equal(tab.q('security-install-progress-osv-scanner') === null, true, 'the progress goes away');
});

test('#196 a download that failed tells the user with its error', async () => {
  const tab = await openWithInstall(async () => ({ ok: false, reason: 'checksum_mismatch', error: 'The checksum of osv-scanner_linux_amd64 does not match' }));
  tab.click();
  await tab.settle();
  assert.equal(tab.toasts.some((s) => s.includes('does not match')), true, JSON.stringify(tab.toasts));
});
