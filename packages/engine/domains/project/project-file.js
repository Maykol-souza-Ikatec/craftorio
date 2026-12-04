// @ts-check
// A project file for the read-only file view (#256, #257; service channel project:readFile): the file as it was at
// an analysis's commit, so the analysis's line ranges match, and whether it changed since or is gone.
// readProjectFile(folder, file, { commit }) → { file (relative, '/'), text, changed, atCommit, missing? }:
// - only a file inside the project folder (a relative `../x`, an absolute path elsewhere or a symlink leading out
//   throws an Error with `outside: true`);
// - `text`: `git show <commit>:./<file>` read whole (never trimmed: the final newline stays), or the working tree's
//   file when there is no commit or git cannot read it there (then `changed` is false and `atCommit` false:
//   the view says the analysis's version could not be read, its lines may differ);
// - `changed`: the working tree's file differs from the commit's; `missing: true` when it is no longer in the folder.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { insideFolder } = require('../machine/platform-paths');
const { engineGitEnv, withSafeGit } = require('../../engine/engine-git');

const COMMIT = /^[0-9a-f]{7,64}$/i;

const lf = (s) => s.replace(/\r\n/g, '\n');
const outside = () => Object.assign(new Error('The file is outside the project folder.'), { outside: true });

// the file at `commit` (a buffer read as utf8), or null when git cannot read it there
function showAt(folder, commit, rel) {
  return new Promise((resolve) => {
    execFile('git', withSafeGit(['show', `${commit}:./${rel}`]), { env: engineGitEnv(), cwd: folder, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, windowsHide: true },
      (err, out) => resolve(err ? null : out.toString('utf8')));
  });
}

async function readProjectFile(folder, file, { commit = null } = {}) {
  const full = path.resolve(folder, String(file || ''));
  if (!insideFolder(full, folder, { strict: true })) throw outside();
  const missing = !fs.existsSync(full);
  // a symlink inside the folder that leads out of it is outside too
  if (!missing && !insideFolder(fs.realpathSync(full), fs.realpathSync(folder), { strict: true })) throw outside();
  if (!missing && !fs.statSync(full).isFile()) throw new Error(`Not a file: ${file}`);
  const rel = path.relative(folder, full).split(path.sep).join('/');
  const committed = commit && COMMIT.test(String(commit)) ? await showAt(folder, String(commit), rel) : null;
  const working = missing ? null : fs.readFileSync(full, 'utf8');
  return {
    file: rel,
    text: committed ?? working ?? '',
    // line endings aside (core.autocrlf checks a file out with CRLF on Windows)
    changed: committed != null && working != null && lf(working) !== lf(committed),
    atCommit: committed != null,
    ...(missing ? { missing: true } : {}),
  };
}

// #256: one file of the project's folder as it is now, for the Security tab's read-only file view
// (projects:read-file). Only a relative path inside the folder: an absolute path, a ".." escape or a link pointing
// outside is refused (throws); a file that is not there (or a folder) is { missing: true }, never an error. At most
// MAX_BYTES are read ({ truncated: true } past it); a file holding a NUL byte is { binary: true } with no text.
const MAX_BYTES = 1024 * 1024;

/**
 * @param {string} folder the project's folder
 * @param {string} rel the file, relative to the folder (forward or back slashes)
 * @param {{ maxBytes?: number }} [opts]
 * @returns {{ text: string, missing: boolean, truncated: boolean, binary: boolean }}
 */
function readProjectFolderFile(folder, rel, { maxBytes = MAX_BYTES } = {}) {
  const name = String(rel || '').trim();
  if (!name || path.posix.isAbsolute(name) || path.win32.isAbsolute(name)) throw new Error(`${name || '(no file)'} is not a path inside the project's folder.`);
  const root = fs.realpathSync(folder);
  const full = path.resolve(root, name);
  if (!insideFolder(full, root, { strict: true })) throw new Error(`${name} is outside the project's folder.`);
  const none = { text: '', missing: true, truncated: false, binary: false };
  if (!fs.existsSync(full)) return none;
  // a link inside the folder may point outside it
  const real = fs.realpathSync(full);
  if (!insideFolder(real, root, { strict: true })) throw new Error(`${name} is outside the project's folder.`);
  const st = fs.statSync(real);
  if (!st.isFile()) return none;
  const buf = Buffer.alloc(Math.min(maxBytes, st.size));
  const fd = fs.openSync(real, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
  if (buf.includes(0)) return { text: '', missing: false, truncated: false, binary: true };
  return { text: buf.toString('utf8'), missing: false, truncated: st.size > buf.length, binary: false };
}

module.exports = {
  MAX_BYTES,
  readProjectFile,
  readProjectFolderFile,
};
