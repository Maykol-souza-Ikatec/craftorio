// @ts-check
// Settings › About's release check row (#171, packages/engine/domains/workspace/release-check.js): the
// check's on/off switch (data-testid="release-check-switch", saves settings.releaseCheck.enabled; on by
// default on the stable branch) and the last check's time and result (data-testid="release-check-last").
// - html(state, { t, when }): `state` is the app-update:release-state result { enabled, lastCheck:
//   { at, status, version } | null }; `when(at)` formats the time (settings.js passes dateOf, the
//   workspace's time zone), a short local date and time by default.
// UMD like menu.js: module.exports under Node (the tests), window.SettingsRelease in the page.
(function (root) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const defaultWhen = (at) => new Date(at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });

  // The last check in one line: its time and its result, or "Not checked yet"
  function lastText(lastCheck, { t, when = defaultWhen }) {
    if (!lastCheck || !lastCheck.at) return t('settings.release.never');
    const s = lastCheck.status;
    const result = (s === 'update' || s === 'download') && lastCheck.version ? t('release.new_version', { version: lastCheck.version })
      : s === 'error' ? t('settings.release.failed') : t('settings.release.up_to_date');
    return t('settings.release.last_check', { when: when(lastCheck.at), result });
  }

  function html(state, { t, when }) {
    const s = state || {};
    const title = t('settings.release.title');
    return `<div class="s-row" data-testid="release-check-row">
      <div class="s-label"><b>${esc(title)}</b>
        <span>${esc(t('settings.release.help'))}</span>
        <span class="muted small" data-testid="release-check-last">${esc(lastText(s.lastCheck, { t, when }))}</span>
      </div>
      <label class="switch"><input type="checkbox" id="set-release-check" data-testid="release-check-switch" aria-label="${esc(title)}"${s.enabled ? ' checked' : ''} /><span></span></label>
    </div>`;
  }

  const api = {
    html,
    lastText,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SettingsRelease = api;
})(typeof window !== 'undefined' ? window : globalThis);
