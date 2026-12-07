// @ts-check
// Documents screen (#332, views/docs/docs.js; frames C6, C6b): the document language is a preference set once
// (Settings › General › Language › Documents, settings.language.documents; unset or "Same as the interface", the
// interface's), the other language following unseen. The editor shows one language ('pt': the pt-BR translation,
// 'en': the English source); the English original opens read-only from the toolbar's discreet More menu (Menu.menuHtml,
// bound with Menu.bindMenu once the click that opened it is over, as mockups-shell.js does) and its banner's Back
// returns to the preferred language; on the original nothing writes (the next step and the writer's drawer are off,
// saying why). A lag line (C6b) when the latest change touched the source and not the shown translation.
// create({ docs, liveChanges, settings, redraw, renderToolbar }) → { preferred, more, lag, bindMore, show, click, readOnly,
// lockToggle }. Uses app.js globals (t) and window.Language, window.I18n, window.Menu.
// Browser: window.DocsLanguage.
(function (root) {
  'use strict';

  /** @type {Record<string, any>} */
  const g = /** @type {Record<string, any>} */ (/** @type {unknown} */ (root)); // the page's window or Node's globalThis

  /**
   * @typedef {(sel: string) => any} Find
   * @param {{ docs: any, liveChanges: (o: any) => any[], settings: () => any, redraw: (on: boolean) => void, renderToolbar: () => void }} deps
   */
  function create({ docs, liveChanges, settings, redraw, renderToolbar }) {
    /** @type {{ close: () => void } | null} */
    let moreMenu = null; // the open More menu's keyboard and outside-click binding

    // 'pt' or 'en', read when a document opens (the interface may change after the boot)
    function preferred() {
      const v = settings()?.language?.documents;
      const code = v && v !== g.Language.SAME_AS_INTERFACE ? v : g.I18n.getLanguage();
      return code === 'pt-BR' ? 'pt' : 'en';
    }
    // the More menu and the original's banner: only while the document shows in Português (Brasil), its original being
    // the English source ({ mine, original }: the languages' names; null: nothing to offer)
    /** @param {any} o */
    const more = (o) => (preferred() === 'pt' && o.data?.translation
      ? { mine: g.Language.labelOf('pt-BR'), original: g.Language.labelOf('en') } : null);
    // (frame C6b) the shown translation is behind: the latest change touched the source and not its translation
    /** @param {any} o */
    function lag(o) {
      if (o.lang !== 'pt' || o.original || !o.data?.translation?.file) return false;
      const files = liveChanges(o).at(-1)?.files;
      return Array.isArray(files) && files.includes(o.data.source?.file) && !files.includes(o.data.translation.file);
    }

    // after the toolbar is drawn: the open menu's binding, deferred so the opening click does not count as outside
    /** @param {any} box @param {any} o */
    function bindMore(box, o) {
      moreMenu?.close(); moreMenu = null;
      const pop = o.moreOpen ? box.querySelector?.('[data-docs-more-pop]') : null;
      if (!pop) return;
      const opened = { bound: /** @type {{ close: () => void } | null} */ (null), close() { this.bound?.close(); } };
      moreMenu = opened;
      setTimeout(() => {
        if (moreMenu !== opened) return;
        opened.bound = g.Menu.bindMenu(pop, { anchor: () => box.querySelector('[data-docs-more]'), onClose: () => { if (docs.open === o && moreMenu === opened) { o.moreOpen = false; renderToolbar(); } } });
        pop.querySelector?.(g.Menu.ENTRY)?.focus?.({ preventScroll: true });
      }, 0);
    }

    // the original (the English source) read-only, then back to the document in the preferred language
    /** @param {boolean} on */
    function show(on) {
      const o = docs.open;
      o.original = on; o.lang = on ? 'en' : preferred(); o.moreOpen = false; o.selection = null;
      redraw(on);
    }

    // the More button and the original's View / Back; true when handled
    /** @param {Find} el @param {any} o */
    function click(el, o) {
      if (el('[data-docs-more]')) { o.moreOpen = !o.moreOpen; renderToolbar(); return true; }
      const original = el('[data-docs-original]');
      if (!original) return false;
      show(original.dataset.docsOriginal === 'view');
      return true;
    }

    // on the original: why nothing writes ('' otherwise)
    /** @param {any} o */
    const readOnly = (o) => (o.original ? t('docs.original_step_why', { language: g.Language.labelOf('en') }) : '');
    /** @param {any} o @param {any} toggle */
    function lockToggle(o, toggle) {
      if (!toggle) return;
      const why = readOnly(o);
      toggle.disabled = !!why;
      if (why) toggle.setAttribute?.('title', why); else toggle.removeAttribute?.('title');
    }

    return { bindMore, click, lag, lockToggle, more, preferred, readOnly, show };
  }

  g.DocsLanguage = { create };
})(typeof window !== 'undefined' ? window : globalThis);
