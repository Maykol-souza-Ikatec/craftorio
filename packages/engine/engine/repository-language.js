// @ts-check
// #420: a repository's content language, the `language: <BCP-47>` of its `.craftorio/project.yaml` (en, pt-BR):
// what Craftorio writes into that repository in (issues, PR/MR texts, commit messages, branch names, the
// documents' source file when it is English), whatever the person's interface language. Here, in the engine
// layer, so a run reads its worktree's (run/sessions.js languageSetting, once per folder);
// domains/project/project-manifest.js validates the field with the same languageTag and supportedLanguage and
// lists a wrong value among the manifest's errors.
// - languageTag(value): the trimmed tag when value is a BCP-47 language tag (any case: EN, pt-br), else null;
// - supportedLanguage(tag): whether Craftorio writes in that tag's language (shared/language.js LANGUAGES, by
//   primary subtag: pt-PT is written as Português (Brasil), the closest one);
// - repositoryLanguage(dir): the tag a checkout's manifest sets, null without one (no file, invalid YAML, not a
//   tag, or a language Craftorio does not write in).

const Language = require('@craftorio/shared/language');
const { projectDocument } = require('./project-document');

// a BCP-47 language tag (en, pt-BR, zh-Hant-TW); BCP-47 is case-insensitive
const LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

/**
 * @param {unknown} value
 * @returns {string|null}
 */
function languageTag(value) {
  const given = typeof value === 'string' ? value.trim() : '';
  return given && LANGUAGE_TAG.test(given) ? given : null;
}

/** @param {string} tag */
const supportedLanguage = (tag) => Language.repositoryCode(tag) != null;

/**
 * @param {string|null|undefined} dir the repository's folder (a project's, a run's worktree)
 * @returns {string|null}
 */
function repositoryLanguage(dir) {
  const tag = languageTag(projectDocument(dir)?.language);
  return tag && supportedLanguage(tag) ? tag : null;
}

module.exports = {
  languageTag,
  repositoryLanguage,
  supportedLanguage,
};
