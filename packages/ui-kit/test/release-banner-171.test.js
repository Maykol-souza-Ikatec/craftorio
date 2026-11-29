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

const loadBanner = () => require('../release-banner');
const loadAbout = () => require('../views/settings/settings-release');
const tIn = (lang) => (key, params) => i18n.t(key, params, lang);
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'i18n', `${lang}.json`), 'utf8'));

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
