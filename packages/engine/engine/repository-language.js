// @ts-check
// #420: a repository's content language, the `language: <BCP-47>` of its `.craftorio/project.yaml` (en, pt-BR):
// what Craftorio writes into that repository in (issues, PR/MR texts, commit messages, branch names, the
// documents' source file), whatever the person's interface language. Here, in the engine layer, so a run reads its
// worktree's at each turn (run/sessions.js languageSetting); domains/project/project-manifest.js validates the field
// with the same languageTag and lists a wrong value among the manifest's errors.
// - languageTag(value): the trimmed tag when value is a BCP-47 language tag, else null;
// - repositoryLanguage(dir): the tag a checkout's manifest sets, null without one (no file, invalid YAML or value).

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { projectFiles } = require('@craftorio/shared/project-dir');

// a BCP-47 language tag (en, pt-BR, zh-Hant-TW)
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/**
 * @param {unknown} value
 * @returns {string|null}
 */
function languageTag(value) {
  const given = typeof value === 'string' ? value.trim() : '';
  return given && LANGUAGE_TAG.test(given) ? given : null;
}

/**
 * @param {string|null|undefined} dir the repository's folder (a project's, a run's worktree)
 * @returns {string|null}
 */
function repositoryLanguage(dir) {
  if (!dir) return null;
  for (const rel of projectFiles('project.yaml')) {
    let text;
    try { text = fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8'); } catch { continue; }
    try {
      const doc = /** @type {{ language?: unknown }|null} */ (yaml.load(text));
      return doc && typeof doc === 'object' ? languageTag(doc.language) : null;
    } catch { return null; }
  }
  return null;
}

module.exports = {
  languageTag,
  repositoryLanguage,
};
