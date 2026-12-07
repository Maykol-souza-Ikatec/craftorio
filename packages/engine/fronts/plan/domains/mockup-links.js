// #346 linking a mockup to a document (the Mockups editor's Mais › Vincular a um documento, design frame Ch of
// craftorio-docs assets/issues/mockups-redesign/): the documents the picker lists and the link a screen keeps.
// - specScreens(markdown) → [{ name, reqs }]: the screens of a spec's "Screens and mockups" section (pt-BR "Telas e
//   mockups"), one per `### <name>` heading, each with the requirement ids (R1, R2…) its block names;
// - requirementIds(markdown) → ['R1', …]: every requirement id the spec names, in order (the picker's chips);
// - listDocuments(repo, { folder }) → [{ item, doc: 'intent' | 'spec', kind, title, status, accepted, file,
//   screens, reqs }]: every work item's intent and spec (docs.js listItems), a spec with its screens and ids;
// - cleanLink(link, documents) → the link a screen keeps ({ item, doc, kind, title, file, screen, newScreen, reqs,
//   commit, version, review, linkedAt }); `review: true` when the spec is already accepted: the link goes in as
//   a change to review and the accepted spec's file is never written (the spec side of the link is #334's).
// Service: packages/engine/fronts/plan/channels/mockups.js (mockups:documents, mockups:link).

const fs = require('fs');
const path = require('path');
const docs = require('./docs');

const SCREENS = /^##\s+(screens and mockups|telas e mockups)\s*$/i;
const REQ = /\bR\d+\b/g;
const KINDS = { intent: 'Intent', spec: 'Spec' };

const uniq = (list) => [...new Set(list)];

function specScreens(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const at = lines.findIndex((l) => SCREENS.test(l.trim()));
  if (at < 0) return [];
  const screens = [];
  for (const line of lines.slice(at + 1)) {
    if (/^##\s/.test(line)) break;
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading) screens.push({ name: heading[1].replace(/^(screen|tela)\s*[·:-]\s*/i, ''), reqs: [] });
    else if (screens.length) screens[screens.length - 1].reqs.push(...(line.match(REQ) || []));
  }
  return screens.map((s) => ({ ...s, reqs: uniq(s.reqs) }));
}

const requirementIds = (markdown) => uniq(String(markdown || '').match(REQ) || []);

function listDocuments(repo, { folder } = {}) {
  const rows = [];
  for (const it of docs.listItems(repo, { folder })) {
    for (const d of it.docs || []) {
      if (!KINDS[d.doc]) continue;
      let text = '';
      if (d.doc === 'spec') { try { text = fs.readFileSync(path.join(repo, d.file), 'utf8'); } catch { text = ''; } }
      rows.push({
        item: it.item,
        doc: d.doc,
        kind: KINDS[d.doc],
        title: it.title || it.item,
        status: d.status,
        accepted: d.status === 'accepted',
        file: d.file,
        screens: d.doc === 'spec' ? specScreens(text) : [],
        reqs: d.doc === 'spec' ? requirementIds(text) : [],
      });
    }
  }
  return rows;
}

const str = (v, max = 200) => String(v ?? '').slice(0, max);

function cleanLink(link, documents) {
  const found = (documents || []).find((d) => d.item === link?.item && d.doc === link?.doc);
  if (!found) throw new Error(`No document ${str(link?.doc)} in ${str(link?.item)}`);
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
