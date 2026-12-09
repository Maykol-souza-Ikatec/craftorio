// @ts-check
// The catalog key of a line the roadmap writes in English (#519): an item's or the roadmap's `error` ("Skipped by
// the owner.", "Every issue is closed.", the paused banner) names `errorKey` (roadmap_text.<key> in
// packages/shared/i18n/) and its `errorParams`; the screens (fronts/build/views/backlog/backlog-roadmap.js) show the
// key's text in the interface language while `error` is still that key's English, and `error` stays English for logs.

/**
 * { errorKey, errorParams? } for roadmap_text.<key>.
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 */
const said = (key, params) => ({ errorKey: `roadmap_text.${key}`, ...(params ? { errorParams: params } : {}) });

module.exports = { said };
