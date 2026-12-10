// Acceptance tests for #171 in the renderer: the "new version" banner and Settings › About's release
// check row. Written before the code: the modules are required inside each test.
//
// The contract these tests expect (UMD modules like menu.js: module.exports under Node, a window
// global in the page; `t` passed in so a test draws in a given language):
// - packages/ui-kit/release-banner.js (window.ReleaseBanner, drawn by code-banner.js):
//   - html(release, { t }) -> string. `release` is the app-update:release-check result.
//     status 'update': t('release.new_version', { version }) ("New version 1.3.0 available" /
//     "Nova versão 1.3.0 disponível"), the changelog text (escaped), a button
//     data-testid="release-update" (t('release.update_now'): "Update now" / "Atualizar agora") and a
//     button data-testid="release-later" (t('release.later'): "Later" / "Depois"), inside
//     data-testid="release-banner".
//     status 'download' (packaged app): the same title, a link data-testid="release-download" with
//     href = release.url (t('release.download')), and no release-update button.
//   - due(release, dismissedVersion) -> boolean: true only for status 'update' or 'download' whose
//     version is not the one Later dismissed (settings.releaseCheck.dismissed); never for 'current',
//     'off' or 'error' (a failed check says nothing).
// - packages/ui-kit/views/settings/settings-release.js (window.SettingsRelease, drawn in Settings ›
//   About by settings.js renderAbout):
//   - html(state, { t }) -> string; `state` is the app-update:release-state result { enabled,
//     lastCheck: { at, status, version } | null }: a checkbox data-testid="release-check-switch"
//     (checked when enabled; saves settings.releaseCheck.enabled) and data-testid="release-check-last"
//     with the last check's time and result (the version when one is available,
//     t('settings.release.never') when there was none).
// - i18n keys in packages/shared/i18n/en.json and pt-BR.json: release.new_version, release.update_now,
//   release.later, release.download, settings.release.title, settings.release.last_check,
//   settings.release.never.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const i18n = require('@craftorio/shared/i18n');

const loadBanner = () => require('../../release-banner');
const loadAbout = () => require('../../views/settings/settings-release');
const tIn = (lang) => (key, params) => i18n.t(key, params, lang);
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'i18n', `${lang}.json`), 'utf8'));

const UPDATE = { status: 'update', version: '1.3.0', changelog: '### Added\n- **Release check** for installs on stable (#171).' };
const DOWNLOAD = { status: 'download', version: '1.3.0', url: 'https://github.com/eduardogalbiati/craftorio/releases/tag/v1.3.0' };

// the element with this data-testid (its opening tag and text up to its closing tag)
const byTestId = (html, id) => new RegExp(`<(\\w+)\\b[^>]*data-testid="${id}"[^>]*>([\\s\\S]*?)</\\1>`).exec(html);
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('#171 banner (en): "New version 1.3.0 available" with its changelog, Update now and Later', () => {
  const html = loadBanner().html(UPDATE, { t: tIn('en') });
  assert.ok(byTestId(html, 'release-banner'), 'data-testid="release-banner"');
  assert.match(text(html), /New version 1\.3\.0 available/);
  assert.match(text(html), /Release check/);
  assert.match(text(html), /\(#171\)/);
  assert.equal(text(byTestId(html, 'release-update')?.[2] || '').trim(), 'Update now');
  assert.equal(text(byTestId(html, 'release-later')?.[2] || '').trim(), 'Later');
});

test('#171 banner (pt-BR): "Nova versão 1.3.0 disponível", Atualizar agora and Depois', () => {
  const html = loadBanner().html(UPDATE, { t: tIn('pt-BR') });
  assert.match(text(html), /Nova versão 1\.3\.0 disponível/);
  assert.equal(text(byTestId(html, 'release-update')?.[2] || '').trim(), 'Atualizar agora');
  assert.equal(text(byTestId(html, 'release-later')?.[2] || '').trim(), 'Depois');
});

test('#171 banner: a packaged app links to the release download instead of updating', () => {
  const html = loadBanner().html(DOWNLOAD, { t: tIn('en') });
  const link = byTestId(html, 'release-download');
  assert.ok(link, 'data-testid="release-download"');
  assert.equal(/href="([^"]*)"/.exec(link[0])?.[1], DOWNLOAD.url);
  assert.equal(byTestId(html, 'release-update'), null);
});

test('#171 banner: shown only for a new version, Later hides it until the next one, a failed check says nothing', () => {
  const { due } = loadBanner();
  assert.deepEqual([
    due(UPDATE, null),
    due(UPDATE, '1.3.0'),
    due({ ...UPDATE, version: '1.4.0' }, '1.3.0'),
    due(DOWNLOAD, null),
    due({ status: 'current' }, null),
    due({ status: 'off' }, null),
    due({ status: 'error', reason: 'offline' }, null),
  ], [true, false, true, true, false, false, false]);
});

test('#171 Settings › About: the release check switch follows the setting, with the last check and its result', () => {
  const { html } = loadAbout();
  const on = html({ enabled: true, lastCheck: { at: Date.parse('2026-12-06T10:00:00Z'), status: 'update', version: '1.3.0' } }, { t: tIn('en') });
  const sw = /<input\b[^>]*data-testid="release-check-switch"[^>]*>/.exec(on);
  assert.ok(sw, 'data-testid="release-check-switch"');
  assert.match(sw[0], /type="checkbox"/);
  assert.match(sw[0], /\schecked\b/);
  assert.match(text(byTestId(on, 'release-check-last')?.[2] || ''), /1\.3\.0/);
  const off = html({ enabled: false, lastCheck: null }, { t: tIn('en') });
  const swOff = /<input\b[^>]*data-testid="release-check-switch"[^>]*>/.exec(off);
  assert.ok(swOff);
  assert.doesNotMatch(swOff[0], /\schecked\b/);
  assert.equal(text(byTestId(off, 'release-check-last')?.[2] || '').trim(), i18n.t('settings.release.never', {}, 'en'));
});

test('#171 i18n: the release texts exist in en and pt-BR, pt-BR says "Nova versão"', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const keys = ['release.new_version', 'release.update_now', 'release.later', 'release.download', 'settings.release.title', 'settings.release.last_check', 'settings.release.never'];
  assert.deepEqual(keys.filter((k) => !(k in en) || !(k in pt)), []);
  assert.match(pt['release.new_version'], /Nova versão \{version\} disponível/);
  assert.match(en['release.new_version'], /New version \{version\} available/);
});

// ---- round 2 (86828fa2) ---------------------------------------------------------------------------

test('#171 banner: where the app cannot restart itself (canUpdate: false) there is no Update now, Later stays', () => {
  const html = loadBanner().html(UPDATE, { t: tIn('en'), canUpdate: false });
  assert.match(text(html), /New version 1\.3\.0 available/);
  assert.equal(byTestId(html, 'release-update'), null);
  assert.ok(byTestId(html, 'release-later'), 'data-testid="release-later"');
});

// Settings › About's renderReleaseCheck (views/settings/settings.js), run in a sandbox with the real
// settings-release.js row: the switch's change saves `enabled` keeping what the engine recorded in the
// same object (dismissed, lastCheck), checks at once and redraws the one row.
function loadReleaseCheckRow({ settings, releaseState }) {
  const vm = require('vm');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'views', 'settings', 'settings.js'), 'utf8');
  const fn = /async function renderReleaseCheck\(\) \{[\s\S]*?\n\}/.exec(src);
  assert.ok(fn, 'renderReleaseCheck in settings.js');
  const calls = { setSettings: [], releaseCheck: [], toasts: [] };
  const page = { rows: 0, inserted: 0, html: '' };
  const row = { remove() { if (page.rows > 0) page.rows--; } };
  const about = { insertAdjacentHTML(pos, html) { page.rows++; page.inserted++; page.html = html; } };
  const toggle = {};
  const els = { '#set-about [data-testid="release-check-row"]': row, '#set-about': about, '#set-release-check': toggle };
  let current = settings;
  const sandbox = {
    $: (sel) => els[sel],
    state: { settings },
    api: {
      releaseState: async () => releaseState,
      getSettings: async () => current,
      setSettings: async (patch) => { calls.setSettings.push(JSON.parse(JSON.stringify(patch))); current = { ...current, ...patch }; return current; },
      releaseCheck: async (...a) => { calls.releaseCheck.push(a); return { status: 'off' }; },
    },
    window: { SettingsRelease: loadAbout() },
    t: tIn('en'),
    dateOf: () => '10:42',
    showToast: (...a) => calls.toasts.push(a),
    errMsg: (e) => String(e?.message || e),
  };
  vm.createContext(sandbox);
  vm.runInContext(`${fn[0]}\nthis.renderReleaseCheck = renderReleaseCheck;`, sandbox);
  return { render: () => sandbox.renderReleaseCheck(), toggle, calls, page };
}

test('#171 Settings › About: turning the switch off keeps dismissed and lastCheck, checks at once and redraws one row', async () => {
  const lastCheck = { at: 1764430000000, status: 'update', version: '1.3.0' };
  const settings = { releaseCheck: { enabled: true, dismissed: '1.3.0', lastCheck } };
  const row = loadReleaseCheckRow({ settings, releaseState: { enabled: true, lastCheck, packaged: false } });
  await row.render();
  assert.equal(row.page.rows, 1);
  assert.equal(typeof row.toggle.onchange, 'function', 'the switch is wired');
  await row.toggle.onchange({ target: { checked: false } });
  assert.deepEqual(row.calls.setSettings, [{ releaseCheck: { enabled: false, dismissed: '1.3.0', lastCheck } }]);
  assert.deepEqual(row.calls.releaseCheck, [[true]], 'a fresh check right away');
  assert.equal(row.page.inserted, 2, 'the row is drawn again');
  assert.equal(row.page.rows, 1, 'one row, never two');
  assert.deepEqual(row.calls.toasts, []);
});
