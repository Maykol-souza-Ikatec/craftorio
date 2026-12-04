// @ts-check
// Releases screen (#270): where its data comes from. window.ReleasesSource reads the engine's
// releases:overview (packages/engine/domains/releases/release-overview.js); an engine without that channel
// (an older remote server) is said so. The actions call the engine's release channels from the view
// (releases.js ACTIONS).
/* global api */
(() => {
  window.ReleasesSource = {
    async load(projectId) {
      if (typeof api === 'undefined' || typeof api.releasesOverview !== 'function') throw new Error(t('releases_screen.engine_too_old'));
      return api.releasesOverview(projectId);
    },
  };
})();
