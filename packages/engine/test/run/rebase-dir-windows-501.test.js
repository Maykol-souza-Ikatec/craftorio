// #501: worktree.rebaseDirIn (packages/engine/engine/worktree.js) on Windows: git's
// `rev-parse --absolute-git-dir` spells the git dir with forward slashes (C:/Users/...), and the
// rebase folder found in it keeps that spelling, so its parent is the git dir git names
// (test/rebase-dir-252.test.js compares them on a Windows checkout). Simulated on any machine: a fresh
// copy of worktree.js gets path.win32 and an fs that sees one rebase folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const WORKTREE = require.resolve('../../engine/worktree');
const GIT_DIR = 'C:/Users/runner/repo/.git/worktrees/run1';

// worktree.js as loaded on Windows, where only `<GIT_DIR>/rebase-merge` exists, in either spelling
function windowsWorktree() {
  const rebaseFolder = `${GIT_DIR}/rebase-merge`.toLowerCase();
  const winFs = { ...fs, existsSync: (p) => String(p).replace(/\\/g, '/').toLowerCase() === rebaseFolder };
  const cached = require.cache[WORKTREE];
  const original = Module.prototype.require;
  delete require.cache[WORKTREE];
  Module.prototype.require = function (id) {
    if (this.filename === WORKTREE && id === 'path') return path.win32;
    if (this.filename === WORKTREE && id === 'fs') return winFs;
    return original.apply(this, arguments);
  };
  try {
    return require(WORKTREE);
  } finally {
    Module.prototype.require = original;
    if (cached) require.cache[WORKTREE] = cached;
    else delete require.cache[WORKTREE];
  }
}

test('#501 worktree.rebaseDirIn keeps git\'s forward-slash spelling of a Windows git dir', () => {
  const worktree = windowsWorktree();
  const found = worktree.rebaseDirIn(GIT_DIR);
  assert.ok(found, 'the rebase in progress is found');
  assert.equal(path.win32.dirname(found), GIT_DIR, 'the rebase folder is in the git dir git names, spelled as git spells it');
  assert.equal(worktree.rebaseDirIn(GIT_DIR.replace(/\//g, '\\')), `${GIT_DIR.replace(/\//g, '\\')}\\rebase-merge`, 'a backslash git dir keeps its backslashes');
});
