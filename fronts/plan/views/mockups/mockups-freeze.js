// @ts-check
/* global api, esc, t, showToast, errMsg */
// The Mockups editor's freeze and its issues drawer (#346, design frame Cg of craftorio-docs
// assets/issues/mockups-redesign/), apart from mockup-editor.js (which wires it into its next step and its clicks).
// - The next step after the review is "Congelar a vN" (N: the number of versions, the lock icon); it needs the
//   project's UI kit (#345: api.readMockupKit not null, ed.kit as mockups-kit-drawer.js read it): without one it stays disabled and
//   says why (mockups.freeze_needs_kit), never freezing. The kit is a prerequisite to freeze, not to open or draw.
// - A freeze (mockups:freeze, once per version: freezeOnce) offers the issues drawer, never forces it: the drawer
//   (mockups-issues-drawer, drawn into #mockups-issues-host while open, the bottom sheet over the bar like the
//   designer drawer) lists one issue per selected region (mockups-issue-row, data-mid) with the crop of the frozen
//   version (its short sha), the project's repository and the Discovery card the mockup is attached to. It creates
//   nothing: its next step "Preparar as issues desta tela" crops the regions (mockups:crops) and asks the main
//   window for the #258 commit dialog ('mockups:prepare-issues'), where nothing is filed before the confirm.
// - "Congelar sem criar issues agora" (data-mockups-freeze-skip) closes it, the version stays frozen, and the next
//   step becomes "Iniciar uma run de desenvolvimento"; Fechar (data-mockups-issues-close) leaves the next step on
//   "Preparar as issues desta tela", which opens the drawer again (Mais keeps the same entry).
// window.MockupsFreeze.create(ed, q, { toMain, errorLine, renderNextStep, renderSide, startRun }) → { closeIssues,
// freezeOnce, loadContext, openIssues, prepareIssues, render, skip, step }: ed is the editor's state (issuesOpen,
// issuesSkipped, kit, card, repo, frozen, selection, versions), q its root's querySelector.
// Test ids: mockups-issues-drawer, mockups-issue-row, mockups-freeze-skip, mockups-issues-close, mockups-issues-repo.
(() => {
  const icon = (/** @type {string} */ name) => window.Icons.icon(name);
  const sha7 = (/** @type {any} */ c) => String(c || '').slice(0, 7);
  // a Discovery column's title: discovery.js's own (window.DiscoveryColumns), else the id as is
  const columnTitle = (/** @type {string} */ id) => window.DiscoveryColumns?.title?.({ id, title: id }) || id;

  /**
   * @param {any} ed the editor's state object (mockup-editor.js `ed`)
   * @param {(sel: string) => any} q the editor root's querySelector
   * @param {{ toMain: (msg: any) => any, errorLine: (msg?: string) => void, renderNextStep: () => void, renderSide: () => void, startRun: () => any }} hooks
   */
  function create(ed, q, hooks) {
    // the project's repository and the Discovery card holding the screen, read with the screen (the kit, #345's
    // gate, is ed.kit as mockups-kit-drawer.js read it: the kit object, null without one)
    async function loadContext(/** @type {string} */ projectId, /** @type {any[]} */ cards, /** @type {string} */ slug) {
      ed.card = (Array.isArray(cards) ? cards : []).find((c) => window.MockupModel.attachedTo(c, slug)) || null;
      ed.attachedCard = !!ed.card;
      try {
        const projects = await api.listProjects?.();
        ed.repo = (Array.isArray(projects) ? projects : []).find((p) => p?.id === projectId)?.repo || '';
      } catch { ed.repo = ''; }
    }

    // the current version frozen once (mockups:freeze): { commit, dir }, kept for the next steps
    async function freezeOnce() {
      const commit = ed.versions[0]?.commit;
      if (!commit) return null;
      if (ed.frozen?.commit !== commit) {
        const out = await api.freezeMockupVersion(ed.projectId, ed.slug, commit);
        ed.frozen = { commit, dir: out?.dir || '' };
      }
      return ed.frozen;
    }
    async function freeze() {
      if (!ed.kit) return;
      try {
        const frozen = await freezeOnce();
        if (!frozen) return;
        showToast(t('mockups.frozen', { commit: sha7(frozen.commit) }), ed.slug);
        openIssues(); // offered, never forced
      } catch (e) { hooks.errorLine(errMsg(e)); }
    }

    // the drawer shares the bottom with the designer drawer and the versions strip: it closes them, and the
    // document picker (redrawn by renderNextStep)
    function openIssues() {
      if (!ed.frozen) return;
      Object.assign(ed, { issuesOpen: true, chatOpen: false, pick: null, panel: ed.panel === 'versions' ? null : ed.panel });
      hooks.renderSide();
      hooks.renderNextStep();
    }
    function closeIssues() {
      ed.issuesOpen = false;
      hooks.renderNextStep();
    }
    function skip() {
      Object.assign(ed, { issuesOpen: false, issuesSkipped: true });
      showToast(t('mockups.freeze_skipped', { n: ed.versions.length }), ed.slug);
      hooks.renderNextStep();
    }

    // #195 a remote desktop window (window.desktopCapture, remote-window-preload.js) has no host on the engine to
    // capture it: the page captures itself and crops each box here (regions[i].data, a PNG data URL, which
    // mockups:crops keeps as is). Elsewhere (local: the host captures; a browser: placeholders) regions go unchanged.
    async function cropInPage(/** @type {any[]} */ regions) {
      const capture = Reflect.get(window, 'desktopCapture')?.capturePage; // the remote window's preload only
      if (typeof capture !== 'function' || typeof Image !== 'function') return regions;
      try {
        const shot = await capture();
        if (!shot) return regions;
        const img = new Image();
        await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = shot; });
        const scale = (img.naturalWidth || img.width) / (window.innerWidth || img.naturalWidth || img.width || 1) || 1;
        return regions.map((r) => {
          if (!r.box) return r;
          const [x, y, w, h] = r.box.map((/** @type {number} */ n) => Math.max(0, Math.round(n * scale)));
          if (!w || !h) return r;
          const c = window.document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d')?.drawImage(img, x, y, w, h, 0, 0, w, h);
          return { ...r, data: c.toDataURL('image/png') };
        });
      } catch { return regions; }
    }

    // the selected regions cropped (mockups:crops), then the main window's #258 commit dialog with them
    async function prepareIssues() {
      const commit = ed.frozen?.commit || ed.versions[0]?.commit;
      if (!commit) return;
      if (!ed.selection.length) { hooks.errorLine(t('mockups.prepare_select_first')); return; }
      try {
        // the inspector's box is in the canvas' coordinates: the host captures the window's
        const at = q('#mockup-canvas')?.getBoundingClientRect?.() || { left: 0, top: 0 };
        const inWindow = (/** @type {any} */ b) => (Array.isArray(b) && b.length === 4 ? [b[0] + (at.left || 0), b[1] + (at.top || 0), b[2], b[3]] : null);
        const regions = await cropInPage(ed.selection.map((/** @type {any} */ s) => ({ mid: s.mid, box: inWindow(s.box) })));
        const crops = await api.saveMockupCrops(ed.projectId, ed.slug, commit, regions);
        await hooks.toMain({ name: 'mockups:prepare-issues', target: { projectId: ed.projectId, slug: ed.slug, commit, crops } });
        hooks.errorLine('');
      } catch (e) { hooks.errorLine(errMsg(e)); }
    }

    // the one next step once reviewed: Congelar a vN (behind the kit) → the drawer's Preparar as issues desta tela
    // (commit dialog) / after the skip Iniciar uma run de desenvolvimento / closed, Preparar as issues desta tela
    function step() {
      if (!ed.frozen) {
        const label = t('mockups.freeze_version', { n: ed.versions.length });
        return ed.kit
          ? { label, iconName: 'lock', run: freeze, help: t('mockups.freeze_help'), attr: 'data-mockup-freeze' }
          : { label, iconName: 'lock', run: () => {}, blocked: t('mockups.freeze_needs_kit'), attr: 'data-mockup-freeze' };
      }
      if (ed.issuesOpen) {
        return { label: t('mockups.prepare_screen_issues'), iconName: 'issues', run: prepareIssues, help: t('mockups.prepare_issues_help'), blocked: ed.selection.length ? '' : t('mockups.prepare_select_first'), attr: 'data-mockup-prepare-issues' };
      }
      if (ed.issuesSkipped) return { label: t('mockups.start_run'), iconName: 'play', run: hooks.startRun, help: t('mockups.start_run_help'), attr: 'data-mockup-start-run' };
      return { label: t('mockups.prepare_screen_issues'), iconName: 'issues', run: openIssues, help: t('mockups.prepare_screen_issues_help'), attr: 'data-mockup-open-issues' };
    }

    function rowsHtml() {
      const commit = sha7(ed.frozen?.commit);
      if (!ed.selection.length) return `<p class="muted small mockups-issues-empty">${esc(t('mockups.issues_empty'))}</p>`;
      return ed.selection.map((/** @type {any} */ s) => {
        const title = s.kit || s.text || s.selector || s.mid;
        return `<article class="mockups-issue-row" data-testid="mockups-issue-row" data-mid="${esc(s.mid)}">
            <span class="badge neutral mono" title="${esc(t('mockups.issue_crop', { mid: s.mid, commit }))}">${icon('issues')}<span>${esc(commit)}</span></span>
            <strong class="mockups-issue-title" title="${esc(title)}">${esc(title)}</strong>
            <span class="muted small mono">${esc(t('mockups.issue_crop', { mid: s.mid, commit }))}</span>
            <span class="badge neutral">${esc(t('mockups.issue_will_create'))}</span>
          </article>`;
      }).join('');
    }

    function drawerHtml() {
      // 'https://github.com/o/r(.git)' or 'git@github.com:o/r.git' → 'o/r' (the platform adapters' parser)
      const repo = ed.repo ? window.Platforms?.parseRepoUrl?.(ed.repo)?.path || ed.repo : '';
      const card = ed.card
        ? [t('mockups.issues_card', { title: ed.card.title || ed.card.id }), ed.card.column ? columnTitle(ed.card.column) : '', t('mockups.issues_card_attached')].filter(Boolean).join(' · ')
        : t('mockups.issues_no_card');
      const skipBtn = ed.issuesSkipped ? '' : `<button type="button" class="btn sm btn-icon" data-testid="mockups-freeze-skip" data-mockups-freeze-skip>${icon('lock')}<span>${esc(t('mockups.freeze_skip'))}</span></button>`;
      // the head is a section of its own: the rows follow it in the drawer, one article each
      return `<section class="mockups-drawer mockups-issues-drawer" data-testid="mockups-issues-drawer" aria-label="${esc(t('mockups.issues_drawer'))}">
          <section class="row mockups-drawer-head">
            <div class="mockups-issues-heading">
              <h2 class="mockups-panel-title">${icon('issues')}<span>${esc(t('mockups.issues_title'))}</span></h2>
              <p class="muted small">${esc(t('mockups.issues_help'))}</p>
            </div>
            <span class="spacer"></span>
            ${skipBtn}
            <button type="button" class="btn sm ghost btn-icon" data-testid="mockups-issues-close" data-mockups-issues-close>${icon('close')}<span>${esc(t('common.close'))}</span></button>
          </section>
          <p class="small mockups-issues-repo" data-testid="mockups-issues-repo"><span class="mono">${esc(repo || t('mockups.issues_no_repo'))}</span> · <span>${esc(card)}</span></p>
          ${rowsHtml()}
        </section>`;
    }

    function render() {
      const host = q('#mockups-issues-host');
      if (!host) return;
      const open = !!(ed.issuesOpen && ed.frozen);
      host.innerHTML = open ? drawerHtml() : '';
      host.classList?.toggle?.('hidden', !open);
    }

    return {
      closeIssues,
      freezeOnce,
      loadContext,
      openIssues,
      prepareIssues,
      render,
      skip,
      step,
    };
  }

  window.MockupsFreeze = {
    create,
  };
})();
