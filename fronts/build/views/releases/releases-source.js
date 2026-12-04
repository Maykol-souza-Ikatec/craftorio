// @ts-check
// Releases screen (#270): where its data comes from. window.ReleasesSource reads the engine's
// releases:overview (packages/engine/domains/releases/release-overview.js). An engine without that channel
// (an older remote server) is said so: the screen never shows the mock (releases-mock.js, Developer mode's
// "Mock" only) in place of a project's releases. The actions call the engine's release channels from the
// view (releases.js ACTIONS).
/* global api */
(() => {
  const real = () => typeof api !== 'undefined' && typeof api.releasesOverview === 'function';
  window.ReleasesSource = {
    mock: false,
    async load(projectId) {
      if (!real()) throw new Error(t('releases_screen.engine_too_old'));
      return api.releasesOverview(projectId);
    },
    async action(name, payload) { return { ok: true, mock: false, name, payload }; },
  };
})();
