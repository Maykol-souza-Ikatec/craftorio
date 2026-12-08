// @ts-check
// #420: a checkout's `.craftorio/project.yaml` as a plain YAML document, for the engine layer's small readers
// (conventional-commits.js commitConvention, repository-language.js repositoryLanguage), which may not call
// domains/project/project-manifest.js readManifest (scripts/layers.js).
// - projectDocument(dir): the first project.yaml found (projectFiles order) parsed, an object; null without one,
//   with invalid YAML or a document that is not a mapping.

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { projectFiles } = require('@craftorio/shared/project-dir');

/**
 * @param {string|null|undefined} dir the repository's folder (a project's, a run's worktree)
 * @returns {Record<string, unknown>|null}
 */
function projectDocument(dir) {
  if (!dir) return null;
  for (const rel of projectFiles('project.yaml')) {
    const file = path.join(dir, ...rel.split('/'));
    if (!fs.existsSync(file)) continue;
    try {
      const doc = yaml.load(fs.readFileSync(file, 'utf8'));
      return doc && typeof doc === 'object' && !Array.isArray(doc) ? /** @type {Record<string, unknown>} */ (doc) : null;
    } catch { return null; }
  }
  return null;
}

module.exports = {
  projectDocument,
};
