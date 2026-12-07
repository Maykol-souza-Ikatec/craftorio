// @ts-check
// Documents screen (#329, views/docs/docs.js): the reviewer's open notes in the editor. create(ctx) → { bySection,
// render, apply, applyAll, onNote, changed }: render draws the verdict (#docs-verdict) and the open notes grouped by
// section with the rubric checks (#docs-notes) from DocsReview's markup; bySection(o, list) → { [shown section id]: n }
// for the section list (grouped on the source, matched by index in PT); onNote(action, i): Apply (sent to the writer;
// at the approval gate, back to editing first: the note waits, queued, until the writer answers it), Edit (its text in
// the writer's drawer, on its section's first block) and Discard (immediate, with Undo putting it back at its place);
// applyAll: the bar's "Apply N notes"; apply(n): one note as a request, it leaves the list once the change is in.
// A queued note is no longer open. ctx: docs, outline, matchesNote, noteKey, renderSections, renderGate, renderChip,
// setDrawer, sendFromView, answerGate, yesNoGate, editorError. Uses app.js globals ($, t, showToast).
// Browser: window.DocsNotes.
(function (root) {
  'use strict';

  function create(ctx) {
    const { docs } = ctx;
    // the open notes (a note applied at the approval gate waits, queued, for the writer: no longer open)
    const openNotes = (o) => (o?.notes || []).filter((n) => !n.queued);
    const sourceSections = (o) => root.DocsSections.split(o?.data?.source?.markdown || '');

    function bySection(o, list) {
      const src = sourceSections(o);
      const counts = root.DocsReview.counts(root.DocsReview.group(openNotes(o), src, o.doc));
      const out = {};
      list.forEach((s, k) => { if (counts[src[k]?.id]) out[s.id] = counts[src[k].id]; });
      return out;
    }

    function render() {
      const o = docs.open;
      const box = $('#docs-notes');
      const band = $('#docs-verdict');
      if (!o || !box) return;
      const open = openNotes(o);
      if (band) {
        const verdict = root.DocsReview.verdictHtml({ score: o.score, open: open.length });
        band.classList.toggle('hidden', !verdict);
        band.innerHTML = verdict;
      }
      const notes = root.DocsReview.notesHtml({ notes: open, sections: sourceSections(o), doc: o.doc, index: (n) => o.notes.indexOf(n), canApply: !!o.runId, why: t('docs.the_writer_is_not_waiting') });
      const html = `${notes}${root.DocsPanels.review({ checks: o.checks })}`;
      box.classList.toggle('hidden', !html);
      box.innerHTML = html;
    }

    // the selection a review note points to: the first block of its section, its quote when it is there; a note
    // pinned by a requirement's section (DocsReview), else (General) the document's first section with text
    function selection(n) {
      const o = docs.open;
      const md = o?.data?.source?.markdown;
      const list = ctx.outline(md || '', o?.doc);
      const pinned = sourceSections(o).find((s) => s.id === root.DocsReview.sectionOf(n.anchor, sourceSections(o), o?.doc));
      const sec = list.find((s) => ctx.matchesNote(s, o.doc, n.anchor))
        || (pinned && list.find((s) => s.first && s.first.start >= pinned.start && s.first.start <= pinned.end && s.blocks.some((b) => b.heading === null)))
        || list.find((s) => s.blocks.some((b) => b.heading === null));
      if (!sec) return null;
      const b = sec.blocks.find((x) => x.heading === null) || sec.first;
      const text = md.split('\n').slice(b.start - 1, b.end).join('\n');
      return { file: o.data.source.file, src: `${b.start}-${b.end}`, text: n.quote && text.includes(n.quote) ? n.quote : text, title: sec.title || sec.text };
    }

    const request = (n) => `Apply the review note on #${ctx.noteKey(n.anchor)}: ${n.text}`;

    // the list of notes redrawn, the section counts and the next step bar with it
    function changed() {
      render();
      ctx.renderSections();
      if (docs.open?.gate) ctx.renderGate();
    }

    // queued at the approval gate: sent once the writer waits again (docs.js onRunEvent)
    async function queue(o, list) {
      for (const n of list) { n.queued = true; o.pendingNotes.push(n); }
      changed();
      if (o.gate && !ctx.yesNoGate(o.gate)) await ctx.answerGate('revise');
    }

    async function applyAll() {
      const o = docs.open;
      const list = openNotes(o);
      if (!list.length || !o.runId || !o.gate) return undefined;
      if (o.gate.edit) { for (const n of list) await apply(n); return undefined; }
      return queue(o, list);
    }

    async function onNote(action, i) {
      const o = docs.open;
      const n = o?.notes[i];
      if (!n || n.queued) return undefined;
      if (action === 'apply') {
        if (o.gate?.edit) return apply(n);
        return o.runId ? queue(o, [n]) : undefined;
      }
      const at = o.notes.indexOf(n);
      o.notes = o.notes.filter((x) => x !== n);
      if (action === 'dismiss') {
        showToast(t('docs.note_discarded'), n.text, null, null, { action: { label: t('common.undo'), run: () => {
          if (docs.open !== o || o.notes.includes(n)) return;
          o.notes = [...o.notes.slice(0, at), n, ...o.notes.slice(at)];
          changed();
        } } });
      }
      if (action === 'edit') {
        o.selection = selection(n);
        ctx.setDrawer(true); // #325 the text box is in the drawer, closed by default
        if (docs.chat?.input) { docs.chat.input.value = n.text; docs.chat.input.focus?.(); }
        ctx.renderChip();
        if (o.gate && !o.gate.edit && !ctx.yesNoGate(o.gate)) await ctx.answerGate('revise');
      }
      return changed();
    }

    async function apply(n) {
      const o = docs.open;
      o.mode = 'now';
      o.selection = selection(n);
      ctx.renderChip();
      const res = await ctx.sendFromView(request(n));
      n.queued = false;
      if (res?.ok === false) ctx.editorError(res.error);
      else o.notes = o.notes.filter((x) => x !== n);
      changed();
    }

    return {
      apply,
      applyAll,
      bySection,
      changed,
      onNote,
      render,
    };
  }

  root.DocsNotes = { create };
})(typeof window !== 'undefined' ? window : globalThis);
