// @ts-check
// The "new version" banner of the stable branch's release check (#171): drawn by code-banner.js
// (checkRelease) from the app-update:release-check result.
// - html(release, { t, canUpdate }): "New version X.Y.Z available", that version's CHANGELOG entry
//   (escaped text), Update now (data-testid="release-update") and Later (data-testid="release-later"); a
//   packaged app gets a Download link to the release page (data-testid="release-download") instead of
//   Update now; `canUpdate: false` (a host that cannot restart itself, the browser) leaves Update now out.
// - due(release, dismissedVersion): only a new version ('update' or 'download') that Later did not
//   hide (settings.releaseCheck.dismissed); a failed check ('error') says nothing.
// UMD like menu.js: module.exports under Node (the tests), window.ReleaseBanner in the page.
(function (root) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function due(release, dismissedVersion) {
    if (!release || !['update', 'download'].includes(release.status) || !release.version) return false;
    return release.version !== dismissedVersion;
  }

  function html(release, { t, canUpdate = true }) {
    const r = release || {};
    const download = r.status === 'download';
    const changelog = String(r.changelog || '').trim();
    const action = download
      ? `<a class="btn sm primary" data-testid="release-download" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(t('release.download'))}</a>`
      : !canUpdate ? ''
      : '<button class="btn sm primary" type="button" data-testid="release-update" data-release="update">'
        + `${esc(t('release.update_now'))}</button>`;
    return `<div class="code-banner release-banner" role="status" data-testid="release-banner">
    <span class="release-banner-text"><b class="release-banner-title">${esc(t('release.new_version', { version: r.version }))}</b>${changelog ? `
      <span class="release-banner-changelog" aria-label="${esc(t('release.changelog'))}">${esc(changelog)}</span>` : ''}</span>
    ${action}
    <button class="btn sm ghost" type="button" data-testid="release-later" data-release="later" title="${esc(t('release.later_tip'))}">${esc(t('release.later'))}</button>
  </div>`;
  }

  const api = {
    due,
    html,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReleaseBanner = api;
})(typeof window !== 'undefined' ? window : globalThis);
