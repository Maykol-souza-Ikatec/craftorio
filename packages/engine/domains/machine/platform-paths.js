// The one rule to compare paths (#318): case-insensitive on Windows and macOS (default APFS/HFS+),
// case-sensitive on Linux. `pathKey` resolves the path with the platform's own `path` flavour
// (so slashes and a trailing separator do not matter) and lower-cases it where the file system
// ignores case; on Windows it is the key packages/engine/domains/workspace/store.js and apps/desktop/host/permissions.js always used.
// `platform` defaults to process.platform (tests pass another one).
const path = require('path');

const caseInsensitive = (platform) => platform === 'win32' || platform === 'darwin';

/**
 * @param {string | null | undefined} p
 * @param {string} [platform]
 * @returns {string}
 */
function pathKey(p, platform = process.platform) {
  const flavour = platform === 'win32' ? path.win32 : path.posix;
  const resolved = flavour.resolve(String(p || ''));
  return caseInsensitive(platform) ? resolved.toLowerCase() : resolved;
}

/**
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 * @param {string} [platform]
 * @returns {boolean}
 */
const samePath = (a, b, platform = process.platform) => pathKey(a, platform) === pathKey(b, platform);

// whether `dir` is `root` or a path inside it (never one escaping it); strict: inside only, not the root itself
/**
 * @param {string} dir
 * @param {string} root
 * @param {{ strict?: boolean, platform?: string }} [opts]
 * @returns {boolean}
 */
function insideFolder(dir, root, { strict = false, platform = process.platform } = {}) {
  const flavour = platform === 'win32' ? path.win32 : path.posix;
  const rel = flavour.relative(pathKey(root, platform), pathKey(dir, platform));
  if (rel === '') return !strict;
  return !rel.startsWith('..') && !flavour.isAbsolute(rel);
}

// The OS's per-user app data folder (#318; shared since #196 by speech.js modelsDir and tool-download.js
// toolsBinDir): %APPDATA% on Windows, ~/Library/Application Support on macOS, $XDG_CONFIG_HOME or ~/.config on Linux.
function appDataBase({ platform, env, home }) {
  if (platform === 'win32') return env.APPDATA || path.win32.join(home, '.config');
  if (platform === 'darwin') return path.posix.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || path.posix.join(home, '.config');
}

module.exports = {
  appDataBase,
  caseInsensitive,
  insideFolder,
  pathKey,
  samePath,
};
