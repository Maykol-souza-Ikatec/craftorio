// #182 a project's work items on disk (docs/work/<YYYY-MM-DD-name>/), the one place the engine turns an
// id into a folder (the rules are DocModel's, packages/shared/doc-model.js):
// - workItemNames(dir) → the folder names under <dir>/docs/work ([] without the folder);
// - workItemFolder(dir, item) → the folder an id reads: the exact one, else the dated folder of an old
//   undated id (DocModel.pickItem), else the id as given (the plan front's documents, the Product
//   Owner's mockups, the sdlc-record step, the Roadmap's plan status);
// - newWorkItem(dir, name, day?) → the folder a new document of `name` goes to: an existing one of
//   that name, else dated `day` (DocModel.itemFor; a Discovery card's write-doc run).
'use strict';

const fs = require('fs');
const path = require('path');
const DocModel = require('@craftorio/shared/doc-model');

function workItemNames(dir) {
  if (!dir) return [];
  try { return fs.readdirSync(path.join(dir, 'docs', 'work')); } catch { return []; }
}

function workItemFolder(dir, item) {
  const id = String(item ?? '');
  return DocModel.pickItem(workItemNames(dir), id) || id;
}

function newWorkItem(dir, name, day) {
  return DocModel.itemFor(workItemNames(dir), name, day);
}

module.exports = {
  newWorkItem,
  workItemFolder,
  workItemNames,
};
