// @ts-check
// An npm lock's installed packages (#166), the one reader of package-lock.json's `packages` entries shared by the
// run's dependency check (domains/security/dependency-guard.js) and the dependency cache's allowed install scripts
// (engine/deps-cache.js). A low-level utility (scripts/layers.js ENGINE_ROOT_UTILITIES): it requires nothing.
// - LOCK_PREFIX: 'node_modules/', the prefix of an installed package's key;
// - lockEntries(packages): one entry per installed package (links and entries without a version skipped).

'use strict';

const LOCK_PREFIX = 'node_modules/';

/**
 * An npm lock's installed packages (`packages` of a v2/v3 lock; links and entries without a version skipped), one
 * per entry: `folder` the name it is installed under (the key after the last node_modules/), `name` the real
 * package (the entry's `name`, which npm writes for an alias: `"node_modules/lodash": { "name": "evil" }` for
 * `lodash@npm:evil`), `resolved` where it came from.
 * @param {any} packages
 * @returns {{ name: string, folder: string, version: string, hasInstallScript: boolean, resolved: string | null }[]}
 */
function lockEntries(packages) {
  const out = [];
  for (const [key, e] of Object.entries(packages && typeof packages === 'object' ? packages : {})) {
    const at = key.lastIndexOf(LOCK_PREFIX);
    if (at < 0 || !e || e.link || !e.version) continue;
    const folder = key.slice(at + LOCK_PREFIX.length);
    const name = typeof e.name === 'string' && e.name ? e.name : folder;
    out.push({ name, folder, version: String(e.version), hasInstallScript: !!e.hasInstallScript, resolved: typeof e.resolved === 'string' ? e.resolved : null });
  }
  return out;
}

module.exports = {
  LOCK_PREFIX,
  lockEntries,
};
