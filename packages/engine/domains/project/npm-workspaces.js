// @ts-check
// The folders an npm workspaces root names (#141, shared by the deps cache #599, the project's facts and the
// local preview's monorepo apps; a utility in scripts/layers.js: only fs and path). workspaceFolders(dir, pkg) reads `pkg.workspaces` (an array or
// { packages }) and expands each glob it supports: `<folder>/*` is <folder>'s subfolders (dot folders and
// node_modules aside, as npm does), a plain folder is that folder (not checked: callers read its
// package.json). A leading `./` and trailing slashes are dropped; `..` is refused. Anything else (`*`,
// `**`, `{a,b}`, `!x`) is not expanded and sets `unsupported`: a strict caller (the deps cache) gives up,
// a tolerant one keeps the folders it got.
// → null without a workspaces list, else { dirs: ['packages/a', …] (relative, '/', sorted, unique), unsupported }

const fs = require('fs');
const path = require('path');

const GLOB_CHARS = /[*?!{}[\]]/;

/**
 * @param {string} dir the workspaces root
 * @param {any} pkg its parsed package.json
 * @returns {{ dirs: string[], unsupported: boolean } | null}
 */
function workspaceFolders(dir, pkg) {
  const globs = Array.isArray(pkg?.workspaces) ? pkg.workspaces : pkg?.workspaces?.packages;
  if (!Array.isArray(globs)) return null;
  const dirs = new Set();
  let unsupported = false;
  for (const g of globs) {
    const rel = String(g ?? '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    const star = rel.endsWith('/*');
    const parent = star ? rel.slice(0, -2) : rel;
    if (!parent || GLOB_CHARS.test(parent) || parent.split('/').includes('..') || path.isAbsolute(parent)) { unsupported = true; continue; }
    if (!star) { dirs.add(parent); continue; }
    let list = [];
    try { list = fs.readdirSync(path.join(dir, parent), { withFileTypes: true }); } catch { /* no such folder */ }
    for (const e of list) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') dirs.add(`${parent}/${e.name}`);
  }
  return { dirs: [...dirs].sort(), unsupported };
}

module.exports = {
  workspaceFolders,
};
