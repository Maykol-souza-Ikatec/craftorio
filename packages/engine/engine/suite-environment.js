// @ts-check
// #232: a suite red that is the environment's, not the code's: a failure names a missing native module
// ("Failed to load native module", "Cannot find module …/*.node") of a package whose install script was
// blocked (deps.ready's `scripts_blocked`, name@version; engine/deps-cache.js). The package comes from a
// node_modules path of the error (its require stack too).
// - environmentFailure(failures, blocked) → { failure_kind: 'environment', cause } for runSuite's output, or
//   {} (nothing blocked, no such failure: a missing native module of a package that ran its script stays a
//   test failure). The AI Development heroes route it to their check_environment gate.
// - blockedScriptsOf(run): the run's worktree's blocked install scripts (run.deps.worktree, run/checkout.js
//   prepareDeps), what runSuite's `blockedScripts` gets; [] before the dependencies are ready.

'use strict';

const NATIVE_MISSING = /Failed to load native module|Cannot find module ['"][^'"]*\.node['"]/;
const PACKAGE_PATH = /node_modules\/((?:@[^/\s'"]+\/)?[^/\s'"]+)\//g;

// 'node-pty@1.1.0' → 'node-pty', '@scope/pkg@2.0.0' → '@scope/pkg'
const nameOf = (spec) => String(spec).replace(/(.)@[^@]*$/, '$1');

/**
 * @param {Array<{ error?: string }>} failures
 * @param {string[]} blocked
 * @returns {{ failure_kind?: string, cause?: string }}
 */
function environmentFailure(failures, blocked) {
  if (!failures?.length || !blocked?.length) return {};
  const names = new Set(blocked.map(nameOf));
  const found = new Set();
  for (const f of failures) {
    const error = String(f.error || '').replace(/\\/g, '/');
    if (!NATIVE_MISSING.test(error)) continue;
    for (const m of error.matchAll(PACKAGE_PATH)) if (names.has(m[1])) found.add(m[1]);
  }
  if (!found.size) return {};
  return {
    failure_kind: 'environment',
    cause: `${[...found].sort().join(', ')}: the install script was blocked, so the native module was never built. Allow it at a dependency gate (the workspace's security/install-scripts.json) or approve "<name>@<version>": true in the base branch's package.json allowScripts, then retry.`,
  };
}

/** @param {any} run @returns {string[]} */
const blockedScriptsOf = (run) => run?.deps?.worktree?.scripts_blocked || [];

module.exports = {
  blockedScriptsOf,
  environmentFailure,
};
