// @ts-check
// npm's `allowScripts` of a package.json: the one rule for which install scripts a project approves, shared by
// the app's own update (domains/workspace/app-update.js approvedScripts, #279) and a run's deps cache
// (domains/security/dependency-guard.js projectApprovedScripts, #232).
// - approvedScriptSpecs(text): the keys set to `true` in the `allowScripts` object of a package.json's text, as npm
//   specs (`node-pty` or `node-pty@1.1.0`, maybe scoped), in the file's order; [] for unreadable JSON, no
//   allowScripts, an array, or a key that is not a package spec.

'use strict';

// an allowScripts key: a package name, maybe scoped, maybe with its version ("node-pty@1.1.0")
const SCRIPT_SPEC = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.+-]+)?$/i;

/**
 * The packages whose lifecycle scripts a package.json's `allowScripts` approves (`true`), as npm specs.
 * @param {string} text the package.json's content
 * @returns {string[]}
 */
function approvedScriptSpecs(text) {
  let allow;
  try { allow = JSON.parse(String(text)).allowScripts; } catch { return []; }
  if (!allow || typeof allow !== 'object' || Array.isArray(allow)) return [];
  return Object.entries(allow).filter(([spec, ok]) => ok === true && SCRIPT_SPEC.test(spec)).map(([spec]) => spec);
}

module.exports = {
  approvedScriptSpecs,
  SCRIPT_SPEC,
};
