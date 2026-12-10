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

/**
 * The paused banner of a stage whose item failed or ended partial (#548): { error, errorKey, errorParams }.
 * @param {string} stage the stage's name
 * @param {string} items the item's issue refs
 * @param {{ status?: string, error?: string }} item
 */
function pausedBanner(stage, items, item) {
  const partial = item.status === 'partial';
  const how = partial ? 'ended with tasks not done' : 'failed';
  const error = `${stage}: ${items} ${how}. Resume its run, retry or skip the item, or stop the roadmap. ${item.error || ''}`.trim();
  const params = { stage, items, ...(item.error ? { error: item.error } : {}) };
  return { error, ...said(`paused_${partial ? 'partial' : 'failed'}${item.error ? '_error' : ''}`, params) };
}

module.exports = {
  pausedBanner,
  said,
};
