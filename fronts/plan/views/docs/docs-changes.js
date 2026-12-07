// @ts-check
// Documents screen (#326, views/docs/docs.js): the writer's changes reviewed one at a time in the section pane, on
// the sections layout of #325 (design C1). Pure part (Node and page): kindOf(change) → 'note' | 'option' | 'request'
// from the request's subject (docs-notes.js's request, #327's "Record the chosen option for …"); items({ changes,
// unreviewed, reads }) → one item per live change and per `##` section it touched (DocsSections.split of the source
// before the change and at it, read with docs:read-at), oldest first, with the changed passage (the paragraphs that
// differ) and reviewed (not in toReview); pending(items) → { [section id]: n }; toReview(changes, unreviewed) → the
// changes still to review (live, queued, not a chosen option: it enters reviewed), the rule every counter uses.
// Page part: create(ctx) → { render, pendingBySection, remaining, adjust }: the chosen section's first change still to
// review in #docs-change-box (named "<kind> · <section>", "1 of N", before and after as text with DocsDiff.textDiff,
// Looks good / Undo / Ask for an adjustment, a discreet link to the git-like Diff tab until #330); the focus moves to
// the next change after an answer (o.focusReview). Sections of the shown text (PT too) match the source's by index.
// ctx: { docs, liveChanges(o), shownMarkdown(o), sectionAt(o, list), renderChip, setDrawer }. Uses app.js globals ($,
// esc, t). Browser: window.DocsChanges; Node: module.exports (items, kindOf, pending, toReview).
(function (root) {
  'use strict';

  /** @type {Record<string, any>} */
  const g = /** @type {Record<string, any>} */ (/** @type {unknown} */ (root)); // the page's window or Node's globalThis
  const sections = () => (typeof module === 'object' && module.exports ? require('./docs-sections.js') : g.DocsSections);

  const NOTE = /^Apply the review note on #/;
  const OPTION = /^Record the chosen option for /;

  /** @param {{ subject?: string }} change */
  function kindOf(change) {
    const s = String(change?.subject || '');
    if (NOTE.test(s)) return 'note';
    if (OPTION.test(s)) return 'option';
    return 'request';
  }

  // the changes still to review: live, in the run's queue and not a chosen option (it enters reviewed); the one rule
  // the review, the section list, the Diff tab's cards and the sign-off all count with
  /** @param {Array<{ commit: string, subject?: string, undone?: boolean }>} changes @param {string[]} unreviewed */
  const toReview = (changes, unreviewed) => (changes || []).filter((c) => !c.undone && (unreviewed || []).includes(c.commit) && kindOf(c) !== 'option');

  // a section's text without its heading line, as paragraphs (blank lines between them)
  /** @param {string} text */
  const paragraphs = (text) => String(text || '').split('\n').slice(1).join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  // the changed passage of a section: its paragraphs without those the two sides share at the start and the end
  /** @param {string} beforeText @param {string} afterText */
  function passage(beforeText, afterText) {
    const a = paragraphs(beforeText);
    const b = paragraphs(afterText);
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
    return { before: a.slice(head, a.length - tail).join('\n\n'), after: b.slice(head, b.length - tail).join('\n\n') };
  }

  /**
   * @param {{ changes: Array<{ commit: string, messageId?: string, subject?: string, undone?: boolean }>,
   *   unreviewed: string[], reads: Record<string, { before?: string, after?: string } | undefined> }} args
   */
  function items({ changes, unreviewed, reads }) {
    const S = sections();
    const out = [];
    const todo = new Set(toReview(changes, unreviewed).map((c) => c.commit));
    for (const c of changes || []) {
      const read = reads?.[c.commit];
      if (c.undone || !read || typeof read.before !== 'string' || typeof read.after !== 'string') continue;
      const kind = kindOf(c);
      const was = new Map(S.split(read.before).map((/** @type {any} */ s) => [s.id, s]));
      for (const s of S.split(read.after)) {
        const prev = was.get(s.id);
        if (prev && prev.text === s.text) continue;
        out.push({
          commit: c.commit,
          messageId: c.messageId,
          subject: c.subject || '',
          kind,
          section: s.id,
          sectionTitle: s.title,
          reviewed: !todo.has(c.commit),
          ...passage(prev ? prev.text : '', s.text),
        });
      }
    }
    return out;
  }

  /** @param {Array<{ section: string, reviewed: boolean }>} list */
  function pending(list) {
    /** @type {Record<string, number>} */
    const out = {};
    for (const i of list || []) if (!i.reviewed) out[i.section] = (out[i.section] || 0) + 1;
    return out;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {
      items,
      kindOf,
      pending,
      toReview,
    };
    return;
  }

  // ---- the page ---------------------------------------------------------------------------------------
  // the request in plain words under the title: a note's text, a typed request as written
  /** @param {{ kind: string, subject: string }} i */
  const requestText = (i) => (i.kind === 'note' ? i.subject.replace(/^Apply the review note on #[^:]*:\s*/, '') : i.subject);

  /** @param {Array<{ text: string, changed: boolean }>} parts */
  const partsHtml = (parts) => parts.map((p) => (p.changed ? `<mark>${esc(p.text)}</mark>` : esc(p.text))).join('');

  /** @param {any} ctx */
  function create(ctx) {
    const { docs } = ctx;

    /** @param {any} o */
    const all = (o) => items({ changes: ctx.liveChanges(o), unreviewed: o.unreviewed || [], reads: o.diffs || {} });

    // the source's sections and the shown text's (PT: the translation), matched by index
    /** @param {any} o */
    function lists(o) {
      const S = sections();
      return { src: S.split(o.data?.source?.markdown || ''), shown: S.split(ctx.shownMarkdown(o)) };
    }

    // { [shown section id]: n } the changes each section of the shown text still has to review
    /** @param {any} o */
    function pendingBySection(o) {
      const p = pending(all(o));
      const { src, shown } = lists(o);
      /** @type {Record<string, number>} */
      const out = {};
      shown.forEach((/** @type {any} */ s, /** @type {number} */ i) => { if (src[i] && p[src[i].id]) out[s.id] = p[src[i].id]; });
      return out;
    }

    // the changes still to review before Send to review (toReview): read or not, with a section item or not (a removed
    // section, a `#` title or the front matter alone still counts: never a guessed "nothing left")
    function remaining() {
      const o = docs.open;
      return o ? toReview(ctx.liveChanges(o), o.unreviewed).length : 0;
    }

    // the chosen section's items still to review, oldest first, with its shown title
    /** @param {any} o */
    function current(o) {
      const { src, shown } = lists(o);
      const at = ctx.sectionAt(o, shown);
      const id = src[at]?.id;
      return { title: shown[at]?.title || src[at]?.title || '', list: id ? all(o).filter((i) => i.section === id && !i.reviewed) : [] };
    }

    function render() {
      const o = docs.open;
      const box = $('#docs-change-box');
      if (!o || !box) return;
      const { title, list } = o.source || o.tab === 'diff' ? { title: '', list: [] } : current(o);
      const i = list[0];
      if (!i) { box.innerHTML = ''; o.focusReview = false; return; }
      const d = g.DocsDiff.textDiff(i.before, i.after);
      const ask = requestText(i);
      const active = globalThis.document?.activeElement;
      const hadFocus = !!active && active !== globalThis.document?.body && !!box.contains?.(active); // kept across a redraw
      box.innerHTML = `
        <section class="docs-change-review" data-testid="docs-change-review" aria-labelledby="docs-change-title">
          <div class="docs-change-review-head">
            <b id="docs-change-title" class="docs-change-review-title" data-testid="docs-change-title" title="${esc(i.subject)}">${esc(`${t(`docs.change_kind_${i.kind}`)} · ${title}`)}</b>
            <span class="badge" data-testid="docs-change-counter">${esc(t('docs.change_counter', { n: 1, total: list.length }))}</span>
          </div>
          ${ask ? `<p class="muted small docs-change-review-ask" title="${esc(ask)}">“${esc(ask)}”</p>` : ''}
          <div class="docs-change-review-sides">
            <div class="docs-change-side before"><span class="docs-change-side-label">${t('docs.change_before')}</span><p class="docs-change-text" data-testid="docs-change-before">${partsHtml(d.before)}</p></div>
            <div class="docs-change-side after"><span class="docs-change-side-label">${t('docs.change_after')}</span><p class="docs-change-text" data-testid="docs-change-after">${partsHtml(d.after)}</p></div>
          </div>
          <div class="row docs-change-review-actions">
            <button type="button" class="btn sm" data-testid="docs-change-accept" data-docs-reviewed="${esc(i.commit)}">${t('docs.change_looks_good')}</button>
            ${o.runId ? `<button type="button" class="btn sm ghost" data-testid="docs-change-undo" data-docs-undo="${esc(i.commit)}">${t('docs.change_undo')}</button>` : ''}
            <button type="button" class="btn sm ghost" data-testid="docs-change-adjust" data-docs-adjust="${esc(i.commit)}">${t('docs.change_adjust')}</button>
            <span class="spacer"></span>
            <button type="button" class="btn sm ghost docs-change-git" data-testid="docs-change-git-view" data-docs-tab="diff">${t('docs.change_git_view')}</button>
          </div>
        </section>`; // i18n-ignore
      if (o.focusReview || hadFocus) {
        o.focusReview = false;
        box.querySelector?.('[data-docs-reviewed]')?.focus?.();
      }
    }

    // Ask for an adjustment: the change's passage in the current source as the selection, cut to its first block (the
    // writer gets one block, DocModel.selectionPayload: the chip shows exactly what is sent), the writer's drawer open
    /** @param {string} commit */
    function adjust(commit) {
      const o = docs.open;
      const md = o?.data?.source?.markdown;
      if (!md) return;
      const { src, shown } = lists(o);
      const at = ctx.sectionAt(o, shown);
      const sec = src[at];
      const item = all(o).find((i) => i.commit === commit && i.section === sec?.id) || all(o).find((i) => i.commit === commit);
      const s = sec && item?.section === sec.id ? sec : src.find((/** @type {any} */ x) => x.id === item?.section);
      if (!s) return;
      const rows = md.split('\n');
      const want = String(item?.after || '').split('\n');
      let start = s.start + 1;
      let end = s.end;
      const from = want[0] ? rows.findIndex((r, n) => n >= s.start && n < s.end && r.trim() === want[0].trim()) : -1;
      if (from >= 0) { start = from + 1; end = Math.min(s.end, from + want.length); }
      while (start < end && !rows[start - 1].trim()) start += 1;
      const block = g.DocModel.sections(md).flatMap((/** @type {any} */ x) => x.blocks).find((/** @type {any} */ b) => b.start <= start && start <= b.end);
      if (block) end = Math.min(end, block.end);
      const text = rows.slice(start - 1, end).join('\n');
      // a change that emptied its section leaves no passage: no selection rather than an empty one (the drawer still opens)
      o.selection = text.trim() ? { file: o.data.source.file, src: `${start}-${end}`, text, title: shown[at]?.title || s.title } : null;
      ctx.renderChip();
      ctx.setDrawer(true);
      docs.chat?.refresh?.();
    }

    return { adjust, pendingBySection, remaining, render };
  }

  g.DocsChanges = {
    create,
    items,
    kindOf,
    pending,
    toReview,
  };
})(typeof window !== 'undefined' ? window : globalThis);
