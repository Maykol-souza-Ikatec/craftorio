// @ts-check
// #245 the boot registry: the frame (app.js init) never names a part of a layer above it. The run kit
// and the screens register what they start at a phase of the boot, as their script loads; app.js's
// init runs each phase's list in layer order (3 the run kit, 4 the screens; then the order they
// registered in), and a step that throws is logged without stopping the ones after it. The phases, in
// the order init runs them:
//   'start'   the page's controls are wired: the drawers, widgets and timers (before the first read)
//   'runs'    the workspace, settings and runs in progress are read (the code banner)
//   'home'    Home is drawn (#389: the slow reads it deferred)
//   'opened'  the start view the app asked for is open (the first-run Setup)
//   'ready'   last (the Start drawer's CLI status)
//   PageBoot.register(phase, fn, { layer, name })   PageBoot.run(phase)
// What the frame calls later (a run event, the header, Esc) goes through actions.js instead: the run kit
// registers its functions by name (Actions.register) and app.js calls them (Actions.call).
// load: early (PageBoot exists before app.js and the scripts that register)
// Browser: window.PageBoot; Node: module.exports (no DOM: tested alone, like actions.js).
(function (/** @type {any} */ root) {
  /** @type {{ phase: string, fn: () => void, layer: number, name: string, at: number }[]} */
  const bootSteps = [];
  const PageBoot = {
    /**
     * @param {string} phase
     * @param {() => void} fn
     * @param {{ layer?: number, name?: string }} [opts]
     */
    register(phase, fn, { layer = 3, name = fn.name } = {}) {
      bootSteps.push({ phase, fn, layer, name, at: bootSteps.length });
    },
    /** @param {string} phase */
    run(phase) {
      const steps = bootSteps.filter((s) => s.phase === phase).sort((a, b) => a.layer - b.layer || a.at - b.at);
      for (const s of steps) {
        try { s.fn(); } catch (e) { console.error(`boot ${phase}: ${s.name || 'a step'} failed`, e); }
      }
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = PageBoot;
  else root.PageBoot = PageBoot;
})(typeof window !== 'undefined' ? window : globalThis);
