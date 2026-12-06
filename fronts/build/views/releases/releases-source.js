// @ts-check
// Releases screen (#270): where its data comes from. window.ReleasesSource reads the engine's
// releases:overview (packages/engine/domains/releases/release-overview.js); an engine without that channel
// (an older remote server) is said so. The actions call the engine's release channels from the view
// (releases.js ACTIONS).
/* global api */
(() => {
  window.ReleasesSource = {
    // refresh (#274): the project's existing releases read again from its platform at once
    async load(projectId, refresh = false) {
      if (typeof api === 'undefined' || typeof api.releasesOverview !== 'function') throw new Error(t('releases_screen.engine_too_old'));
      return refresh ? api.releasesOverview(projectId, true) : api.releasesOverview(projectId);
    },
    // #286: the release process read from the project's files (releases:analysis, read-only and offline); null
    // when the engine lacks the channel or the folder can't be read (the card is then left out)
    async loadProcess(projectId) {
      if (typeof api === 'undefined' || typeof api.releaseAnalysis !== 'function') return null;
      return Promise.resolve().then(() => api.releaseAnalysis(projectId)).catch(() => null);
    },
  };
})();
