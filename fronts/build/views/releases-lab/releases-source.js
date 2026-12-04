// @ts-check
// Releases LAB (proto/2): where the screen's data comes from. window.ReleasesSource reads the engine's
// releases:overview (packages/engine/domains/releases/release-overview.js); an engine without that
// channel (an older server) gets the mock (window.ReleasesMock, releases-mock.js), same shapes.
// The actions call the engine's release channels from the view (releases-lab.js ACTIONS); `action` here is
// the mock's answer only (a prototype toast).
/* global api */
(() => {
  const real = () => typeof api !== 'undefined' && typeof api.releasesOverview === 'function';
  window.ReleasesSource = {
    get mock() { return !real(); },
    load(projectId) { return real() ? api.releasesOverview(projectId) : window.ReleasesMock.load(projectId); },
    async action(name, payload) { return { ok: true, mock: true, name, payload }; },
  };
})();
