// @ts-check
/* global api, esc, t, showToast, errMsg */
// The Mockups editor's link to a document (#346, design frame Ch of craftorio-docs
// assets/issues/mockups-redesign/), apart from mockup-editor.js (which wires it into its next step and its clicks).
// - Mais › "Vincular a um documento" opens the document picker (mockups-document-picker, drawn into
//   #mockups-link-host, a popover above the bottom bar): the project's intents and specs (mockups:documents:
//   title, Intent / Spec, stage); a spec shows the screens of its "Telas e mockups" section plus "Nova tela nesta
//   spec", and the requirement chips, prefilled from the picked screen (toggles); an intent takes the mockup as a
//   visual reference; an accepted spec warns first: the link goes in as a change to review (mockups:link records
//   `review`, the spec's file is never written here).
// - While it is open the one next step links: "Vincular a esta tela" (disabled, saying why, until a screen is
//   picked), "Vincular a este intent", or "Trocar para esta tela" when changing the link.
// - Linked (the mockups:list item's `link`), Mais starts with "Vinculado a: Spec X · tela Y" (it asks the main window
//   to open the document at that section, 'mockups:open-document'), then "Mudar o vínculo…" and "Desvincular"
//   (Undo in its toast); the header's link pill (mockups-link-pill) says where it is. A version newer than the
//   linked one marks the link outdated ("a ficha ainda mostra a vN"), in the menu's line and the pill.
// The picker is exclusive with the issues drawer, the designer drawer and the versions strip (open closes them).
// window.MockupsLink.create(ed, q, { toMain, errorLine, renderNextStep, renderSide }) → { close, menuFirst, menuLink, onClick,
// open, picks, render, step }: ed is the editor's state (pick, screens, slug, versions), q its root's querySelector.
// Test ids: mockups-document-picker, mockups-document-option, mockups-document-screen, mockups-requirement-chip,
// mockups-link-close, mockups-linked-to, mockups-link-pill.
(() => {
  const icon = (/** @type {string} */ name) => window.Icons.icon(name);
  const NEW = '__new__';

  /**
   * @param {any} ed the editor's state object (mockup-editor.js `ed`)
   * @param {(sel: string) => any} q the editor root's querySelector
   * @param {{ toMain: (msg: any) => any, errorLine: (msg?: string) => void, renderNextStep: () => void, renderSide?: () => void }} hooks
   */
  function create(ed, q, hooks) {
    const item = () => ed.screens.find((/** @type {any} */ s) => s.slug === ed.slug) || null;
    const link = () => item()?.link || null;
    // the version the link shows, when a newer one was drawn since: its number (the link's own, else its commit's)
    function outdatedAt(/** @type {any} */ l) {
      const latest = ed.versions[0]?.commit;
      if (!l?.commit || !latest || l.commit === latest) return 0;
      const at = ed.versions.findIndex((/** @type {any} */ v) => v.commit === l.commit);
      return at >= 0 ? ed.versions.length - at : Number(l.version) || 0;
    }
    function target(/** @type {any} */ l, /** @type {string} */ kind) {
      const base = l.doc === 'spec' ? t(`mockups.${kind}_spec`, { title: l.title, screen: l.screen }) : t(`mockups.${kind}_intent`, { title: l.title });
      const old = outdatedAt(l);
      return [base, old ? t('mockups.link_outdated', { n: old }) : '', l.review ? t('mockups.link_review') : ''].filter(Boolean).join(' · ');
    }
    // a document's stage in the Documents screen's words (docs-list.js statusLabel: draft, accepted, signed off)
    const status = (/** @type {string} */ s) => (s ? String(window.DocsList?.statusLabel?.(s) || s).toLowerCase() : '');

    // ---- the picker ---------------------------------------------------------------------------------
    async function open(/** @type {boolean} */ change) {
      const current = change ? link() : null;
      // exclusive with the issues drawer, the designer drawer and the versions strip (frame Ch)
      Object.assign(ed, { issuesOpen: false, chatOpen: false, panel: ed.panel === 'versions' ? null : ed.panel });
      ed.pick = { change: !!current, docs: null, doc: -1, screen: null, reqs: [] };
      hooks.renderSide?.();
      render();
      hooks.renderNextStep();
      try {
        const docs = await api.listMockupDocuments(ed.projectId);
        if (!ed.pick) return;
        ed.pick.docs = Array.isArray(docs) ? docs : [];
        if (current) {
          chooseDoc(ed.pick.docs.findIndex((/** @type {any} */ d) => d.item === current.item && d.doc === current.doc));
          if (current.screen) Object.assign(ed.pick, { screen: current.newScreen ? NEW : current.screen, reqs: [...(current.reqs || [])] });
        } else if (ed.pick.docs.length) chooseDoc(0); // frame Ch: the first document comes picked, its screens shown
      } catch (e) { hooks.errorLine(errMsg(e)); if (ed.pick) ed.pick.docs = []; }
      render();
      hooks.renderNextStep();
    }
    function close() {
      ed.pick = null;
      render();
      hooks.renderNextStep();
    }
    function chooseDoc(/** @type {number} */ i) {
      Object.assign(ed.pick, { doc: i, screen: null, reqs: [] });
    }
    function chooseScreen(/** @type {string} */ name) {
      const doc = ed.pick.docs?.[ed.pick.doc];
      const screen = (doc?.screens || []).find((/** @type {any} */ s) => s.name === name);
      Object.assign(ed.pick, { screen: name, reqs: screen ? [...screen.reqs] : [] });
    }
    function toggleReq(/** @type {string} */ r) {
      const reqs = ed.pick.reqs;
      ed.pick.reqs = reqs.includes(r) ? reqs.filter((/** @type {string} */ x) => x !== r) : [...reqs, r];
    }

    // the picker's one next step: Vincular a esta tela / a este intent / Trocar para esta tela; null when it is closed
    function step() {
      if (!ed.pick) return null;
      const doc = ed.pick.docs?.[ed.pick.doc];
      const attr = 'data-mockup-link-document';
      if (doc?.doc === 'intent') return { label: t('mockups.link_to_intent'), iconName: 'link', run: confirm, help: t('mockups.link_intent_hint'), attr };
      const label = ed.pick.change ? t('mockups.link_switch_screen') : t('mockups.link_to_screen');
      const blocked = !doc ? t('mockups.link_pick_doc_first') : !ed.pick.screen ? t('mockups.link_pick_screen_first') : '';
      return { label, iconName: 'link', run: blocked ? () => {} : confirm, blocked, attr };
    }

    async function confirm() {
      const doc = ed.pick?.docs?.[ed.pick.doc];
      if (!doc) return;
      const isNew = ed.pick.screen === NEW;
      const screen = doc.doc === 'spec' ? (isNew ? item()?.title || ed.slug : ed.pick.screen) : null;
      try {
        const saved = await api.linkMockup(ed.projectId, ed.slug, { item: doc.item, doc: doc.doc, screen, newScreen: isNew, reqs: ed.pick.reqs, commit: ed.versions[0]?.commit || null, version: ed.versions.length });
        setLink(saved);
        ed.pick = null;
        const msg = saved?.review ? 'mockups.linked_review_toast' : doc.doc === 'intent' ? 'mockups.linked_intent_toast' : 'mockups.linked_spec_toast';
        showToast(t(msg, { n: ed.versions.length }), doc.title);
        hooks.errorLine('');
      } catch (e) { hooks.errorLine(errMsg(e)); }
      render();
      hooks.renderNextStep();
    }
    function setLink(/** @type {any} */ value) {
      const it = item();
      if (it) it.link = value || null;
    }
    async function unlink() {
      const before = link();
      if (!before) return;
      try {
        await api.linkMockup(ed.projectId, ed.slug, null);
        setLink(null);
        render();
        showToast(t('mockups.unlinked_toast'), before.title, null, null, { action: { label: t('common.undo'), run: () => relink(before) } });
      } catch (e) { hooks.errorLine(errMsg(e)); }
    }
    async function relink(/** @type {any} */ before) {
      try { setLink(await api.linkMockup(ed.projectId, ed.slug, before)); render(); } catch (e) { hooks.errorLine(errMsg(e)); }
    }
    // the document in the main window, at its Screens and mockups section
    function openDocument() {
      const l = link();
      if (l) hooks.toMain({ name: 'mockups:open-document', target: { projectId: ed.projectId, item: l.item, doc: l.doc, screen: l.screen } });
    }

    // ---- Mais ---------------------------------------------------------------------------------------------
    // linked: the link's line first, then Mudar o vínculo… and Desvincular; else none (menuLink has the entry)
    function menuFirst() {
      const l = link();
      if (!l) return [];
      return [
        // the whole line wraps (frame Ch) and its title repeats it, outdated or to-review mark included
        { id: 'linked', iconHtml: icon('link'), label: t('mockups.linked_to', { target: target(l, 'link_target') }), testid: 'mockups-linked-to', title: `${target(l, 'link_target')}\n${t('mockups.link_open_help')}`, attrs: 'data-mockups-linked-entry' },
        { id: 'relink', iconHtml: icon('pencil'), label: t('mockups.link_change') },
        { id: 'unlink', iconHtml: icon('unlink'), label: t('mockups.unlink') },
        { divider: true },
      ];
    }
    const menuLink = () => (link() ? [] : [{ id: 'link', iconHtml: icon('link'), label: t('mockups.link_document'), testid: 'mockups-link-document' }]);
    const picks = { linked: openDocument, relink: () => open(true), unlink, link: () => open(false) };

    // ---- markup -------------------------------------------------------------------------------------------
    function docsHtml(/** @type {any[]} */ docs) {
      if (!docs.length) return `<p class="muted small">${esc(t('mockups.link_no_documents'))}</p>`;
      return docs.map((d, i) => `
          <button type="button" class="mockups-link-doc${i === ed.pick.doc ? ' active' : ''}" data-testid="mockups-document-option" data-mockups-link-doc="${i}" aria-pressed="${i === ed.pick.doc}">
            <strong class="mockups-link-doc-title" title="${esc(d.title)}">${esc(d.title)}</strong>
            <span class="muted small">${esc(`${d.kind} · ${status(d.status)}`)}</span>
          </button>`).join('');
    }
    function screenCard(/** @type {string} */ name, /** @type {string} */ head, /** @type {string} */ sub) {
      const on = ed.pick.screen === name;
      return `<button type="button" class="mockups-link-screen${on ? ' active' : ''}" data-testid="mockups-document-screen" data-mockups-link-screen="${esc(name)}" aria-pressed="${on}">
            <strong title="${esc(head)}">${esc(head)}</strong><span class="muted small">${esc(sub)}</span></button>`;
    }
    function detailHtml(/** @type {any} */ doc) {
      if (!doc) return `<p class="muted small">${esc(t('mockups.link_pick_document'))}</p>`;
      if (doc.doc === 'intent') return `<p class="small mockups-link-note">${esc(t('mockups.link_intent_hint'))}</p>`;
      const warn = doc.accepted ? `<p class="small mockups-link-warning" role="note">${icon('alert')}<span>${esc(t('mockups.link_accepted_warning'))}</span></p>` : '';
      const covers = (/** @type {string[]} */ r) => (r.length ? t('mockups.link_covers', { reqs: r.join(', ') }) : t('mockups.link_no_reqs'));
      const cards = (doc.screens || []).map((/** @type {any} */ s) => screenCard(s.name, t('mockups.link_screen', { name: s.name }), covers(s.reqs))).join('');
      const reqs = [...new Set([...(doc.reqs || []), ...ed.pick.reqs])];
      const chips = reqs.map((r) => `<button type="button" class="mockups-link-chip${ed.pick.reqs.includes(r) ? ' active' : ''}" data-testid="mockups-requirement-chip" data-mockups-link-req="${esc(r)}" aria-pressed="${ed.pick.reqs.includes(r)}">${esc(r)}</button>`).join('');
      return `${warn}
          <p class="small"><strong>${esc(t('mockups.link_which_screen'))}</strong></p>
          ${doc.screens?.length ? '' : `<p class="muted small">${esc(t('mockups.link_no_screens'))}</p>`}
          <div class="mockups-link-screens">${cards}${screenCard(NEW, t('mockups.link_new_screen'), t('mockups.link_new_screen_help'))}</div>
          ${chips ? `<p class="small">${esc(t('mockups.link_reqs'))}</p><div class="row mockups-link-chips" role="group" aria-label="${esc(t('mockups.link_reqs'))}">${chips}</div>` : ''}
          <p class="muted small">${esc(t('mockups.link_footer'))}</p>`;
    }
    function pickerHtml() {
      const docs = ed.pick.docs;
      const title = ed.pick.change ? t('mockups.link_picker_change') : t('mockups.link_picker_title');
      return `<section class="mockups-link-picker" role="dialog" aria-label="${esc(t('mockups.link_document'))}" data-testid="mockups-document-picker">
          <div class="row mockups-drawer-head">
            <h2 class="mockups-panel-title">${icon('link')}<span>${esc(title)}</span></h2>
            <span class="spacer"></span>
            <button type="button" class="btn sm ghost btn-icon" data-testid="mockups-link-close" data-mockups-link-close>${icon('close')}<span>${esc(t('common.close'))}</span></button>
          </div>
          <div class="mockups-link-cols">
            <div class="mockups-link-docs">
              <p class="mockups-link-caption">${esc(t('mockups.link_documents'))}</p>
              ${docs ? docsHtml(docs) : '<p class="muted small" aria-busy="true">…</p>'}
            </div>
            <div class="mockups-link-detail">${docs ? detailHtml(docs[ed.pick.doc]) : ''}</div>
          </div>
        </section>`;
    }

    // the picker's control that had the focus before a redraw (its data-mockups-link-* attribute and value), so a
    // keyboard user stays on it from the document to the screen to the chips
    const FOCUS_KEYS = ['mockupsLinkDoc', 'mockupsLinkScreen', 'mockupsLinkReq', 'mockupsLinkClose'];
    function focusedKey(/** @type {any} */ host) {
      const at = /** @type {HTMLElement | null} */ (window.document?.activeElement);
      if (!at || !host.contains?.(at)) return null;
      const key = FOCUS_KEYS.find((k) => at.dataset?.[k] !== undefined);
      return key ? { key, value: at.dataset[key] || '' } : null;
    }
    function refocus(/** @type {any} */ host, /** @type {{ key: string, value: string } | null} */ was) {
      if (!was) return;
      const attr = `data-${was.key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
      const back = [...(host.querySelectorAll?.(`[${attr}]`) || [])].find((/** @type {any} */ n) => n.dataset[was.key] === was.value);
      back?.focus?.({ preventScroll: true });
    }

    function render() {
      const host = q('#mockups-link-host');
      if (host) {
        const was = focusedKey(host);
        host.innerHTML = ed.pick ? pickerHtml() : '';
        host.classList?.toggle?.('hidden', !ed.pick);
        if (ed.pick) refocus(host, was);
      }
      const pill = q('#mockups-link-pill');
      if (!pill) return;
      const l = link();
      pill.classList.toggle('hidden', !l);
      if (!l) { pill.innerHTML = ''; return; }
      // the kit's yellow badge (.badge.warn) when the link is outdated or to review; the title has the whole text
      pill.className = `badge mockups-link-pill ${outdatedAt(l) || l.review ? 'warn' : 'neutral'}`;
      pill.title = `${target(l, 'link_pill')}\n${t('mockups.link_open_help')}`;
      pill.innerHTML = `${icon('link')}<span>${esc(target(l, 'link_pill'))}</span>`;
    }

    // the picker's own clicks (documents, screens, chips, close) and the pill; true when handled
    function onClick(/** @type {any} */ e) {
      const el = (/** @type {string} */ sel) => e.target.closest(sel);
      if (el('[data-mockups-link-pill]')) { openDocument(); return true; }
      if (!ed.pick) return false;
      const hit = el('[data-mockups-link-doc]') || el('[data-mockups-link-screen]') || el('[data-mockups-link-req]') || el('[data-mockups-link-close]');
      if (!hit) return false;
      const d = hit.dataset;
      if (d.mockupsLinkClose !== undefined) { close(); return true; }
      if (d.mockupsLinkDoc !== undefined) chooseDoc(Number(d.mockupsLinkDoc));
      else if (d.mockupsLinkScreen !== undefined) chooseScreen(d.mockupsLinkScreen);
      else toggleReq(d.mockupsLinkReq);
      render();
      hooks.renderNextStep();
      return true;
    }

    return {
      close,
      menuFirst,
      menuLink,
      onClick,
      open,
      picks,
      render,
      step,
    };
  }

  window.MockupsLink = {
    create,
  };
})();
