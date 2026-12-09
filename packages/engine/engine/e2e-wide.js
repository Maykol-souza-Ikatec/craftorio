// @ts-check
// A change every screen loads (#522): the project's `e2e-suites.json` lists, besides its screen suites,
// the paths that count as "every screen" (`everyScreen`: globs, a `!glob` leaves files out), e.g.
//   "everyScreen": ["packages/shared/**", "packages/ui-kit/*.js", "!**/test/**", "!*.md"]
// A changed file there that no suite's `sources` names reaches every screen: the run's E2E selection
// (scripts/e2e-screens.js selectE2e) takes every suite, and feature.yaml runs its e2e step even when
// the issue got no scenario of its own (the `e2e_wide` template filter). A file a suite names (a model
// one screen reads) stays narrow: that suite only. No e2e-suites.json, or no `everyScreen`: none.
//   everyScreenFiles(root, files)   the changed files that reach every screen, in their order
//   wideChange(root, base)          the same for the files changed since base ([] when git fails)

'use strict';

const fs = require('fs');
const path = require('path');
const { globToRegExp } = require('@craftorio/shared/globs');
const { changedFiles } = require('./affected-tests');

const slash = (f) => String(f).replace(/\\/g, '/');

// { suites, everyScreen } of the project's e2e-suites.json; null without a readable one
function readConfig(root) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(String(root), 'e2e-suites.json'), 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch { return null; }
}

/** The files of `files` that reach every screen (`everyScreen`, not left out, named by no suite). */
function everyScreenFiles(root, files = []) {
  const config = root ? readConfig(root) : null;
  const globs = Array.isArray(config?.everyScreen) ? config.everyScreen.map(String) : [];
  const take = globs.filter((g) => !g.startsWith('!')).map((g) => globToRegExp(g));
  if (!take.length) return [];
  const leave = globs.filter((g) => g.startsWith('!')).map((g) => globToRegExp(g.slice(1)));
  const named = (Array.isArray(config.suites) ? config.suites : []).flatMap((s) => (s.sources || []).map((g) => globToRegExp(g)));
  return files.map(slash).filter((f) => take.some((re) => re.test(f))
    && !leave.some((re) => re.test(f))
    && !named.some((re) => re.test(f)));
}

/** The files changed since `base` that reach every screen; [] without a folder, a base, or when git fails. */
function wideChange(root, base) {
  if (!root || !base || !fs.existsSync(String(root))) return [];
  if (!readConfig(root)?.everyScreen) return [];
  let files;
  try { files = changedFiles(String(root), String(base)); } catch { return []; }
  return everyScreenFiles(root, files);
}

module.exports = { everyScreenFiles, wideChange };
