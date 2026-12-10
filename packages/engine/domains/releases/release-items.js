// #312 the initiatives a shipped release holds an issue of: `releaseItems(dir, { issues, version, folder })` → the
// item names under <dir>/<folder> (the documents' location, docs/work by default) whose intent.md lists one of the
// release's `issues` in its front matter (work-item.js listedIssues, findItemByIssue's matching rule: every item,
// not only the first). An issue-only item (no intent.md) and a project with no documents folder give none; an
// initiative already `stage: released` with this `release:` is skipped. The release service chains one
// sdlc-release per item (chain-model.js releaseThens, service/areas/releases.js afterRelease).
// @ts-check
'use strict';

const fs = require('fs');
const path = require('path');
const DocModel = require('@craftorio/shared/doc-model');
const {
  DOCS_FOLDER,
  folderPath,
  issueKey,
  listedIssues,
  sameIssue,
  workItemNames,
} = require('../../engine/work-item');

const unquote = (/** @type {unknown} */ v) => String(v ?? '').trim().replace(/^["']|["']$/g, '').trim();

/**
 * @param {string | null | undefined} dir the documents repository
 * @param {{ issues?: unknown[], version?: string, folder?: string }} [opts]
 * @returns {string[]}
 */
function releaseItems(dir, { issues = [], version = '', folder = DOCS_FOLDER } = {}) {
  const keys = (Array.isArray(issues) ? issues : []).map(issueKey).filter((k) => k !== null);
  if (!dir || !keys.length) return [];
  const want = unquote(version);
  const out = [];
  for (const name of workItemNames(dir, folder)) {
    if (!DocModel.isItemName(name)) continue;
    let text = '';
    try { text = fs.readFileSync(path.join(folderPath(dir, folder), name, 'intent.md'), 'utf8'); } catch { continue; }
    if (!listedIssues(text).some((e) => keys.some((k) => sameIssue(e, k)))) continue;
    const fm = DocModel.frontMatter(text);
    if (want && unquote(fm.stage) === 'released' && unquote(fm.release) === want) continue;
    out.push(name);
  }
  return out;
}

module.exports = {
  releaseItems,
};
