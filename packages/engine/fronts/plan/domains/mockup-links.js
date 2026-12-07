// #346 linking a mockup to a document (the Mockups editor's Mais › Vincular a um documento, design frame Ch of
// craftorio-docs assets/issues/mockups-redesign/): the documents the picker lists and the link a screen keeps.
// - specScreens(markdown) → [{ name, reqs }]: the screens of a spec's "Screens and mockups" section (pt-BR "Telas e
//   mockups"), one per `### <name>` heading, each with the requirement ids (R1, R2…) its block names;
// - requirementIds(markdown) → ['R1', …]: the requirements the spec defines (its labelled paragraphs, DocModel.sections),
//   in order (the picker's chips; a screen's own ids still come from mentions inside its block);
// - listDocuments(repo, { folder }) → [{ item, doc: 'intent' | 'spec', kind, title, status, accepted, file,
//   screens, reqs }]: every work item's intent and spec (docs.js listItems), a spec with its screens and ids;
// - cleanLink(link, documents) → the link a screen keeps ({ item, doc, kind, title, file, screen, newScreen, reqs,
//   commit, version, review, linkedAt }); `review: true` when the spec is already past its gate (signed off,
//   DocModel.isAcceptedStatus): the link goes in as
//   a change to review and the accepted spec's file is never written (the spec side of the link is #334's).
// Service: packages/engine/fronts/plan/channels/mockups.js (mockups:documents, mockups:link).
// @ts-check

const fs = require('fs');
const path = require('path');
const DocModel = require('@craftorio/shared/doc-model');
const docs = require('./docs');

const SCREENS = /^##\s+(screens and mockups|telas e mockups)\s*$/i;
const REQ = /\bR\d+\b/g;
const KINDS = { intent: 'Intent', spec: 'Spec' };

/** @typedef {{ name: string, reqs: string[] }} SpecScreen */
/**
 * @typedef {{ item: string, doc: 'intent' | 'spec', kind: string, title: string, status: string,
 *   accepted: boolean, file: string, screens: SpecScreen[], reqs: string[] }} LinkDocument
 */

/** @param {string[]} list */
const uniq = (list) => [...new Set(list)];

/** @param {string} [markdown] @returns {SpecScreen[]} */
function specScreens(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const at = lines.findIndex((l) => SCREENS.test(l.trim()));
  if (at < 0) return [];
  /** @type {SpecScreen[]} */
  const screens = [];
  for (const line of lines.slice(at + 1)) {
    if (/^##\s/.test(line)) break;
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading) screens.push({ name: heading[1].replace(/^(screen|tela)\s*[·:-]\s*/i, ''), reqs: [] });
    else if (screens.length) screens[screens.length - 1].reqs.push(...(line.match(REQ) || []));
  }
  return screens.map((s) => ({ ...s, reqs: uniq(s.reqs) }));
}

// the requirements the spec itself defines: its labelled paragraphs (DocModel.sections, "**R1. …**"), not every mention
/** @param {string} [markdown] @returns {string[]} */
const requirementIds = (markdown) => uniq(DocModel.sections(String(markdown || ''))
  .map((/** @type {{ label: string | null }} */ s) => String(s.label || '').toUpperCase())
  .filter((l) => /^R\d+$/.test(l)));

/**
 * @param {string} repo
 * @param {{ folder?: string }} [opts]
 * @returns {LinkDocument[]}
 */
function listDocuments(repo, { folder } = {}) {
  /** @type {LinkDocument[]} */
  const rows = [];
  for (const it of docs.listItems(repo, { folder })) {
    for (const d of it.docs || []) {
      if (d.doc !== 'intent' && d.doc !== 'spec') continue;
      let text = '';
      if (d.doc === 'spec') { try { text = fs.readFileSync(path.join(repo, d.file), 'utf8'); } catch { text = ''; } }
      rows.push({
        item: it.item,
        doc: d.doc,
        kind: KINDS[d.doc],
        title: it.title || it.item,
        status: d.status,
        accepted: DocModel.isAcceptedStatus(d.doc, d.status),
        file: d.file,
        screens: d.doc === 'spec' ? specScreens(text) : [],
        reqs: d.doc === 'spec' ? requirementIds(text) : [],
      });
    }
  }
  return rows;
}

/** @param {unknown} v @param {number} [max] */
const str = (v, max = 200) => String(v ?? '').slice(0, max);

/**
 * @param {{ item?: string, doc?: string, screen?: string, newScreen?: boolean, reqs?: unknown[],
 *   commit?: string, version?: number | string } | null | undefined} link
 * @param {LinkDocument[]} [documents]
 */
function cleanLink(link, documents) {
  const found = link && (documents || []).find((d) => d.item === link.item && d.doc === link.doc);
  if (!link || !found) throw new Error(`No document ${str(link?.doc)} in ${str(link?.item)}`);
  const screen = found.doc === 'spec' ? str(link.screen) : '';
  if (found.doc === 'spec' && !screen) throw new Error('Pick a screen of the spec first');
  return {
    item: found.item,
    doc: found.doc,
    kind: found.kind,
    title: found.title,
    file: found.file,
    screen: screen || null,
    newScreen: !!link.newScreen && found.doc === 'spec',
    reqs: Array.isArray(link.reqs) ? uniq(link.reqs.map((r) => str(r, 12)).filter((r) => /^R\d+$/.test(r))) : [],
    commit: str(link.commit, 64) || null,
    version: Number(link.version) || null,
    review: found.doc === 'spec' && found.accepted,
    linkedAt: new Date().toISOString(),
  };
}

module.exports = {
  cleanLink,
  listDocuments,
  requirementIds,
  specScreens,
};
