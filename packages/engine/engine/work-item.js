// #182 a project's work items on disk (docs/work/<YYYY-MM-DD-name>/), the one place the engine turns an
// id into a folder (the rules are DocModel's, packages/shared/doc-model.js):
// - workItemNames(dir) → the folder names under <dir>/docs/work ([] without the folder);
// - workItemFolder(dir, item) → the folder an id reads: the exact one, else the dated folder of an old
//   undated id (DocModel.pickItem), else the id as given (the plan front's documents, the Product
//   Owner's mockups, the sdlc-record step, the Roadmap's plan status);
// - newWorkItem(dir, name, day?) → the folder a new document of `name` goes to: an existing one of
//   that name, else dated `day` (DocModel.itemFor; a Discovery card's write-doc run).
// @ts-check
'use strict';

const fs = require('fs');
const path = require('path');
const DocModel = require('@craftorio/shared/doc-model');

// #259 the documents folder relative to the repository: docs/work by default, `intents` for a separate
// documents repository (packages/engine/domains/project/docs-location.js)
const DOCS_FOLDER = 'docs/work';
const folderPath = (dir, folder) => path.join(dir, ...String(folder || DOCS_FOLDER).split('/'));

/** @param {string | null | undefined} dir @param {string} [folder] @returns {string[]} */
function workItemNames(dir, folder = DOCS_FOLDER) {
  if (!dir) return [];
  try { return fs.readdirSync(folderPath(dir, folder)); } catch { return []; }
}

/** @param {string | null | undefined} dir @param {unknown} item @param {string} [folder] @returns {string} */
function workItemFolder(dir, item, folder = DOCS_FOLDER) {
  const id = String(item ?? '');
  return DocModel.pickItem(workItemNames(dir, folder), id) || id;
}

/** @param {string | null | undefined} dir @param {string} name @param {string} [day] @param {string} [folder] @returns {string} */
function newWorkItem(dir, name, day, folder = DOCS_FOLDER) {
  return DocModel.itemFor(workItemNames(dir, folder), name, day);
}

module.exports = {
  DOCS_FOLDER,
  newWorkItem,
  workItemFolder,
  workItemNames,
};
