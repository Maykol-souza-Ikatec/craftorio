// @ts-check
/* global esc, t */
// The Mockups editor's shell (#343, canvas first, the Documents editor's shell of #325), apart from
// mockup-editor.js: its markup (the slim header with the variants and health popovers, the canvas with the
// floating toolbar of mockups-toolbar.js, the side panel with Kit, the bottom bar with the one next step, the
// name and attach dialogs; #344 the canvas' version chip and floating selection bar, and the two bottom drawers:
// the designer (moment, context, queue, chat) and the versions strip), Focus mode (setFocus: the canvas only, a
// "Leave focus" chip), the toggles (Ask the designer, Versions, Kit), the header's popovers and the More menu
// (Menu.menuHtml / bindMenu / place: Export .zip, Attach to a Discovery card, the linked document's line when
// the mockups:list item names a `document` ({ path, title? }, #334; opens it with api.openPath), Prepare issues
// refused until frozen, Share refused until the security review, Delete this screen; a refused entry says why).
// #346 the hosts of the issues drawer (#mockups-issues-host, mockups-freeze.js) and the document picker
// (#mockups-link-host, mockups-link.js), the header's link pill; More starts with the link's lines when linked and
// offers Link to a document otherwise (hooks.linker: menuFirst, menuLink, picks); Prepare issues for this screen.
// window.MockupsShell.create(ed, q, { openAttach, prepareIssues, deleteScreen, errorLine, linker }) → { markup,
// setFocus, renderSide, togglePanel, openChat, closeChat, toggleChat, togglePopover, closePopovers, openMore,
// closeMore, toggleMore }: ed is the editor's state, q its root's querySelector; the hooks are the editor's actions.
// #345 the Kit is a bottom drawer (mockups-kit-drawer, its content drawn by mockups-kit-drawer.js), the canvas holds
// the card of a project without a kit (mockups-kit-empty) and the bottom bar the next step's hint (#mockups-next-hint).
// Test ids: mockups-header, mockups-health-pill, mockups-health-details, mockups-canvas, mockups-bottom-bar,
// mockups-next-step, mockups-more-menu, mockups-linked-document, mockups-focus-exit, mockups-kit-drawer,
// mockups-kit-empty, mockup-name-dialog, mockup-attach-dialog; #344 mockups-designer-drawer,
// mockups-designer-context, mockups-designer-moment, mockups-designer-queue, mockups-versions-strip,
// mockups-version-chip, mockups-selection-bar.
(() => {
  const icon = (/** @type {string} */ name) => window.Icons.icon(name);

  // a bottom bar button: its icon, then its label
  const barButton = (/** @type {string} */ label, /** @type {string} */ iconName, /** @type {string} */ attrs) => `<button type="button" class="btn sm ghost mockups-bar-btn btn-icon" ${attrs}>${icon(iconName)}<span>${esc(label)}</span></button>`;

  // the name and attach dialogs (modals: drawn first, apart from the bars)
  function dialogsMarkup() {
    return `
        <div id="mockup-name-dialog" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="mockup-name-heading" data-testid="mockup-name-dialog">
          <form id="mockup-name-form" class="modal-card mockups-new-form">
            <h3 id="mockup-name-heading"></h3>
            <label for="mockup-name-input">${t('mockups.name')}</label>
            <input id="mockup-name-input" type="text" maxlength="80" autocomplete="off" />
            <p id="mockup-name-help" class="muted small"></p>
            <p id="mockup-name-error" class="error small" role="alert"></p>
            <div class="modal-actions">
              <button type="button" class="btn ghost" data-mockup-name-cancel>${t('common.cancel')}</button>
              <button type="submit" id="mockup-name-submit" class="btn primary"></button>
            </div>
          </form>
        </div>
        <div id="mockup-attach-dialog" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="mockup-attach-heading" data-testid="mockup-attach-dialog">
          <form id="mockup-attach-form" class="modal-card mockups-new-form">
            <h3 id="mockup-attach-heading">${t('mockups.attach_to_card')}</h3>
            <label for="mockup-attach-card">${t('mockups.attach_card')}</label>
            ${window.Select.markup('id="mockup-attach-card"')}
            <p class="muted small">${t('mockups.attach_help')}</p>
            <p id="mockup-attach-error" class="error small" role="alert"></p>
            <div class="modal-actions">
              <button type="button" class="btn ghost" data-mockup-attach-cancel>${t('common.cancel')}</button>
              <button type="submit" class="btn primary">${t('mockups.attach')}</button>
            </div>
          </form>
        </div>`;
  }

  // #344 the floating bar a selected element shows over the canvas (Figma-like): Ask the designer, Link to a
  // screen, Promote to the kit; clicking an element no longer opens the drawer on its own
  function selectionBarMarkup() {
    return `
              <div id="mockups-selection-bar" class="mockups-selection-bar hidden" role="toolbar" aria-label="${esc(t('mockups.selection'))}" data-testid="mockups-selection-bar">
                <span id="mockups-selection-name" class="mono small mockups-selection-name"></span>
                ${barButton(t('mockups.ask_designer'), 'chat', 'data-mockups-selection-ask')}
                ${barButton(t('mockups.selection_link'), 'flow', 'data-mockups-selection-link')}
                ${barButton(t('mockups.selection_promote'), 'kit', 'id="mockups-selection-promote" data-mockups-selection-promote')}
              </div>`;
  }

  // #344 the two bottom drawers, right above the bottom bar and as wide as the editor (the writer drawer of #328):
  // the designer (its moment, the selected element as context, the queue, the chat with the cost in its head) and
  // the versions strip (the versions as cards in a row, the variants, Compare as a mode, the Flows)
  function drawersMarkup() {
    return `
        <section id="mockups-designer-drawer" class="mockups-drawer hidden" data-testid="mockups-designer-drawer" aria-label="${esc(t('mockups.ask_designer'))}">
          <div class="row mockups-drawer-head">
            <h2 class="mockups-panel-title">${icon('chat')}<span>${t('mockups.ask_designer')}</span></h2>
            <p id="mockups-designer-context" class="small muted mockups-designer-context" data-testid="mockups-designer-context"></p>
            <span class="spacer"></span>
            <button type="button" class="btn sm ghost btn-icon" data-mockups-designer-close>${icon('close')}<span>${t('common.close')}</span></button>
          </div>
          <p id="mockups-designer-moment" class="small mockups-designer-moment hidden" data-testid="mockups-designer-moment" role="status"></p>
          <div id="mockups-designer-queue" class="mockups-designer-queue hidden" data-testid="mockups-designer-queue"></div>
          <div id="mockup-chat" class="mockup-chat" data-testid="mockup-chat"></div>
        </section>
        <section id="mockups-versions-strip" class="mockups-drawer hidden" data-testid="mockups-versions-strip" aria-label="${esc(t('mockups.versions'))}">
          <div class="row mockups-drawer-head">
            <h2 id="mockups-strip-title" class="mockups-panel-title">${t('mockups.versions')}</h2>
            <span class="spacer"></span>
            <button type="button" class="btn sm btn-icon" id="mockup-compare-open" data-testid="mockup-compare-open" data-mockup-compare aria-pressed="false" disabled>${icon('compare')}<span>${t('mockups.compare')}</span></button>
            <button type="button" class="btn sm ghost" data-mockups-versions aria-label="${esc(t('common.close'))}" title="${esc(t('common.close'))}">${icon('close')}</button>
          </div>
          <ol id="mockup-versions" class="mockups-version-row" data-testid="mockup-versions"></ol>
          <p id="mockups-strip-variants" class="row small mockups-strip-variants"></p>
          <details class="mockups-flows-box" data-testid="mockup-flows">
            <summary>${icon('flow')} ${t('mockups.flows')}</summary>
            <div id="mockup-flows" class="mockup-flows"></div>
          </details>
        </section>
        <section id="mockups-kit-drawer" class="mockups-drawer hidden" data-testid="mockups-kit-drawer" aria-label="${esc(t('mockups.kit_drawer_title'))}"></section>`;
  }

  function markup(/** @type {any} */ ed) { // the editor's state object (mockup-editor.js `ed`)
    return `
      <div class="mockup-editor" data-testid="mockup-editor">
        ${dialogsMarkup()}
        <header id="mockups-header" class="mockups-header" data-testid="mockups-header">
          <h1 id="mockup-title" class="mockups-title"></h1>
          <button type="button" id="mockup-variant-current" class="badge neutral mono mockups-variant" data-testid="mockup-variant-current" data-mockups-variant-menu aria-haspopup="true" aria-expanded="false" aria-controls="mockups-variants-pop" title="${esc(t('mockups.variant_current'))}"></button>
          <span id="mockup-version" class="badge neutral mono"></span>
          <button type="button" id="mockups-link-pill" class="badge neutral mockups-link-pill hidden" data-testid="mockups-link-pill" data-mockups-link-pill></button>
          <button type="button" id="mockups-health-pill" class="badge mockups-health" data-testid="mockups-health-pill" data-mockups-health aria-expanded="false" aria-controls="mockups-health-details"></button>
        </header>
        <div id="mockups-variants-pop" class="mockups-popover mockups-variants-pop hidden" role="group" aria-label="${esc(t('mockups.variants'))}">
          <div id="mockup-variants" class="seg sm" role="group" aria-label="${esc(t('mockups.variants'))}" data-testid="mockup-variants"></div>
          <div class="row">
            <button type="button" class="btn sm btn-icon" data-testid="mockup-variant-new" data-mockup-variant-new>${icon('branch')}<span>${t('mockups.variant_new')}</span></button>
            <button type="button" class="btn sm ghost hidden btn-icon" id="mockup-variant-keep" data-testid="mockup-variant-keep" data-mockup-variant-keep>${icon('check')}<span>${t('mockups.keep_variant')}</span></button>
          </div>
        </div>
        <div id="mockups-health-details" class="mockups-popover mockups-health-details hidden" role="group" aria-label="${esc(t('mockups.health'))}" data-testid="mockups-health-details">
          <p><span id="mockup-lint" class="badge" data-testid="mockup-lint"></span></p>
          <p><span id="mockup-axe" class="badge neutral hidden" data-testid="mockup-axe"></span></p>
          <ul id="mockups-health-axe" class="mockups-health-list small"></ul>
          <p><span id="mockup-components-source" class="badge neutral" data-testid="mockup-components-source"></span></p>
        </div>
        <p id="mockup-error" class="error small" role="alert"></p>
        <div class="mockups-body">
          <div class="mockups-canvas-area">
            <div id="mockup-stage" class="mockup-stage" data-testid="mockups-canvas">
              <div id="mockup-frame-sizer" class="mockups-frame-sizer">
                <div id="mockup-frame-wrap" class="mockups-frame-wrap">
                  <iframe id="mockup-canvas" class="mockup-canvas" data-testid="mockup-canvas" sandbox="allow-scripts" title="${t('mockups.canvas')}"></iframe>
                </div>
              </div>
              <div id="mockup-compare" class="mockup-compare hidden" data-testid="mockup-compare"></div>
              <div id="mockup-designer" class="mockup-designer hidden"></div>
              <span id="mockups-version-chip" class="badge mockups-version-chip hidden" data-testid="mockups-version-chip" role="status"></span>
              <div id="mockups-kit-empty" class="mockups-kit-empty hidden" data-testid="mockups-kit-empty"></div>
              ${selectionBarMarkup()}
            </div>
            ${window.MockupsToolbar.markup(ed)}
          </div>
        </div>
        ${drawersMarkup()}
        <div id="mockups-issues-host" class="mockups-issues-host hidden"></div>
        <div id="mockups-link-host" class="mockups-link-host hidden"></div>
        <footer id="mockups-bottom-bar" class="mockups-bottom-bar" data-testid="mockups-bottom-bar">
          ${barButton(t('mockups.ask_designer'), 'chat', 'id="mockups-designer-btn" data-mockups-designer aria-expanded="false" aria-controls="mockups-designer-drawer"')}
          ${barButton(t('mockups.versions'), 'history', 'id="mockups-versions-btn" data-mockups-versions aria-expanded="false" aria-controls="mockups-versions-strip"')}
          ${barButton(t('mockups.kit_tab'), 'kit', 'id="mockups-kit-btn" data-mockups-kit aria-pressed="false"')}
          ${barButton(t('mockups.more'), 'more', 'id="mockups-more-btn" data-mockups-more aria-haspopup="menu" aria-expanded="false"')}
          <span class="spacer"></span>
          <span id="mockups-next-hint" class="small muted mockups-next-hint"></span>
          <button type="button" id="mockups-next-step" class="btn primary mockups-next-step btn-icon" data-testid="mockups-next-step" data-mockups-next-step>${icon('check')}<span>${t('mockups.review_screen')}</span></button>
        </footer>
        <div id="mockups-more-host" class="mockups-more-host"></div>
        <button type="button" id="mockups-focus-exit" class="btn sm mockups-focus-exit hidden btn-icon" data-testid="mockups-focus-exit" data-mockups-focus-exit title="${esc(t('mockups.focus_exit_hint'))}">${icon('close')}<span>${t('mockups.focus_exit')}</span></button>
      </div>`;
  }

  // the header's popovers: [the box, its anchor]
  // #360 zoom: the toolbar's zoom menu (mockups-toolbar.js), opened by the zoom value
  const POPOVERS = { health: ['#mockups-health-details', '#mockups-health-pill'], variants: ['#mockups-variants-pop', '#mockup-variant-current'], zoom: ['#mockups-zoom-menu', '#mockups-zoom-label'] };

  /**
   * @param {any} ed the editor's state object (mockup-editor.js `ed`)
   * @param {(sel: string) => HTMLElement | null} q the editor root's querySelector
   * @param {{ openAttach: (commit?: string) => void, prepareIssues: () => void, closeIssues?: () => void, deleteScreen: () => void, errorLine: (msg?: string) => void, linker: any }} hooks
   */
  function create(ed, q, hooks) {
    const refit = () => { if (ed.zoom === 'fit') window.MockupsToolbar.apply(ed, q); };

    function setFocus(/** @type {boolean} */ on) {
      ed.focus = !!on;
      ed.root?.classList.toggle('mockups-focus', ed.focus);
      for (const id of ['#mockups-header', '#mockups-toolbar', '#mockups-bottom-bar']) q(id)?.classList.toggle('hidden', ed.focus);
      q('#mockups-focus-exit')?.classList.toggle('hidden', !ed.focus);
      if (ed.focus) { closePopovers(); closeMore(); }
      refit();
    }

    // #344 the designer drawer (Ask the designer) and the versions strip (Versions) at the bottom, #345 the Kit
    // drawer too (its content: mockups-kit-drawer.js); the stage takes the room left
    function renderSide() {
      q('#mockups-designer-drawer')?.classList.toggle('hidden', !ed.chatOpen);
      q('#mockups-versions-strip')?.classList.toggle('hidden', ed.panel !== 'versions');
      q('#mockups-kit-drawer')?.classList.toggle('hidden', ed.panel !== 'kit');
      q('#mockups-designer-btn')?.setAttribute('aria-expanded', String(!!ed.chatOpen));
      q('#mockups-versions-btn')?.setAttribute('aria-expanded', String(ed.panel === 'versions'));
      q('#mockups-kit-btn')?.setAttribute('aria-pressed', String(ed.panel === 'kit'));
      refit();
    }
    // the bottom drawers never share the bottom (frames Cd/Ce/Cj: openChat closes Versions and Kit, they close the chat)
    // #346 the issues drawer and the document picker are exclusive with them (frames Cg/Ch): opening the chat, the
    // versions or the kit closes both
    function closeDrawers() {
      if (ed.issuesOpen) hooks.closeIssues?.();
      if (ed.pick) hooks.linker.close();
    }
    const togglePanel = (/** @type {string} */ panel) => {
      ed.panel = ed.panel === panel ? null : panel;
      if (ed.panel) ed.chatOpen = false;
      if (ed.panel) closeDrawers();
      renderSide();
    };
    const chatShown = (/** @type {boolean} */ open) => {
      ed.chatOpen = open;
      if (open) ed.panel = null;
      if (open) closeDrawers();
    };
    function openChat() {
      chatShown(true);
      renderSide();
    }
    function closeChat() {
      ed.chatOpen = false;
      renderSide();
    }
    function toggleChat() {
      chatShown(!ed.chatOpen);
      renderSide();
      if (ed.chatOpen) q('#mockup-chat textarea')?.focus?.({ preventScroll: true });
    }

    function togglePopover(/** @type {'health' | 'variants' | 'zoom'} */ name) {
      const [box, anchor] = POPOVERS[name];
      const open = q(box)?.classList.contains('hidden');
      closePopovers();
      q(box)?.classList.toggle('hidden', !open);
      q(anchor)?.setAttribute('aria-expanded', String(!!open));
    }
    function closePopovers() {
      for (const [box, anchor] of Object.values(POPOVERS)) {
        q(box)?.classList.add('hidden');
        q(anchor)?.setAttribute('aria-expanded', 'false');
      }
    }

    // #334 the document this screen is linked to: the mockups:list item's `document` ({ path, title? }), null when unlinked
    function linkedDocument() {
      const doc = ed.screens.find((/** @type {any} */ s) => s.slug === ed.slug)?.document;
      return doc && typeof doc.path === 'string' && doc.path ? doc : null;
    }
    // path:open takes an absolute path inside the workspace (assumed #334 format): a relative one, or a page
    // without api.openPath (a browser), cannot open it, and the line says so instead of failing silently
    const canOpenDocument = (/** @type {{ path: string }} */ doc) => typeof window.api?.openPath === 'function' && /^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(doc.path);

    // More's entries; a refused one says why in its title (aria-disabled)
    function moreItems() {
      const commit = ed.versions[0]?.commit;
      const doc = linkedDocument();
      return [
        ...hooks.linker.menuFirst(), // #346 linked: the link's line first, Change the link…, Unlink
        { id: 'export', iconHtml: icon('download'), label: t('mockups.export_zip') },
        { id: 'attach', iconHtml: icon('paperclip'), label: t('mockups.attach_to_card'), disabledReason: commit ? '' : t('mockups.next_step_wait') },
        ...(doc ? [{ id: 'document', iconHtml: icon('document'), label: t('mockups.linked_document', { title: doc.title || doc.path.split('/').pop() }), testid: 'mockups-linked-document', title: doc.path, disabledReason: canOpenDocument(doc) ? '' : `${t('mockups.linked_document_unavailable')} · ${doc.path}` }] : []),
        ...hooks.linker.menuLink(), // #346 unlinked: Link to a document
        { id: 'prepare', iconHtml: icon('issues'), label: t('mockups.prepare_screen_issues'), testid: 'mockup-prepare-issues', disabledReason: ed.frozen ? '' : t('mockups.freeze_first'), title: t('mockups.prepare_screen_issues_help') },
        { id: 'share', iconHtml: icon('share'), label: t('mockups.share'), disabledReason: t('mockups.live_link_blocked') },
        { divider: true },
        { id: 'delete', iconHtml: icon('trash'), label: t('mockups.delete_this_screen'), danger: true },
      ];
    }
    function openMore() {
      const host = q('#mockups-more-host');
      const anchor = q('#mockups-more-btn');
      if (!host) return;
      if (ed.pick) hooks.linker.close(); // #346 Mais closes the document picker (frame Ch)
      host.innerHTML = window.Menu.menuHtml(moreItems(), { label: t('mockups.more'), testid: 'mockups-more-menu', className: 'mockups-more-menu' });
      const menu = host.querySelector('.ui-menu');
      anchor?.setAttribute('aria-expanded', 'true');
      /** @type {Record<string, () => void>} */
      const picks = {
        export: () => window.MockupsActions?.exportZip?.(ed.projectId, hooks.errorLine),
        attach: () => hooks.openAttach(ed.versions[0]?.commit),
        document: () => Promise.resolve(window.api.openPath(linkedDocument()?.path)).catch((e) => hooks.errorLine(String(e?.message || e))),
        prepare: () => hooks.prepareIssues(),
        delete: () => hooks.deleteScreen(),
        ...hooks.linker.picks,
      };
      window.Menu.place(menu, anchor);
      // bound once the click that opened it is over (it must not count as a click outside)
      ed.menu = window.Menu.bindLater(menu, { anchor, onPick: (/** @type {string} */ id) => { closeMore(); picks[id]?.(); }, onClose: () => closeMore() }, (/** @type {any} */ opened) => ed.menu === opened);
    }
    function closeMore() {
      ed.menu?.close();
      ed.menu = null;
      const host = q('#mockups-more-host');
      if (host) host.innerHTML = '';
      q('#mockups-more-btn')?.setAttribute('aria-expanded', 'false');
    }
    const toggleMore = () => (ed.menu ? closeMore() : openMore());

    return {
      closeChat,
      closeMore,
      closePopovers,
      openChat,
      openMore,
      renderSide,
      setFocus,
      toggleChat,
      toggleMore,
      togglePanel,
      togglePopover,
    };
  }

  window.MockupsShell = {
    create,
    markup,
  };
})();
