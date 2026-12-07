// Roadmap header: the Product Owner's proposal (#405). The header's "Ask the Product Owner for a proposal" button
// (buttonHtml, data-rm-proposal-open, data-testid="roadmap-ask-po") opens a framed panel under band 1 (panelHtml,
// data-testid="roadmap-proposal", role="region"): a visible <label for="rm-proposal"> on the JSON field (AccessLint
// form-label), its hint, then Cancel, Replace the roadmap and Add to roadmap (data-rm="replace" / "propose", read by
// backlog-roadmap.js proposeClicked, which closes the panel once it applied). Before #405 it was a folded
// "Product Owner proposal…" with an unlabelled field at the end of the page.
// The text typed survives the Roadmap's redraws (kept here as it is typed) of the same project: buttonHtml(projectId)
// closes the panel and forgets the text when the Roadmap shows another project. Pure markup: a test calls the functions.
// Browser: window.BacklogRoadmapProposal; Node: module.exports.
(function (root) {
  const node = typeof module === 'object' && module.exports;
  const t = (...a) => (node ? require('@craftorio/shared/i18n') : root.I18n)?.t(...a) ?? a[0];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const box = { open: false, text: '', project: null };

  const isOpen = () => box.open;
  /** Opens or closes the panel (the header button and Cancel). */
  const toggle = () => { box.open = !box.open; };
  /** Closes the panel and forgets the text (after the proposal applied). */
  const close = () => { box.open = false; box.text = ''; };

  /** The header button; `projectId` (the Roadmap's project): another project than the panel's closes it and forgets its text. */
  function buttonHtml(projectId = null) {
    if (projectId !== box.project) { close(); box.project = projectId; }
    return `<button class="btn sm ghost" type="button" data-rm-proposal-open data-testid="roadmap-ask-po" aria-expanded="${box.open}" aria-controls="rm-proposal-panel" title="${esc(t('backlog_roadmap.paste_the_product_owner_s_build'))}">${esc(t('backlog_roadmap.ask_po_proposal'))}</button>`;
  }

  function panelHtml() {
    if (!box.open) return '';
    return `<section id="rm-proposal-panel" class="rm-import" role="region" aria-labelledby="rm-proposal-label" data-testid="roadmap-proposal">
        <label id="rm-proposal-label" for="rm-proposal" class="small"><b>${esc(t('backlog_roadmap.proposal_label'))}</b></label>
        <p id="rm-proposal-hint" class="small muted">${esc(t('backlog_roadmap.paste_the_product_owner_s_build'))}</p>
        <textarea id="rm-proposal" rows="5" class="mono small" spellcheck="false" aria-describedby="rm-proposal-hint">${esc(box.text)}</textarea>
        <div class="modal-actions"><button class="btn sm ghost" type="button" data-rm-proposal-open>${esc(t('common.cancel'))}</button><button class="btn sm ghost" type="button" data-rm="replace">${esc(t('backlog_roadmap.replace_the_roadmap'))}</button><button class="btn sm primary" type="button" data-rm="propose">${esc(t('backlog_roadmap.add_to_roadmap'))}</button></div>
      </section>`;
  }

  // the text as it is typed, drawn back by panelHtml after a redraw
  if (!node && typeof document !== 'undefined') document.addEventListener?.('input', (e) => {
    const el = /** @type {HTMLTextAreaElement | null} */ (e.target);
    if (el && el.id === 'rm-proposal') box.text = el.value;
  });

  const api = {
    buttonHtml,
    close,
    isOpen,
    panelHtml,
    toggle,
  };
  if (node) module.exports = api;
  else root.BacklogRoadmapProposal = api;
})(typeof window !== 'undefined' ? window : globalThis);
