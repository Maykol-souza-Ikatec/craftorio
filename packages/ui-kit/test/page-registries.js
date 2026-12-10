// #245: the page's two registries for a test that runs some of the page's scripts in its own `vm`
// sandbox instead of the whole page (renderer-app-harness.js). Since the app.js split, the run kit and
// the screens register at load what the frame starts at boot (view-registry.js PageBoot) and what other
// modules call by name (actions.js Actions): a script run alone needs both, or its last lines throw.
// - withRegistries(sandbox): adds a fresh, real Actions (actions.js, its own instance per sandbox) and a
//   PageBoot that records the steps (sandbox.PageBoot.steps: [{ phase, name, layer }]) and runs a phase
//   on PageBoot.run(phase), as view-registry.js does; returns the sandbox. Call it before the scripts run
//   (on a plain object or an already created context).
// - pageActions(): a fresh Actions alone (for a sandbox built as a plain object literal).
// - fakePageBoot(): a fresh PageBoot alone.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ACTIONS_SRC = fs.readFileSync(path.join(__dirname, '..', 'actions.js'), 'utf8');

function pageActions() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(ACTIONS_SRC, ctx, { filename: 'actions.js' });
  return ctx.window.Actions;
}

function fakePageBoot() {
  const steps = [];
  return {
    steps,
    register(phase, fn, { layer = 3, name = fn?.name } = {}) { steps.push({ phase, fn, layer, name }); },
    run(phase) {
      for (const s of steps.filter((x) => x.phase === phase).sort((a, b) => a.layer - b.layer)) {
        try { s.fn(); } catch { /* a failing step never stops the others (view-registry.js) */ }
      }
    },
  };
}

function withRegistries(sandbox) {
  const Actions = pageActions();
  const PageBoot = fakePageBoot();
  sandbox.Actions = Actions;
  sandbox.PageBoot = PageBoot;
  if (sandbox.window && sandbox.window !== sandbox) {
    sandbox.window.Actions = Actions;
    sandbox.window.PageBoot = PageBoot;
  }
  return sandbox;
}

module.exports = { fakePageBoot, pageActions, withRegistries };
