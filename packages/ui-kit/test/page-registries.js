// #245: the page's two registries for a test that runs some of the page's scripts in its own `vm`
// sandbox instead of the whole page (renderer-app-harness.js). Since the app.js split, the run kit and
// the screens register at load what the frame starts at boot (page-boot.js PageBoot) and what other
// modules call by name (actions.js Actions): a script run alone needs both, or its last lines throw.
// - withRegistries(sandbox): adds a fresh, real Actions (actions.js) and a fresh, real PageBoot
//   (page-boot.js), their own instances per sandbox; returns the sandbox. Call it before the scripts run
//   (on a plain object or an already created context).
// - pageActions(): a fresh Actions alone (for a sandbox built as a plain object literal).
// - pageBoot(): a fresh PageBoot alone.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withIcons } = require('./kit-icons');

const ACTIONS_SRC = fs.readFileSync(path.join(__dirname, '..', 'actions.js'), 'utf8');
const PAGE_BOOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'page-boot.js'), 'utf8');

/** Runs a registry's browser file in a context of its own and returns what it puts on `window`. */
function loadRegistry(src, filename, name) {
  const ctx = { window: {}, console };
  vm.createContext(withIcons(ctx));
  vm.runInContext(src, ctx, { filename });
  return ctx.window[name];
}

function pageActions() {
  return loadRegistry(ACTIONS_SRC, 'actions.js', 'Actions');
}

function pageBoot() {
  return loadRegistry(PAGE_BOOT_SRC, 'page-boot.js', 'PageBoot');
}

function withRegistries(sandbox) {
  const Actions = pageActions();
  const PageBoot = pageBoot();
  sandbox.Actions = Actions;
  sandbox.PageBoot = PageBoot;
  if (sandbox.window && sandbox.window !== sandbox) {
    sandbox.window.Actions = Actions;
    sandbox.window.PageBoot = PageBoot;
  }
  return sandbox;
}

module.exports = { pageActions, pageBoot, withRegistries };
