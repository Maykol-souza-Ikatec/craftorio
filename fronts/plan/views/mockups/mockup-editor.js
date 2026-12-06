/* global api */
// Mockup editor (#625, D6-D10): the page of the editor window (apps/desktop/host/mockups-window.js loads
// index.html?window=mockup&project=<id>&slug=<slug>). Like the Agents window (packages/ui-kit/agents-window.js),
// the shell gives way (body.mockup-window-page) to the editor: the canvas, a sandboxed iframe
// (allow-scripts only: an opaque origin, no window.api) on mockup://<project>/screens/<slug>/index.html, at
// the chosen frame's width (Q-5: Desktop 1440, Tablet 768, Phone 390); the versions (one commit per turn,
// D10: Restore makes a new commit); and the designer chat (AgentChat, pasted images become refs/, D9).
// A click on the canvas reaches the inspector inside the frame (mockup-inspector.js), whose
// postMessage({ type: 'mockup:select' }) becomes a selection chip in the chat's compose slot (a click
// replaces the selection, Shift/Ctrl/⌘ adds to it); Send builds MockupModel.buildChatMessage's fields
// (selection, refs, frame, message) for mockups:chat (one turn of the screen's persistent designer
// session, D8), then draws the new version, the designer's reply and the kit lint's problems (D11).
// The axe the canvas runs on each version (mockup:axe, apps/desktop/host/mockups-window.js) is the
// mockup-axe badge. The chat's head slot shows the next turn's estimate (D15, chat-edit) and what this
// mockup's chat has cost so far (Q-8, MockupModel.chatCostUsd). Not yet (phase 2): a selection's cropped
// image (`crop`) and the Area mode for regions. A second open of the window (mockups-window:show)
// switches the screen. #835: a new frame reloads the canvas (axe on the frame shown); variants are the
// mockup repository's branches (the current one's badge, a switch per variant, New variant → a name
// dialog, Keep asks first: the others are deleted); the chat saves on the current variant; Compare shows
// the two latest versions side by side (iframes on mockup://…?at=<sha>, the inspector outlines the
// changed data-mids, mockups:compare); Interact posts mockup:mode to the canvas, whose clicks come back as
// mockup:navigate and follow the chosen flow (MockupModel.flowTarget); the Flows box links the selected
// element to another screen (mockups:save-flow); Promote to kit (one selected element, a name dialog);
// Attach on a version: a Discovery card gets '<slug>@<sha7>.mockup.json' (mockups:attach, frozen).
// #836 the handoff: Review this screen shows its estimate (MockupModel 'review-screen') in the chat's top
// slot and reviews only on its confirm (mockups:review: kit, axe, layout findings; never on a load or a
// turn); Start a development run freezes the current version (mockups:freeze) and asks the main window
// (navigateMainWindow 'mockups:start-run') to open the Start panel with the `mockup` input, never a run;
// Prepare issues on the current version crops the selected regions (mockups:crops) and asks the main
// window ('mockups:prepare-issues') to open the #258 commit dialog with them; nothing is filed here.
// Test ids: mockup-editor, mockup-canvas, mockup-chat, mockup-selection-chip,
// mockup-frames, mockup-versions, mockup-lint, mockup-axe, mockup-chat-cost, mockup-variant-current,
// mockup-variants, mockup-variant-new, mockup-variant-keep, mockup-name-dialog, mockup-compare-open,
// mockup-compare, mockup-compare-before, mockup-compare-after, mockup-compare-close, mockup-changed (inside
// a side), mockup-interact, mockup-flows, mockup-flow-select, mockup-flow-new, mockup-link-target,
// mockup-link, mockup-promote, mockup-attach, mockup-attach-dialog,
// mockup-cost-estimate, mockup-review-confirm, mockup-review-finding, mockup-prepare-issues (More's entry),
// mockup-components-source, mockup-designer-loader,
// mockup-designer-open-run, mockup-designer-failed, mockup-designer-retry, mockup-designer-delete,
// mockup-chat-disabled-reason, mockups-chat-model (#194).
// #194 the chat's head has a model select (every agent CLI's models, window.ChatModels) on the model the
// screen was made with (mockups:list designer_provider / designer_model, else chat-edit's model); the turn
// estimate names it and Send passes it to mockups:chat (another model: the designer's session starts fresh).
// #192 a screen whose first version the designer is still drawing (mockups:list `designer`) shows a large
// loader instead of the canvas, the chat disabled; a failed run shows Try again (mockups:retry-screen) and
// Delete (mockups:delete-screen); Open run asks the main window ('mockups:open-run').
// #837: the components badge says whether the screen uses the project's live Storybook components or the
// static kit (meta.json `components`); Share a live link stays disabled until the security review (#466–#470).
// #195 a remote engine: the canvas and Compare frames load from the engine's /mockup/<id>/… route
// (MockupModel.mockupUrl) when api.platform is 'browser'; mount(el, { projectId, slug, navigate, close }) and
// unmount() serve the in-page editor of a browser (mockups.js), whose handoffs go to `navigate` instead of
// the main window; a remote desktop window (window.desktopCapture) crops the selected regions itself.
// #343 canvas first (the Documents editor's shell, #325): a slim header (mockups-header: the screen's full title,
// the variant button that opens the variants popover with New variant / Keep, the version, and one health pill,
// mockups-health-pill, "1 problem" in words, opening mockups-health-details: the lint, axe and components lines);
// the canvas (#mockup-stage, mockups-canvas) with the floating toolbar (mockups-toolbar.js: Draw | Interact,
// device, zoom, Focus; the screen at its real size, scaled); a side panel (the chat, Versions with Compare and
// Flows, Kit); the bottom bar (mockups-bottom-bar: Ask the designer, Versions, Kit, More, and the one filled next
// step mockups-next-step: Review this screen → Freeze → Prepare issues for a screen attached to a Discovery card,
// else Start a development run; a new version starts over); More (mockups-more-menu, Menu.menuHtml): Export .zip,
// Attach to a Discovery card, Prepare issues (refused until frozen), Share (refused until the security review),
// Delete this screen. Focus mode (F, not while typing; Esc or mockups-focus-exit leaves) keeps the canvas only.
// Test ids (#343): mockups-header, mockups-health-pill, mockups-health-details, mockups-canvas, mockups-toolbar,
// mockups-zoom-label, mockups-bottom-bar, mockups-next-step, mockups-more-menu, mockups-focus-exit,
// mockups-side, mockups-versions-panel, mockups-kit-panel.
// Uses app.js globals at call time (esc, api, errMsg, showToast, fmtCost), AgentChat, MockupModel, Menu, Icons,
// MockupsToolbar, MockupsActions (mockups.js).
(() => {
  const query = () => { try { return new URLSearchParams(window.location?.search || ''); } catch { return new URLSearchParams(); } };
  const isWindowPage = () => query().get('window') === 'mockup';
  // projectId, slug, frame (a FRAMES id), selection ([inspector descriptions]), versions, problems (kit
  // lint), axe (the canvas' violations, null before it reports), totalUsd (the chat's cost so far)
  // #835: variant / variants (the repository's branches), screens (mockups:list), flows ([{ name }]), flow
  // (the chosen flow { name, links } or null), mode ('select' | 'interact'), compare (null or { from, to,
  // changed }), dialog (what the name dialog does: 'variant' | 'promote')
  const ed = {
    projectId: null, slug: null, frame: null, selection: [], versions: [], problems: [], axe: null, totalUsd: 0, chat: null, root: null,
    variant: 'main', variants: [], screens: [], flows: [], flow: null, mode: 'select', compare: null, dialog: null, attach: null,
    // #192 designer: the screen's mockups:list `designer` ({ runId, startedAt } while its first version is
    // drawn, `failed` after its run failed), null once drawn; tick: the loader's elapsed-time timer
    designer: null, tick: null, history: [],
    // #194 provider / model: the chat's designer (the screen's designer_provider / designer_model, else
    // chat-edit's model for a screen made before #194, until the user picks another in the chat); modelFor: the slug they were read for
    // (its screen found), modelDefaultFor: the slug the default was set for while the screen was not found
    provider: null, model: null, modelFor: null, modelDefaultFor: null,
    // #194 screenModel: the screen's own { provider, model } (null before #194); loaderEstimate: the service's
    // generate-screen estimate for it, shown by the first version's loader
    loaderEstimate: null, screenModel: null,
    // #195 the in-page editor's handoff handler and its close (null in the editor window)
    navigate: null, close: null,
    // #343 zoom ('fit' or a percentage) and fitPct (the stage's fit), focus (Focus mode), the next step's
    // progress on the version stepFor (reviewed, frozen: freezeMockupVersion's { commit, dir }), attachedCard
    // (a Discovery card holds a version), panel ('versions' | 'kit' | null), chatOpen, the open More menu, the
    // stage's resize observer
    zoom: 'fit', fitPct: 100, focus: false, stepFor: null, reviewed: false, frozen: null, attachedCard: false,
    panel: null, chatOpen: true, menu: null, observer: null,
  };
  const icon = (name) => window.Icons.icon(name);
  const frames = () => window.MockupModel.FRAMES;
  const money = (n) => (window.I18n?.formatCost ? window.I18n.formatCost(n) : `$${(Number(n) || 0).toFixed(2)}`);
  const q = (sel) => ed.root?.querySelector(sel) || null;
  // #195 the engine's /mockup/ route in a browser or a remote desktop window, else mockup://
  const screenUrl = (query) => window.MockupModel.mockupUrl(ed.projectId, `screens/${encodeURIComponent(ed.slug)}/index.html`, query, api.platform === 'browser');
  const canvasUrl = (bust) => screenUrl(bust ? `?v=${encodeURIComponent(bust)}` : '');
  // #195 a handoff to the main window; the in-page editor (a browser) has no main window: its own page handles it
  const toMain = (msg) => (ed.navigate ? ed.navigate(msg) : api.navigateMainWindow?.(msg));

  // #343 a bottom bar button: its icon, then its label
  const barButton = (label, iconName, attrs) => `<button type="button" class="btn sm ghost mockups-bar-btn" ${attrs}>${icon(iconName)}<span>${esc(label)}</span></button>`;

  function markup() {
    return `
      <div class="mockup-editor" data-testid="mockup-editor">
        ${dialogsMarkup()}
        <header id="mockups-header" class="mockups-header" data-testid="mockups-header">
          <h1 id="mockup-title" class="mockups-title"></h1>
          <button type="button" id="mockup-variant-current" class="badge neutral mono mockups-variant" data-testid="mockup-variant-current" data-mockups-variant-menu aria-haspopup="true" aria-expanded="false" aria-controls="mockups-variants-pop" title="${esc(t('mockups.variant_current'))}"></button>
          <span id="mockup-version" class="badge neutral mono"></span>
          <button type="button" id="mockups-health-pill" class="badge mockups-health" data-testid="mockups-health-pill" data-mockups-health aria-expanded="false" aria-controls="mockups-health-details"></button>
        </header>
        <div id="mockups-variants-pop" class="mockups-popover mockups-variants-pop hidden" role="group" aria-label="${esc(t('mockups.variants'))}">
          <div id="mockup-variants" class="seg sm" role="group" aria-label="${esc(t('mockups.variants'))}" data-testid="mockup-variants"></div>
          <div class="row">
            <button type="button" class="btn sm" data-testid="mockup-variant-new" data-mockup-variant-new>${icon('branch')}<span>${t('mockups.variant_new')}</span></button>
            <button type="button" class="btn sm ghost hidden" id="mockup-variant-keep" data-testid="mockup-variant-keep" data-mockup-variant-keep>${icon('check')}<span>${t('mockups.keep_variant')}</span></button>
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
            </div>
            ${window.MockupsToolbar.markup(ed)}
          </div>
          <aside id="mockups-side" class="mockup-side" data-testid="mockups-side">
            <section id="mockups-versions-panel" class="mockup-versions-box hidden" data-testid="mockups-versions-panel" aria-label="${esc(t('mockups.versions'))}">
              <div class="row mockups-panel-head">
                <h2 class="mockups-panel-title">${t('mockups.versions')}</h2>
                <button type="button" class="btn sm" id="mockup-compare-open" data-testid="mockup-compare-open" data-mockup-compare disabled>${icon('compare')}<span>${t('mockups.compare')}</span></button>
              </div>
              <ol id="mockup-versions" class="mockup-versions" data-testid="mockup-versions"></ol>
              <details class="mockups-flows-box" data-testid="mockup-flows">
                <summary>${icon('flow')} ${t('mockups.flows')}</summary>
                <div id="mockup-flows" class="mockup-flows"></div>
              </details>
            </section>
            <section id="mockups-kit-panel" class="mockup-versions-box hidden" data-testid="mockups-kit-panel" aria-label="${esc(t('mockups.kit_tab'))}">
              <h2 class="mockups-panel-title">${t('mockups.kit_tab')}</h2>
              <p id="mockups-kit-source" class="small"></p>
              <p class="muted small">${t('mockups.kit_panel_help')}</p>
              <button type="button" id="mockups-kit-promote" class="btn sm" data-mockup-promote>${icon('kit')}<span>${t('mockups.promote')}</span></button>
            </section>
            <div id="mockup-chat" class="mockup-chat" data-testid="mockup-chat"></div>
          </aside>
        </div>
        <footer id="mockups-bottom-bar" class="mockups-bottom-bar" data-testid="mockups-bottom-bar">
          ${barButton(t('mockups.ask_designer'), 'chat', 'id="mockups-designer-btn" data-mockups-designer aria-pressed="true"')}
          ${barButton(t('mockups.versions'), 'history', 'id="mockups-versions-btn" data-mockups-versions aria-pressed="false"')}
          ${barButton(t('mockups.kit_tab'), 'kit', 'id="mockups-kit-btn" data-mockups-kit aria-pressed="false"')}
          ${barButton(t('mockups.more'), 'more', 'id="mockups-more-btn" data-mockups-more aria-haspopup="menu" aria-expanded="false"')}
          <span class="spacer"></span>
          <button type="button" id="mockups-next-step" class="btn primary mockups-next-step" data-testid="mockups-next-step" data-mockups-next-step>${icon('check')}<span>${t('mockups.review_screen')}</span></button>
        </footer>
        <div id="mockups-more-host" class="mockups-more-host"></div>
        <button type="button" id="mockups-focus-exit" class="btn sm mockups-focus-exit hidden" data-testid="mockups-focus-exit" data-mockups-focus-exit title="${esc(t('mockups.focus_exit'))} (Esc)">${icon('close')}<span>${t('mockups.focus_exit')}</span></button>
      </div>`;
  }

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

  const errorLine = (msg) => { const p = q('#mockup-error'); if (p) p.textContent = msg || ''; };

  // ---- the canvas and its frame -----------------------------------------------------------------
  function applyFrame() {
    const f = frames().find((x) => x.id === ed.frame) || frames()[0];
    const canvas = q('#mockup-canvas');
    if (canvas) canvas.style.width = `${f.width}px`;
    ed.root?.querySelectorAll('[data-mockup-frame]').forEach((b) => {
      const on = b.dataset.mockupFrame === f.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    window.MockupsToolbar.apply(ed, q); // #343 the real size, scaled to the zoom
  }

  // #835 a new frame reloads the canvas: axe (and the lint badge's turn) run on the frame shown
  function reloadCanvas() {
    const canvas = q('#mockup-canvas');
    if (!canvas || !ed.projectId || !ed.slug) return;
    ed.axe = null;
    canvas.src = canvasUrl(`${ed.versions[0]?.commit || Date.now()}-${ed.frame}`);
    renderHead();
  }

  // the canvas' inspector follows the editor's mode after every load (a flow's click loads another screen)
  function postMode() {
    q('#mockup-canvas')?.contentWindow?.postMessage({ type: 'mockup:mode', mode: ed.mode }, '*');
  }

  function renderTools() {
    q('#mockup-variant-current').textContent = ed.variant || '';
    const others = ed.variants.length > 1 ? ed.variants : [];
    q('#mockup-variants').innerHTML = others.map((v) => `<button type="button" data-mockup-variant="${esc(v.name)}" aria-pressed="${v.name === ed.variant}" class="${v.name === ed.variant ? 'active' : ''}">${esc(v.name)}</button>`).join('');
    q('#mockup-variants').classList.toggle('hidden', !others.length);
    q('#mockup-variant-keep').classList.toggle('hidden', !others.length);
    const compare = q('#mockup-compare-open');
    compare.disabled = ed.versions.length < 2;
    compare.title = compare.disabled ? t('mockups.compare_needs_two') : '';
    window.MockupsToolbar.apply(ed, q); // Draw | Interact pressed
  }

  // #343 the health pill: the kit lint's problems and the canvas' axe violations, in words
  function renderHealth() {
    const count = ed.problems.length + (ed.axe ? (ed.axe.violations || []).length + (ed.axe.error ? 1 : 0) : 0);
    const pill = q('#mockups-health-pill');
    pill.className = `badge mockups-health ${count ? 'warning' : 'success'}`;
    pill.innerHTML = `${icon(count ? 'alert' : 'check')}<span>${esc(count ? t('mockups.health_problems', { count }) : t('mockups.health_clean'))}</span>`;
    const list = q('#mockups-health-axe');
    if (list) list.innerHTML = (ed.axe?.violations || []).map((x) => `<li><span class="mono">${esc(x.id)}</span> <span class="muted">${esc(x.help || '')}</span></li>`).join('');
  }

  // #343 the one filled next step: Review this screen → Freeze → Prepare issues (attached) / Start a development run
  function nextStep() {
    if (!ed.reviewed) return { label: t('mockups.review_screen'), iconName: 'check', run: openReview };
    if (!ed.frozen) return { label: t('mockups.freeze'), iconName: 'freeze', run: freeze, help: t('mockups.freeze_help') };
    return ed.attachedCard
      ? { label: t('mockups.prepare_issues'), iconName: 'issues', run: prepareIssues, help: t('mockups.prepare_issues_help') }
      : { label: t('mockups.start_run'), iconName: 'play', run: startRun, help: t('mockups.start_run_help') };
  }
  function renderNextStep() {
    const btn = q('#mockups-next-step');
    if (!btn) return;
    const step = nextStep();
    const why = ed.designer || !ed.versions.length ? t('mockups.next_step_wait') : '';
    btn.innerHTML = `${icon(step.iconName)}<span>${esc(step.label)}</span>`;
    btn.disabled = !!why;
    btn.title = why || step.help || '';
  }

  function renderHead() {
    const latest = ed.versions[0];
    renderTools();
    q('#mockup-title').textContent = ed.screens.find((s) => s.slug === ed.slug)?.title || ed.slug || '';
    q('#mockup-version').textContent = latest ? `v${ed.versions.length} · ${String(latest.commit).slice(0, 7)}` : '';
    renderHealth();
    renderNextStep();
    const lint = q('#mockup-lint');
    lint.className = `badge ${ed.problems.length ? 'warning' : 'success'}`;
    lint.textContent = ed.problems.length ? t('mockups.lint_problems', { count: ed.problems.length }) : t('mockups.lint_clean');
    lint.title = ed.problems.map((p) => `${p.rule}: ${p.value}`).join('\n');
    const axe = q('#mockup-axe');
    axe.classList.toggle('hidden', !ed.axe);
    if (ed.axe) {
      const v = ed.axe.violations || [];
      axe.className = `badge ${ed.axe.error || v.length ? 'warning' : 'success'}`;
      axe.textContent = v.length ? t('mockups.axe_problems', { count: v.length }) : t('mockups.axe_clean');
      axe.title = ed.axe.error || v.map((x) => `${x.id} (${x.impact || '—'}, ${x.nodes}): ${x.help}`).join('\n');
    }
  }

  // #194 SetupModel's badge of a CLI not installed or not signed in (the app's state.cliTools, start-drawer.js), else null
  function cliOff(key) {
    const tools = typeof state !== 'undefined' && Array.isArray(state?.cliTools) ? state.cliTools : [];
    const tool = tools.find((x) => x?.id === key);
    const badge = tool && window.SetupModel?.statusBadge ? window.SetupModel.statusBadge(tool) : null;
    return badge && (badge.state === 'missing' || badge.state === 'signed-out') ? badge : null;
  }
  // #194 the chat's model select: every agent CLI's models (window.ChatModels), one group per CLI, on ed.model;
  // a CLI that is not ready is a disabled group with the reason (the screen's own model stays choosable)
  function chatModelSelect() {
    const groups = Object.values(window.ChatModels?.PROVIDERS || {}).map((p) => {
      const models = p.key === ed.provider ? (window.ChatModels.modelsWith?.(p.key, ed.model) || p.models) : p.models;
      const opts = models.map((m) => `<option value="${esc(m)}"${m === ed.model ? ' selected' : ''}>${esc(window.Robots?.plaqueFor?.(m) || m)}</option>`).join('');
      const badge = p.key === ed.provider ? null : cliOff(p.key);
      const label = badge ? `${p.label} (${badge.label})` : p.label;
      return `<optgroup label="${esc(label)}"${badge ? ` disabled title="${esc(badge.label)}"` : ''}>${opts}</optgroup>`;
    }).join('');
    return window.Select.markup(`id="mockups-chat-model" class="mockup-chat-model" data-testid="mockups-chat-model" aria-label="${esc(t('mockups.designer_model'))}"`, groups);
  }

  // D15/Q-8: the next turn's estimate (#194 for the chat's model) and the chat's total, in the chat's head
  // slot; the model select in its pills slot, above the composer
  function renderCost() {
    const box = ed.chat?.slot?.('head');
    if (!box) return;
    const e = window.MockupModel.estimateCost('chat-edit', { provider: ed.provider, model: ed.model });
    const estimate = t('mockups.estimate', { min: money(e.min), max: money(e.max), model: e.model || '—' });
    box.innerHTML = `<p class="muted small mockup-chat-cost" data-testid="mockup-chat-cost">${esc(t('mockups.chat_cost', { estimate, total: money(ed.totalUsd) }))}</p>`;
    const pills = ed.chat?.slot?.('pills');
    if (!pills) return;
    pills.innerHTML = chatModelSelect();
    const select = pills.querySelector?.('#mockups-chat-model');
    if (select) { select.value = ed.model; select.onchange = () => chooseChatModel(select.value); }
  }

  // #194 another model for the next turns (the designer's session starts fresh, mockups:chat)
  function chooseChatModel(model) {
    if (!model) return;
    const type = window.ChatModels?.typeOf?.(model);
    ed.model = model;
    ed.provider = window.ChatModels?.PROVIDERS?.[type]?.key || ed.provider;
    renderCost();
  }

  function renderVersions() {
    const list = q('#mockup-versions');
    if (!list) return;
    list.innerHTML = ed.versions.map((v, i) => `
      <li class="row">
        <span class="mono small" title="${esc(v.commit)}">${esc(String(v.commit).slice(0, 7))}</span>
        <span class="small mockup-version-msg" title="${esc(v.message || '')}">${esc(v.message || '')}</span>
        ${i === 0 ? `<span class="badge neutral">${t('mockups.current')}</span>` : `<button type="button" class="btn sm ghost" data-mockup-restore="${esc(v.commit)}">${icon('history')}<span>${t('mockups.restore')}</span></button>`}
        <button type="button" class="btn sm ghost" data-testid="mockup-attach" data-mockup-attach="${esc(v.commit)}" aria-label="${esc(t('mockups.attach_named', { commit: String(v.commit).slice(0, 7) }))}">${icon('paperclip')}<span>${t('mockups.attach')}</span></button>
      </li>`).join('');
  }

  // ---- #835 flows: link the selected element to another screen; Interact follows the links ---------
  function renderFlows() {
    const box = q('#mockup-flows');
    if (!box) return;
    const others = ed.screens.filter((s) => s.slug !== ed.slug);
    const links = (ed.flow?.links || []).filter((l) => l.from.screen === ed.slug);
    const one = ed.selection.length === 1;
    box.innerHTML = `
      <div class="row mockup-flows-pick">
        <label class="sr-only" for="mockup-flow-select">${t('mockups.flows')}</label>
        ${window.Select.markup('id="mockup-flow-select" data-testid="mockup-flow-select"', [['', t('mockups.flow_none')], ...ed.flows.map((f) => [f.name, f.name])], ed.flow?.name ?? '')}
        <button type="button" class="btn sm ghost" data-testid="mockup-flow-new" data-mockup-flow-new>${t('mockups.flow_new')}</button>
      </div>
      ${ed.flow ? `
        <ul class="mockup-flow-links small">${links.length ? links.map((l) => `<li><span class="mono">${esc(l.from.mid)}</span> → ${esc(l.to)}</li>`).join('') : `<li class="muted">${t('mockups.flow_no_links')}</li>`}</ul>
        <div class="row mockup-flows-pick">
          <label class="sr-only" for="mockup-link-target">${t('mockups.link_to')}</label>
          ${window.Select.markup(`id="mockup-link-target" data-testid="mockup-link-target"${others.length ? '' : ' disabled'}`, others.map((s) => [s.slug, s.title || s.slug]))}
          <button type="button" class="btn sm" data-testid="mockup-link" data-mockup-link${one && others.length ? '' : ' disabled'} title="${esc(t('mockups.link_help'))}">${t('mockups.link_selection')}</button>
        </div>` : `<p class="muted small">${t('mockups.flow_help')}</p>`}`;
  }

  async function chooseFlow(name) {
    try { ed.flow = name ? await api.readMockupFlow(ed.projectId, name) : null; } catch (e) { errorLine(errMsg(e)); ed.flow = null; }
    renderFlows();
  }

  async function linkSelection() {
    const to = q('#mockup-link-target')?.value;
    const mid = ed.selection[0]?.mid;
    if (!ed.flow || !to || !mid) return;
    const links = [...ed.flow.links.filter((l) => !(l.from.screen === ed.slug && l.from.mid === mid)), { from: { screen: ed.slug, mid }, to }];
    try {
      await api.saveMockupFlow(ed.projectId, ed.flow.name, links);
      ed.flow = { name: ed.flow.name, links };
      showToast(t('mockups.linked', { mid, to }), ed.flow.name);
      renderFlows();
    } catch (e) { errorLine(errMsg(e)); }
  }

  function toggleInteract() { setMode(ed.mode === 'interact' ? 'select' : 'interact'); }
  // #343 the toolbar's Draw | Interact
  function setMode(mode) {
    ed.mode = mode === 'interact' ? 'interact' : 'select';
    if (ed.mode === 'interact') { ed.selection = []; renderChips(); }
    postMode();
    renderTools();
  }

  // ---- #343 the shell: focus mode, the side panels, the popovers, the More menu ---------------------
  function setFocus(on) {
    ed.focus = !!on;
    ed.root?.classList.toggle('mockups-focus', ed.focus);
    for (const id of ['#mockups-header', '#mockups-toolbar', '#mockups-bottom-bar']) q(id)?.classList.toggle('hidden', ed.focus);
    q('#mockups-focus-exit')?.classList.toggle('hidden', !ed.focus);
    if (ed.focus) { closePopovers(); closeMore(); }
    if (ed.zoom === 'fit') window.MockupsToolbar.apply(ed, q);
  }

  // the side panel: the chat (Ask the designer), Versions or Kit above it; the stage takes the room left
  function renderSide() {
    q('#mockups-versions-panel')?.classList.toggle('hidden', ed.panel !== 'versions');
    q('#mockups-kit-panel')?.classList.toggle('hidden', ed.panel !== 'kit');
    q('#mockup-chat')?.classList.toggle('hidden', !ed.chatOpen);
    q('#mockups-side')?.classList.toggle('hidden', !ed.chatOpen && !ed.panel);
    q('#mockups-designer-btn')?.setAttribute('aria-pressed', String(ed.chatOpen));
    q('#mockups-versions-btn')?.setAttribute('aria-pressed', String(ed.panel === 'versions'));
    q('#mockups-kit-btn')?.setAttribute('aria-pressed', String(ed.panel === 'kit'));
    if (ed.zoom === 'fit') window.MockupsToolbar.apply(ed, q);
  }
  const togglePanel = (panel) => { ed.panel = ed.panel === panel ? null : panel; renderSide(); };
  function openChat() {
    ed.chatOpen = true;
    renderSide();
  }
  function toggleChat() {
    ed.chatOpen = !ed.chatOpen;
    renderSide();
    if (ed.chatOpen) q('#mockup-chat textarea')?.focus?.({ preventScroll: true });
  }

  const POPOVERS = { health: ['#mockups-health-details', '#mockups-health-pill'], variants: ['#mockups-variants-pop', '#mockup-variant-current'] };
  function togglePopover(name) {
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

  // More: Menu.menuHtml / bindMenu / place; a refused entry says why in its title (aria-disabled)
  function moreItems() {
    const commit = ed.versions[0]?.commit;
    return [
      { id: 'export', iconHtml: icon('download'), label: t('mockups.export_zip') },
      { id: 'attach', iconHtml: icon('paperclip'), label: t('mockups.attach_to_card'), disabledReason: commit ? '' : t('mockups.next_step_wait') },
      { id: 'prepare', iconHtml: icon('issues'), label: t('mockups.prepare_issues'), testid: 'mockup-prepare-issues', disabledReason: ed.frozen ? '' : t('mockups.freeze_first'), title: t('mockups.prepare_issues_help') },
      { id: 'share', iconHtml: icon('share'), label: t('mockups.share'), disabledReason: t('mockups.live_link_blocked') },
      { divider: true },
      { id: 'delete', iconHtml: icon('trash'), label: t('mockups.delete_this_screen'), danger: true },
    ];
  }
  function openMore() {
    const host = q('#mockups-more-host');
    const anchor = q('#mockups-more-btn');
    if (!host) return;
    host.innerHTML = window.Menu.menuHtml(moreItems(), { label: t('mockups.more'), testid: 'mockups-more-menu', className: 'mockups-more-menu' });
    const menu = host.querySelector('.ui-menu');
    anchor?.setAttribute('aria-expanded', 'true');
    const picks = {
      export: () => window.MockupsActions?.exportZip?.(ed.projectId, errorLine),
      attach: () => openAttach(ed.versions[0]?.commit),
      prepare: prepareIssues,
      delete: deleteScreen,
    };
    window.Menu.place(menu, anchor);
    // bound once the click that opened it is over (it must not count as a click outside)
    const opened = { bound: null, close() { this.bound?.close(); } };
    ed.menu = opened;
    setTimeout(() => {
      if (ed.menu !== opened) return;
      opened.bound = window.Menu.bindMenu(menu, { anchor, onPick: (id) => { closeMore(); picks[id]?.(); }, onClose: () => closeMore() });
      menu?.querySelector?.(window.Menu.ENTRY)?.focus?.({ preventScroll: true });
    }, 0);
  }
  function closeMore() {
    ed.menu?.close();
    ed.menu = null;
    const host = q('#mockups-more-host');
    if (host) host.innerHTML = '';
    q('#mockups-more-btn')?.setAttribute('aria-expanded', 'false');
  }
  const toggleMore = () => (ed.menu ? closeMore() : openMore());

  // ---- #835 Compare: the two latest versions side by side, the changed data-mids highlighted --------
  async function openCompare() {
    const [newer, older] = ed.versions;
    if (!newer || !older) return;
    try {
      const r = await api.compareMockupVersions(ed.projectId, ed.slug, older.commit, newer.commit);
      ed.compare = { from: older.commit, to: newer.commit, changed: Array.isArray(r?.changed) ? r.changed : [] };
    } catch (e) { errorLine(errMsg(e)); return; }
    const side = (id, commit, label) => `
      <figure class="mockup-compare-side">
        <figcaption class="small"><span class="muted">${label}</span> <span class="mono">${esc(String(commit).slice(0, 7))}</span></figcaption>
        <iframe class="mockup-compare-frame" data-testid="${id}" sandbox="allow-scripts" title="${esc(`${label} ${String(commit).slice(0, 7)}`)}" src="${screenUrl(`?at=${encodeURIComponent(commit)}`)}"></iframe>
      </figure>`;
    const box = q('#mockup-compare');
    box.innerHTML = `
      <div class="row mockup-compare-head">
        <span class="badge ${ed.compare.changed.length ? 'warning' : 'neutral'}">${t('mockups.compare_changed', { count: ed.compare.changed.length })}</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm ghost" data-testid="mockup-compare-close" data-mockup-compare-close>${t('mockups.compare_close')}</button>
      </div>
      <div class="mockup-compare-sides">${side('mockup-compare-before', older.commit, t('mockups.compare_before'))}${side('mockup-compare-after', newer.commit, t('mockups.compare_after'))}</div>`;
    box.querySelectorAll('iframe').forEach((f) => f.addEventListener('load', () => f.contentWindow?.postMessage({ type: 'mockup:highlight', mids: ed.compare?.changed || [] }, '*')));
    box.classList.remove('hidden');
    q('#mockup-canvas').classList.add('hidden');
  }

  function closeCompare() {
    ed.compare = null;
    const box = q('#mockup-compare');
    if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
    q('#mockup-canvas')?.classList.remove('hidden');
  }

  // ---- #835 the name dialog: New variant, Promote to kit, New flow --------------------------------
  const DIALOGS = {
    variant: { title: 'mockups.variant_new', submit: 'mockups.create', help: 'mockups.variant_help' },
    promote: { title: 'mockups.promote', submit: 'mockups.promote_submit', help: 'mockups.promote_help' },
    flow: { title: 'mockups.flow_new', submit: 'mockups.create', help: 'mockups.flow_name_help' },
  };
  function openNameDialog(kind) {
    ed.dialog = kind;
    const d = DIALOGS[kind];
    q('#mockup-name-heading').textContent = t(d.title);
    q('#mockup-name-submit').textContent = t(d.submit);
    q('#mockup-name-help').textContent = t(d.help);
    q('#mockup-name-input').value = '';
    q('#mockup-name-error').textContent = '';
    openModal('#mockup-name-dialog');
    q('#mockup-name-input').focus({ preventScroll: true });
  }

  async function submitName(e) {
    e.preventDefault();
    const name = q('#mockup-name-input').value.trim();
    if (!name) { q('#mockup-name-error').textContent = t('mockups.give_a_name'); return; }
    try {
      if (ed.dialog === 'variant') {
        await api.createMockupVariant(ed.projectId, name);
        showToast(t('mockups.variant_created', { name }), ed.slug);
      } else if (ed.dialog === 'promote') {
        await api.promoteMockupToKit(ed.projectId, ed.slug, ed.selection[0]?.mid, name);
        showToast(t('mockups.promoted', { name }), ed.slug);
        ed.selection = [];
        renderChips();
      } else if (ed.dialog === 'flow') {
        const out = await api.saveMockupFlow(ed.projectId, name, []);
        ed.flow = { name: String(out?.file || name).replace(/^flows\/|\.json$/g, ''), links: [] };
      }
      closeModal('#mockup-name-dialog');
      await load(ed.projectId, ed.slug, { bust: String(Date.now()) });
    } catch (x) { q('#mockup-name-error').textContent = errMsg(x); }
  }

  async function switchVariant(name) {
    try {
      await api.switchMockupVariant(ed.projectId, name);
      await load(ed.projectId, ed.slug, { bust: `${name}-${Date.now()}` });
    } catch (e) { errorLine(errMsg(e)); }
  }

  // keep the current variant: it cannot be undone (the other branches are deleted), so it asks first
  async function keepVariant() {
    const name = ed.variant;
    const ask = typeof confirmDialog === 'function' ? confirmDialog : (title, message) => Promise.resolve(window.confirm(`${title}\n${message}`));
    if (!await ask(t('mockups.keep_variant'), t('mockups.keep_variant_confirm', { name }), t('mockups.keep_variant'))) return;
    try {
      await api.keepMockupVariant(ed.projectId, name);
      showToast(t('mockups.variant_kept', { name }), ed.slug);
      await load(ed.projectId, ed.slug, { bust: `keep-${Date.now()}` });
    } catch (e) { errorLine(errMsg(e)); }
  }

  // ---- #835 attach a version (frozen) to a Discovery card ------------------------------------------
  async function openAttach(commit) {
    ed.attach = commit;
    q('#mockup-attach-error').textContent = '';
    let cards = [];
    try { cards = await api.listDiscoveryCards?.(ed.projectId) || []; } catch (e) { q('#mockup-attach-error').textContent = errMsg(e); }
    q('#mockup-attach-card').innerHTML = cards.length
      ? cards.map((c) => `<option value="${esc(c.id)}">${esc(c.title || c.id)}</option>`).join('')
      : `<option value="">${t('mockups.attach_no_cards')}</option>`;
    openModal('#mockup-attach-dialog');
    q('#mockup-attach-card').focus({ preventScroll: true });
  }

  async function submitAttach(e) {
    e.preventDefault();
    const cardId = q('#mockup-attach-card').value;
    if (!cardId) { q('#mockup-attach-error').textContent = t('mockups.attach_no_cards'); return; }
    try {
      const att = await api.mockupAttachment(ed.projectId, ed.slug, ed.attach);
      const bytes = new TextEncoder().encode(JSON.stringify(att, null, 2));
      const data = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
      await api.addDiscoveryAttachment(ed.projectId, cardId, undefined, att.name, data);
      closeModal('#mockup-attach-dialog');
      showToast(t('mockups.attached', { commit: String(att.commit).slice(0, 7) }), att.name);
    } catch (x) { q('#mockup-attach-error').textContent = errMsg(x); }
  }

  // ---- the selection chips (the inspector's descriptions) ---------------------------------------
  function renderChips() {
    // #343 the Kit panel's Promote needs one selected element, and says so
    const promote = q('#mockups-kit-promote');
    if (promote) {
      promote.disabled = ed.selection.length !== 1;
      promote.title = promote.disabled ? t('mockups.promote_select_one') : t('mockups.promote_help');
    }
    const box = ed.chat?.slot?.('compose');
    if (!box) return;
    // #192 why the chat cannot be written in while the first version is drawn (or after its run failed)
    const reason = ed.designer
      ? `<p class="muted small mockup-chat-disabled" data-testid="mockup-chat-disabled-reason">${t(ed.designer.failed ? 'mockups.chat_disabled_failed' : 'mockups.chat_disabled_drawing')}</p>`
      : '';
    box.innerHTML = reason + ed.selection.map((s, i) => `
      <span class="mockup-chip" data-testid="mockup-selection-chip" title="${esc(s.selector || '')}">
        <span class="mono small">${esc(s.kit || s.selector?.split(' > ').pop() || s.mid)}</span>
        <span class="mockup-chip-text">${esc(s.text || '')}</span>
        <button type="button" class="btn sm ghost" data-mockup-unselect="${i}" aria-label="${t('mockups.remove_selection')}">×</button>
      </span>`).join('')
      // #835 one selected element can become a kit component
      + (ed.selection.length === 1 ? `<button type="button" class="btn sm ghost" data-testid="mockup-promote" data-mockup-promote>${t('mockups.promote')}</button>` : '');
    renderFlows();
  }

  function onMessage(e) {
    const canvas = q('#mockup-canvas');
    if (!canvas || e.source !== canvas.contentWindow) return;
    if (e.data?.type === 'mockup:axe') { ed.axe = { violations: Array.isArray(e.data.violations) ? e.data.violations : [], error: e.data.error || null }; renderHead(); return; }
    // #343 a drag on the screen itself, relayed by the inspector: the stage pans
    if (e.data?.type === 'mockup:pan') { window.MockupsToolbar.pan(q('#mockup-stage'), e.data.dx, e.data.dy); return; }
    // #835 Interact mode: the chosen flow says where a click on this element goes
    if (e.data?.type === 'mockup:navigate') {
      const to = ed.mode === 'interact' ? window.MockupModel.flowTarget(ed.flow, ed.slug, String(e.data.mid || '')) : null;
      if (to) load(ed.projectId, to);
      return;
    }
    if (e.data?.type !== 'mockup:select' || !e.data.mid) return;
    const { mid, selector, kit, text, box, html, add } = e.data;
    const picked = { mid: String(mid), selector, kit: kit || null, text, box, html };
    const at = ed.selection.findIndex((s) => s.mid === picked.mid);
    if (!add) ed.selection = [picked];
    else if (at >= 0) ed.selection.splice(at, 1);
    else ed.selection.push(picked);
    if (!ed.chatOpen && !ed.focus) openChat(); // the selection chip is in the chat
    renderChips();
    ed.chat?.refresh?.();
  }

  // ---- loading a screen -------------------------------------------------------------------------
  // #837 which components the current screen uses (meta.json `components`, mockups:list)
  function renderComponentsSource() {
    const el = q('#mockup-components-source');
    if (!el) return;
    const screen = ed.screens.find((s) => s.slug === ed.slug);
    const live = screen?.components === 'storybook';
    el.textContent = live ? t('mockups.components_storybook') : t('mockups.components_static_kit');
    el.className = `badge ${live ? 'success' : 'neutral'}`;
    const kit = q('#mockups-kit-source');
    if (kit) kit.textContent = el.textContent;
  }

  // #192 a screen whose first version the designer is drawing: the large loader (title, elapsed time, the
  // generate-screen estimate, Open run) in place of the canvas; after a failed run: the message, Try again
  // and Delete. The chat stays disabled (its reason in the compose slot) until the first version exists.
  const elapsedText = (iso) => {
    const at = Date.parse(iso || '');
    return Number.isNaN(at) ? '—' : fmtDur(Math.max(0, Date.now() - at));
  };
  function renderDesigner() {
    const box = q('#mockup-designer');
    const canvas = q('#mockup-canvas');
    const d = ed.designer;
    if (ed.tick && (!d || d.failed)) { clearInterval(ed.tick); ed.tick = null; }
    canvas?.classList.toggle('hidden', !!d);
    if (box) {
      box.classList.toggle('hidden', !d);
      const title = esc(ed.screens.find((s) => s.slug === ed.slug)?.title || ed.slug || '');
      if (!d) box.innerHTML = '';
      else if (d.failed) {
        box.innerHTML = `
          <div class="mockups-loader" role="alert" data-testid="mockup-designer-failed">
            <h2>${t('mockups.designer_failed', { title })}</h2>
            ${d.error ? `<p class="muted small" title="${esc(d.error)}">${esc(d.error)}</p>` : ''}
            <div class="row">
              <button type="button" class="btn sm primary" data-testid="mockup-designer-retry" data-mockup-retry>${t('mockups.try_again')}</button>
              <button type="button" class="btn sm ghost" data-testid="mockup-designer-delete" data-mockup-delete>${t('mockups.delete_screen')}</button>
            </div>
          </div>`;
      } else {
        // #194 the screen's own designer; a screen without one: generate-screen's default (not the chat's model)
        // (the service's answer, mockups:estimate, once it arrives; the page's MockupModel until then)
        const e = ed.loaderEstimate || window.MockupModel.estimateCost('generate-screen', ed.screenModel || {});
        box.innerHTML = `
          <div class="mockups-loader" role="status" data-testid="mockup-designer-loader">
            <span class="spinner" aria-hidden="true"></span>
            <h2>${t('mockups.designer_drawing', { title })}</h2>
            <p class="muted small">${t('mockups.running_for', { time: `<span class="mono" data-mockup-elapsed>${esc(elapsedText(d.startedAt))}</span>` })}</p>
            <p class="muted small">${esc(t('mockups.estimate', { min: money(e.min), max: money(e.max), model: e.model || '—' }))}</p>
            ${d.runId ? `<button type="button" class="btn sm" data-testid="mockup-designer-open-run" data-mockup-open-run>${t('mockups.open_run')}</button>` : ''}
          </div>`;
        if (!ed.tick && typeof setInterval === 'function') {
          ed.tick = setInterval(() => {
            const el = q('[data-mockup-elapsed]');
            if (el && ed.designer && !ed.designer.failed) el.textContent = elapsedText(ed.designer.startedAt);
          }, 1000);
        }
      }
    }
    ed.chat?.setBusy?.(!!d);
    renderChips();
  }

  const openDesignerRun = () => {
    if (!ed.designer?.runId) return;
    Promise.resolve().then(() => toMain({ name: 'mockups:open-run', target: { runId: ed.designer.runId } })).catch((e) => errorLine(errMsg(e)));
  };
  async function retryScreen() {
    if (ed.retrying) return; // one paid run per click
    ed.retrying = true;
    try {
      await api.retryMockupScreen(ed.projectId, ed.slug);
      showToast(t('mockups.designer_retried'), ed.slug);
      await load(ed.projectId, ed.slug);
    } catch (e) { errorLine(errMsg(e)); } finally { ed.retrying = false; }
  }
  // no undo (the folder and the chat go): it asks first, then the window has no screen left to show
  async function deleteScreen() {
    const title = ed.screens.find((s) => s.slug === ed.slug)?.title || ed.slug;
    const ask = typeof confirmDialog === 'function' ? confirmDialog : (h, message) => Promise.resolve(window.confirm(`${h}\n${message}`));
    if (!await ask(t('mockups.delete_screen'), t('mockups.delete_screen_confirm', { title }), t('mockups.delete_screen'))) return;
    try {
      await api.deleteMockupScreen(ed.projectId, ed.slug);
      showToast(t('mockups.deleted_screen', { title }), ed.slug);
      if (ed.close) ed.close(); else window.close?.();
    } catch (e) { errorLine(errMsg(e)); }
  }

  // the screen's versions, chat, variants, flows and screen list, read together into `ed`
  async function loadScreenData(projectId, slug) {
    try {
      const [versions, history, variants, flows, screens] = await Promise.all([
        api.listMockupVersions(projectId, slug),
        api.readMockupChat(projectId, slug),
        api.listMockupVariants?.(projectId),
        api.listMockupFlows?.(projectId),
        api.listMockups?.(projectId),
      ]);
      ed.versions = Array.isArray(versions) ? versions : [];
      ed.totalUsd = window.MockupModel.chatCostUsd(history);
      ed.history = Array.isArray(history) ? history : [];
      ed.chat?.setMessages(ed.history);
      ed.variant = variants?.current || 'main';
      ed.variants = Array.isArray(variants?.variants) ? variants.variants : [];
      ed.flows = Array.isArray(flows) ? flows : [];
      ed.screens = Array.isArray(screens) ? screens : [];
      if (ed.flow && !ed.flows.some((f) => f.name === ed.flow.name)) ed.flow = null;
    } catch (e) { errorLine(errMsg(e)); }
    // #343 the last next step: Prepare issues for a screen a Discovery card holds, else Start a development run
    try {
      const cards = await api.listDiscoveryCards?.(projectId);
      ed.attachedCard = (Array.isArray(cards) ? cards : []).some((c) => window.MockupModel.attachedTo(c, slug));
    } catch { ed.attachedCard = false; }
    // a new version starts the next steps over (reviewed and frozen hold for one version)
    const commit = ed.versions[0]?.commit || null;
    if (ed.stepFor !== commit) Object.assign(ed, { stepFor: commit, reviewed: false, frozen: null });
  }

  // the screen's designer run, its loader estimate and the chat's model, from its screen-list item
  function applyScreenItem(slug) {
    const item = ed.screens.find((s) => s.slug === slug);
    ed.designer = item?.designer || null;
    ed.screenModel = item?.designer_model ? { provider: item.designer_provider || 'claude', model: item.designer_model } : null;
    ed.loaderEstimate = null;
    if (ed.designer && !ed.designer.failed && api.estimateMockupCost) {
      Promise.resolve(api.estimateMockupCost('generate-screen', ed.screenModel?.provider, ed.screenModel?.model)).then((e) => {
        if (!e || ed.slug !== slug || !ed.designer || ed.designer.failed) return;
        ed.loaderEstimate = e;
        renderDesigner();
      }).catch(() => { /* the loader keeps the page's estimate */ });
    }
    // the screen's model, read again until the screen is found (a failed read keeps the default for now)
    if (ed.modelFor !== slug && (item || ed.modelDefaultFor !== slug)) {
      ed.modelDefaultFor = slug;
      if (item) ed.modelFor = slug;
      // a screen made before #194 (no designer_model) keeps the chat's own default (chat-edit's model)
      ed.provider = item?.designer_provider || 'claude';
      ed.model = item?.designer_model || window.MockupModel.estimateCost('chat-edit').model;
    }
  }

  async function load(projectId, slug, { bust = null } = {}) {
    ed.projectId = projectId;
    ed.slug = slug;
    errorLine('');
    if (!projectId || !slug) { errorLine(t('mockups.no_screen_chosen')); return; }
    const canvas = q('#mockup-canvas');
    closeCompare();
    await loadScreenData(projectId, slug);
    applyScreenItem(slug);
    ed.axe = null; // the new version's axe comes from the canvas
    // #192 a screen still being drawn (or whose run failed) has no canvas yet: the loader or the failure
    if (canvas && !ed.designer) canvas.src = canvasUrl(bust || ed.versions[0]?.commit || '');
    renderDesigner();
    renderHead();
    renderComponentsSource();
    renderCost();
    renderVersions();
    renderFlows();
    // #194 the chat's model select follows the CLIs' state (env:details), which may arrive after this draw
    if (typeof loadCliStatus === 'function') {
      Promise.resolve(loadCliStatus()).then(() => renderCost()).catch(() => { /* the select keeps the known states */ });
    }
  }

  // ---- the designer chat ------------------------------------------------------------------------
  async function send(text, attachments) {
    const refs = [];
    for (const a of attachments || []) {
      if (!a?.dataUrl) continue;
      const ext = (/^data:image\/(\w+)/.exec(a.dataUrl) || [])[1] || 'png';
      refs.push(await api.saveMockupRef(ed.projectId, a.dataUrl, ext));
    }
    const out = await api.sendMockupChat(ed.projectId, ed.slug, text, ed.selection, refs, null, ed.frame, ed.provider, ed.model);
    ed.problems = Array.isArray(out?.problems) ? out.problems : [];
    ed.selection = [];
    renderChips();
    await load(ed.projectId, ed.slug, { bust: out?.commit || String(Date.now()) });
    return { ok: true };
  }

  function mountChat() {
    if (!window.AgentChat?.create) return;
    ed.chat = window.AgentChat.create(q('#mockup-chat'), {
      agent: t('mockups.designer'),
      agentId: 'designer',
      placeholder: t('mockups.say_what_to_change'),
      pasteImages: true,
      send: (text, attachments) => send(text, attachments),
      // #192 nothing to edit before the designer's first version
      canSend: () => !ed.designer,
      inputEnabled: () => !ed.designer,
      emptyHtml: () => `<p class="muted small">${t('mockups.select_then_ask')}</p>`,
    });
  }

  async function restore(commit) {
    try {
      const out = await api.restoreMockupVersion(ed.projectId, ed.slug, commit);
      showToast(t('mockups.restored', { commit: String(commit).slice(0, 7) }), ed.slug);
      await load(ed.projectId, ed.slug, { bust: out?.commit || commit });
    } catch (e) { errorLine(errMsg(e)); }
  }

  // ---- #836 the handoff: Review this screen (on demand, the estimate first), Start a development run,
  // Prepare issues. The review's estimate and findings go in the chat's 'top' slot; nothing reviews on a
  // load or a finished run, and the editor never starts a run nor files an issue.
  const reviewBox = () => ed.chat?.slot?.('top') || null;
  function openReview() {
    openChat();
    const box = reviewBox();
    if (!box) return;
    const e = window.MockupModel.estimateCost('review-screen');
    box.innerHTML = `
      <div class="mockup-review" role="group" aria-label="${esc(t('mockups.review_screen'))}">
        <p class="small" data-testid="mockup-cost-estimate">${esc(t('mockups.estimate', { min: money(e.min), max: money(e.max), model: e.model || '—' }))}</p>
        <p class="muted small">${t('mockups.review_help')}</p>
        <div class="row">
          <button type="button" class="btn sm primary" data-testid="mockup-review-confirm" data-mockup-review-confirm>${t('mockups.review_confirm')}</button>
          <button type="button" class="btn sm ghost" data-mockup-review-cancel>${t('common.cancel')}</button>
        </div>
      </div>`;
  }

  function findingsHtml(findings) {
    const count = (kind) => findings.filter((f) => f?.kind === kind).length;
    const summary = t('mockups.review_summary', { kit: count('kit'), axe: count('axe'), layout: count('layout') });
    const items = findings.map((f) => `
      <li class="mockup-review-finding" data-testid="mockup-review-finding"${f?.mid ? ` data-mid="${esc(f.mid)}"` : ''}>
        <span class="badge ${f?.kind === 'axe' ? 'warning' : 'neutral'}">${esc(f?.kind || '—')}</span>
        <span class="small" title="${esc(f?.rule || '')}">${esc(f?.message || f?.rule || '')}</span>
      </li>`).join('');
    return `
      <div class="mockup-review" role="group" aria-label="${esc(t('mockups.review_findings'))}">
        <p class="small"><strong>${t('mockups.review_findings')}</strong> <span class="muted">${esc(summary)}</span>
          <button type="button" class="btn sm ghost" data-mockup-review-cancel aria-label="${esc(t('common.close'))}">×</button></p>
        ${findings.length ? `<ul class="mockup-review-list">${items}</ul>` : `<p class="muted small">${t('mockups.review_none')}</p>`}
      </div>`;
  }

  async function confirmReview() {
    const box = reviewBox();
    if (!box) return;
    box.innerHTML = `<p class="muted small">${t('mockups.reviewing')}</p>`;
    try {
      const out = await api.reviewMockupScreen(ed.projectId, ed.slug, ed.axe?.violations || []);
      box.innerHTML = findingsHtml(Array.isArray(out?.findings) ? out.findings : []);
      if (Number(out?.costUsd) > 0) { ed.totalUsd += Number(out.costUsd); renderCost(); }
      ed.reviewed = true; // #343 the next step moves on to Freeze
      renderNextStep();
    } catch (e) { box.innerHTML = ''; errorLine(errMsg(e)); }
  }

  const closeReview = () => { const box = reviewBox(); if (box) box.innerHTML = ''; };

  // #343 the current version frozen once (mockups:freeze): { commit, dir }, kept for the next step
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
    try {
      const frozen = await freezeOnce();
      if (!frozen) return;
      showToast(t('mockups.frozen'), String(frozen.commit).slice(0, 7));
      renderNextStep();
    } catch (e) { errorLine(errMsg(e)); }
  }

  // the current version frozen (once), then the main window's Start panel with the `mockup` input
  async function startRun() {
    const commit = ed.versions[0]?.commit;
    if (!commit) return;
    try {
      const frozen = await freezeOnce();
      renderNextStep();
      await toMain({ name: 'mockups:start-run', target: { projectId: ed.projectId, inputs: { mockup: frozen?.dir || '' } } });
      showToast(t('mockups.start_run_opened'), String(commit).slice(0, 7));
    } catch (e) { errorLine(errMsg(e)); }
  }

  // #195 a remote desktop window (window.desktopCapture, remote-window-preload.js) has no host on the engine to
  // capture it: the page captures itself and crops each box here (regions[i].data, a PNG data URL, which
  // mockups:crops keeps as is). Elsewhere (local: the host captures; a browser: placeholders) regions go unchanged.
  async function cropInPage(regions) {
    const capture = window.desktopCapture?.capturePage;
    if (typeof capture !== 'function' || typeof Image !== 'function') return regions;
    try {
      const shot = await capture();
      if (!shot) return regions;
      const img = new Image();
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = shot; });
      const scale = (img.naturalWidth || img.width) / (window.innerWidth || img.naturalWidth || img.width || 1) || 1;
      return regions.map((r) => {
        if (!r.box) return r;
        const [x, y, w, h] = r.box.map((n) => Math.max(0, Math.round(n * scale)));
        if (!w || !h) return r;
        const c = window.document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
        return { ...r, data: c.toDataURL('image/png') };
      });
    } catch { return regions; }
  }

  // the selected regions cropped (mockups:crops), then the main window's #258 commit dialog with them
  async function prepareIssues() {
    const commit = ed.versions[0]?.commit;
    if (!commit) return;
    if (!ed.selection.length) { errorLine(t('mockups.prepare_select_first')); return; }
    try {
      // the inspector's box is in the canvas' coordinates: the host captures the window's
      const at = q('#mockup-canvas')?.getBoundingClientRect?.() || { left: 0, top: 0 };
      const inWindow = (b) => (Array.isArray(b) && b.length === 4 ? [b[0] + (at.left || 0), b[1] + (at.top || 0), b[2], b[3]] : null);
      const regions = await cropInPage(ed.selection.map((s) => ({ mid: s.mid, box: inWindow(s.box) })));
      const crops = await api.saveMockupCrops(ed.projectId, ed.slug, commit, regions);
      await toMain({ name: 'mockups:prepare-issues', target: { projectId: ed.projectId, slug: ed.slug, commit, crops } });
      errorLine('');
    } catch (e) { errorLine(errMsg(e)); }
  }

  function onClick(e) {
    const frame = e.target.closest('[data-mockup-frame]');
    if (frame) { ed.frame = frame.dataset.mockupFrame; applyFrame(); reloadCanvas(); return; }
    const back = e.target.closest('[data-mockup-restore]');
    if (back) { restore(back.dataset.mockupRestore); return; }
    const un = e.target.closest('[data-mockup-unselect]');
    if (un) { ed.selection.splice(Number(un.dataset.mockupUnselect), 1); renderChips(); return; }
    const variant = e.target.closest('[data-mockup-variant]');
    if (variant) { if (variant.dataset.mockupVariant !== ed.variant) switchVariant(variant.dataset.mockupVariant); return; }
    const attach = e.target.closest('[data-mockup-attach]');
    if (attach) { openAttach(attach.dataset.mockupAttach); return; }
    // #343 the toolbar's zoom and Draw | Interact
    const zoom = e.target.closest('[data-mockups-zoom]');
    if (zoom) { window.MockupsToolbar.setZoom(ed, q, zoom.dataset.mockupsZoom); return; }
    const mode = e.target.closest('[data-mockups-mode]');
    if (mode) { setMode(mode.dataset.mockupsMode); return; }
    const actions = {
      mockupsNextStep: () => nextStep().run(),
      mockupsHealth: () => togglePopover('health'),
      mockupsVariantMenu: () => togglePopover('variants'),
      mockupsDesigner: toggleChat,
      mockupsVersions: () => togglePanel('versions'),
      mockupsKit: () => togglePanel('kit'),
      mockupsMore: toggleMore,
      mockupsFocus: () => setFocus(!ed.focus),
      mockupsFocusExit: () => setFocus(false),
      mockupVariantNew: () => openNameDialog('variant'),
      mockupVariantKeep: keepVariant,
      mockupCompare: openCompare,
      mockupCompareClose: closeCompare,
      mockupInteract: toggleInteract,
      mockupPromote: () => openNameDialog('promote'),
      mockupFlowNew: () => openNameDialog('flow'),
      mockupLink: linkSelection,
      mockupNameCancel: () => closeModal('#mockup-name-dialog'),
      mockupAttachCancel: () => closeModal('#mockup-attach-dialog'),
      mockupReviewScreen: openReview,
      mockupReviewConfirm: confirmReview,
      mockupReviewCancel: closeReview,
      mockupStartRun: startRun,
      mockupPrepareIssues: prepareIssues,
      mockupOpenRun: openDesignerRun,
      mockupRetry: retryScreen,
      mockupDelete: deleteScreen,
    };
    const hit = Object.keys(actions).find((k) => e.target.closest(`[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`));
    if (hit) actions[hit]();
  }

  function onChange(e) {
    if (e.target.id === 'mockup-flow-select') chooseFlow(e.target.value);
  }

  // the page-wide listeners, registered once whatever the number of mounts (#195: the in-page editor mounts
  // again at each Open); each answers only while an editor is mounted
  let wired = false;
  function wireOnce() {
    if (wired) return;
    wired = true;
    window.addEventListener('message', onMessage);
    api.onMockupsWindowShow?.((m) => { if (ed.root && m?.projectId && m?.slug) load(m.projectId, m.slug); });
    // a real designer run ends: its version is in the folder
    api.onEvent?.((ev) => { if (['workflow.finished', 'run.finished'].includes(ev?.type) && ed.root && ed.slug) load(ed.projectId, ed.slug, { bust: String(Date.now()) }); });
    // #273 the chat's message times follow the zone once it is loaded or changed (its controls redrawn too:
    // the #192 lock while the designer draws holds)
    window.TimeZone?.onChange?.(() => ed.chat?.setMessages(ed.history));
    // #343 the canvas' shortcuts (never while typing); Esc leaves Focus and closes the popovers
    window.document?.addEventListener?.('keydown', onKey);
    window.document?.addEventListener?.('click', (e) => {
      if (ed.root && !e.target?.closest?.('.mockups-popover, [data-mockups-health], [data-mockups-variant-menu]')) closePopovers();
    });
    window.addEventListener('resize', () => { if (ed.root) window.MockupsToolbar.apply(ed, q); });
  }

  function onKey(e) {
    if (!ed.root) return;
    // Esc leaves Focus whoever else answers it (a page-wide Esc handler may have taken it first)
    if (e.key === 'Escape') {
      if (ed.focus) setFocus(false);
      closePopovers();
      return;
    }
    const el = e.target;
    if (e.defaultPrevented || (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable))) return;
    const [action, value] = window.MockupsToolbar.actionFor(e) || [];
    if (!action) return;
    e.preventDefault?.();
    if (action === 'focus') setFocus(!ed.focus);
    else if (action === 'zoom') window.MockupsToolbar.setZoom(ed, q, value);
    else if (action === 'mode') setMode(value);
    else if (action === 'frame' && value && value !== ed.frame) { ed.frame = value; applyFrame(); reloadCanvas(); }
  }

  // el: where the editor draws. The window's page reads the screen from its query; #195 the in-page editor
  // passes { projectId, slug, navigate (its handoffs, in place of the main window), close (after Delete) }
  function mount(el, { projectId, slug, navigate, close } = {}) {
    if (ed.root) unmount();
    ed.root = el;
    ed.navigate = typeof navigate === 'function' ? navigate : null;
    ed.close = typeof close === 'function' ? close : null;
    ed.frame = window.MockupModel.DEFAULT_FRAME;
    el.innerHTML = markup();
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    q('#mockup-name-form').addEventListener('submit', submitName);
    q('#mockup-attach-form').addEventListener('submit', submitAttach);
    q('#mockup-canvas').addEventListener('load', postMode);
    wireOnce();
    mountChat();
    const stage = q('#mockup-stage');
    window.MockupsToolbar.wirePan(stage);
    if (typeof window.ResizeObserver === 'function' && stage) {
      ed.observer = new window.ResizeObserver(() => { if (ed.zoom === 'fit') window.MockupsToolbar.apply(ed, q); });
      ed.observer.observe(stage);
    }
    renderSide();
    applyFrame();
    load(projectId ?? query().get('project'), slug ?? query().get('slug'));
  }

  // #195 the in-page editor closed: its listeners and timer go, the page-wide ones stay quiet
  function unmount() {
    const el = ed.root;
    if (!el) return;
    el.removeEventListener('click', onClick);
    el.removeEventListener('change', onChange);
    if (ed.tick) { clearInterval(ed.tick); ed.tick = null; }
    ed.observer?.disconnect?.();
    closeMore();
    Object.assign(ed, { observer: null, zoom: 'fit', focus: false, panel: null, chatOpen: true, root: null, chat: null, navigate: null, close: null, projectId: null, slug: null, selection: [], compare: null, flow: null, designer: null });
  }

  if (window.document?.addEventListener) {
    window.document.addEventListener('DOMContentLoaded', () => {
      if (!isWindowPage()) return;
      window.document.body.classList.add('mockup-window-page');
      const el = window.document.createElement('div');
      el.id = 'mockup-editor-root';
      window.document.body.appendChild(el);
      mount(el);
    });
  }

  window.MockupEditor = {
    isWindowPage,
    mount,
    unmount,
  };
})();
