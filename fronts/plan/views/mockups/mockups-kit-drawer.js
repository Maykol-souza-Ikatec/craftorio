// @ts-check
/* global esc, t, fmtDur */
// #345 the UI kit inside the Mockups editor (design frames Ci and Cj, craftorio-docs
// assets/issues/mockups-redesign/), apart from mockup-editor.js: the kit is required to freeze, not to open or draw.
// - a project without a kit (mockups:kit null): a card over the canvas (#mockups-kit-empty) "This project has no UI
//   kit yet", the next step "Build the project's UI kit" (mockups:build-kit) and a secondary "Draw a draft without a
//   kit"; a screen of such a project is a draft: the canvas chip "Draft · no kit", and the next step stays Build the
//   UI kit with "build the UI kit before freezing" (Freeze is never offered);
// - while the kit builds: the moments (Reading the code · Building the components · Checking lint and axe), the
//   current one from the engine's pushed mockups:kit-progress ({ projectId, moment, startedAt }), the elapsed time
//   and the usual duration (buildingHtml, also the Mockups screen's card, mockups.js);
// - the Kit drawer (#mockups-kit-drawer, a bottom drawer): the kit components the screen's markup uses (its
//   data-kit attributes, by MockupModel.kitCatalogue's slug) with their counts, the ones the kit does not hold with
//   Promote to the kit; a click on a component posts mockup:highlight with its uses' data-mids to the canvas;
// - the health details' lint and axe lines: the kit build's kit.checks; a value it did not report is unknown.
// - a screen with a version is a draft (the card never covers it); before the kit or a draft, the bar's Ask the
//   designer, Versions and More are disabled with the reason (frame Ci); the empty card shows the D15 estimate.
// window.MockupsKitDrawer.create(ed, q, { redraw, promote, errorLine, money }) → { read, missing, covers, kitChecks,
// nextStep, render, onClick, wire }; buildingHtml / kitUses / elapsedText are pure.
// Test ids: mockups-kit-empty, mockups-kit-moments, mockups-kit-drawer, mockups-kit-used, mockups-kit-new,
// mockups-kit-promote-new.
(() => {
  const icon = (/** @type {string} */ name) => window.Icons.icon(name);
  // the build's moments, in order: [the engine's moment, its label's key]
  const MOMENTS = [['reading-code', 'mockups.kit_moment_reading'], ['components', 'mockups.kit_moment_components'], ['checks', 'mockups.kit_moment_checks']];
  // the usual length of a kit build: the design frame's figure (~3 min), until builds record their own
  const USUAL_KIT_MS = 3 * 60000;
  const usual = () => window.MockupsDesigner.usualText(USUAL_KIT_MS);
  // the time since an ISO date ("12 s"), "—" without one; the editor's and the Mockups screen's elapsed times too
  const elapsedText = (/** @type {string} */ iso) => {
    const at = Date.parse(iso || '');
    return Number.isNaN(at) ? '—' : fmtDur(Math.max(0, Date.now() - at));
  };
  // D15's estimate line ("~$0.10–$0.40 · model"), with the screen's money formatter; every Mockups estimate
  const estimateText = (/** @type {any} */ e, /** @type {(n: number) => string} */ money) => t('mockups.estimate', { min: money(e.min), max: money(e.max), model: e.model || '—' });
  const decode = (/** @type {string} */ s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  /**
   * The kit components a screen's markup uses: every element's data-kit (a slug, button-primary, or a name,
   * Button/primary) with its data-mid. used: the kit's components (their name), fresh: the rest (as written).
   * @param {string} markup
   * @param {any[]} components the kit's components (kit.json `components`)
   */
  function kitUses(markup, components) {
    const model = window.MockupModel;
    const names = new Map(model.kitCatalogue(components).flatMap((/** @type {any} */ g) => g.items).map((/** @type {any} */ c) => [c.slug, c.name]));
    /** @type {Map<string, { slug: string, name: string, mids: string[], inKit: boolean }>} */
    const found = new Map();
    for (const [tag] of String(markup || '').matchAll(/<[a-zA-Z][^>]*\sdata-kit="[^"]*"[^>]*>/g)) {
      const raw = decode((/\sdata-kit="([^"]*)"/.exec(tag) || [])[1] || '').trim();
      if (!raw) continue;
      const slug = model.slugify(raw);
      const mid = (/\sdata-mid="([^"]*)"/.exec(tag) || [])[1];
      /** @type {string[]} */
      const mids = [];
      const entry = found.get(slug) || { slug, name: names.get(slug) || raw, mids, inKit: names.has(slug) };
      entry.mids.push(mid ? decode(mid) : '');
      found.set(slug, entry);
    }
    const all = [...found.values()];
    return { used: all.filter((u) => u.inKit), fresh: all.filter((u) => !u.inKit) };
  }

  /**
   * The building card: its title with the elapsed time, the usual duration, the three moments (the current one
   * aria-current="step"). The elapsed time carries data-mockups-elapsed (the screens tick it every second).
   * @param {{ startedAt: string, moment?: string | null }} build
   */
  function buildingHtml(build) {
    const at = Math.max(0, MOMENTS.findIndex(([m]) => m === build.moment));
    const items = MOMENTS.map(([m, key], i) => `<li class="mockups-kit-moment${i < at ? ' done' : ''}"${i === at ? ' aria-current="step"' : ''} data-mockups-kit-moment="${m}">${icon(i < at ? 'check' : 'history')}<span>${esc(t(key))}</span></li>`).join('');
    return `
      <div class="mockups-loader mockups-kit-building" role="status" data-testid="mockups-kit-moments">
        <span class="spinner" aria-hidden="true"></span>
        <h2>${esc(t('mockups.kit_generating'))} · <span class="mono" data-mockups-elapsed="${esc(build.startedAt)}">${esc(elapsedText(build.startedAt))}</span></h2>
        <p class="muted small">${esc(t('mockups.kit_usual', { usual: usual() }))}</p>
        <ol class="mockups-kit-moments">${items}</ol>
      </div>`;
  }

  /**
   * @param {any} ed the editor's state (mockup-editor.js `ed`): kit (undefined before it is read, null without
   * one), markup (the screen's html), kitBuild ({ startedAt, moment } while it builds), draft, kitPick
   * @param {(sel: string) => any} q the editor root's querySelector
   * @param {{ redraw: () => void, promote: (mid: string, name: string) => void, errorLine: (msg?: string) => void, money: (n: number) => string }} hooks
   */
  function create(ed, q, hooks) {
    /** @type {any} */
    let tick = null;
    const components = () => (Array.isArray(ed.kit?.kit?.components) ? ed.kit.kit.components : []);
    // the project has no kit (read, and null); before the read nothing is gated
    const missing = () => ed.kit === null;
    // a screen of a project without a kit is a draft: chosen (Draw a draft) or already drawn (a version)
    // (or being drawn: the designer's first version, drawing or failed, covers the canvas with its own card)
    const isDraft = () => missing() && (ed.draft || ed.versions.length > 0 || !!ed.designer);
    // the card over the canvas: the empty state until there is a draft, the moments while the kit builds
    const covers = () => !!ed.kitBuild || (missing() && !isDraft());
    // the kit build's own checks: { lint, axe } problem counts, null when it did not report one
    function kitChecks() {
      const checks = ed.kit?.kit?.checks || {};
      return {
        lint: Number.isFinite(checks.lint?.problems) ? checks.lint.problems : null,
        axe: Number.isFinite(checks.axe?.violations) ? checks.axe.violations : null,
      };
    }

    async function read(/** @type {string} */ projectId, /** @type {string} */ slug) {
      const [kit, markup] = await Promise.all([
        Promise.resolve(window.api.readMockupKit?.(projectId)).catch(() => undefined),
        Promise.resolve(window.api.readMockupScreen?.(projectId, slug)).catch(() => ''),
      ]);
      ed.kit = kit === undefined ? undefined : kit || null;
      ed.markup = typeof markup === 'string' ? markup : '';
    }

    async function build() {
      if (ed.kitBuild || !ed.projectId) return;
      ed.kitBuild = { startedAt: new Date().toISOString(), moment: 'reading-code' };
      hooks.redraw();
      try {
        await window.api.buildMockupKit(ed.projectId);
        ed.kit = await window.api.readMockupKit?.(ed.projectId) || null;
        ed.draft = false;
      } catch (e) { hooks.errorLine(e instanceof Error ? e.message : String(e)); } finally {
        ed.kitBuild = null;
        hooks.redraw();
      }
    }

    // the one filled next step while the project has no kit (before Review and Freeze), else null
    function nextStep() {
      if (!missing()) return null;
      // frame Ci: while it builds there is no button, only the hint "Gerando o UI kit · 1 min 05 s · costuma
      // levar ~3 min" (the tick keeps its elapsed time current)
      if (ed.kitBuild) {
        const wait = waitText();
        return { label: t('mockups.kit_generating'), iconName: 'history', run: build, help: wait, attr: 'data-mockup-build-kit', wait, hidden: true };
      }
      const help = isDraft() ? t('mockups.freeze_needs_kit') : t('mockups.kit_build_help', { usual: usual() });
      return { label: t('mockups.generate_kit'), iconName: 'kit', run: build, help, attr: 'data-mockup-build-kit', wait: '' };
    }

    // the bar's hint while the kit builds: the elapsed time and the usual duration
    const waitText = () => t('mockups.kit_build_wait', { elapsed: elapsedText(ed.kitBuild?.startedAt || ''), usual: usual() });

    // D15: the build's estimate before the step that starts it (free when simulated)
    function estimateHtml() {
      const text = estimateText(window.MockupModel.estimateCost('build-kit'), hooks.money);
      return `<p class="mockups-estimate small"><span class="badge neutral">${esc(text)}</span> <span class="muted">${esc(t('mockups.free_when_simulated'))}</span></p>`;
    }

    function emptyHtml() {
      return `
        <div class="mockups-loader mockups-kit-empty-card" role="group" aria-labelledby="mockups-kit-empty-title">
          ${icon('kit')}
          <h2 id="mockups-kit-empty-title">${esc(t('mockups.kit_empty_title'))}</h2>
          <p class="muted small">${esc(t('mockups.kit_empty_help'))}</p>
          ${estimateHtml()}
          <p class="row mockups-kit-sketch-line">
            <button type="button" class="btn sm btn-icon" data-mockups-kit-sketch aria-describedby="mockups-kit-sketch-hint">${icon('pointer')}<span>${esc(t('mockups.kit_sketch'))}</span></button>
            <span id="mockups-kit-sketch-hint" class="muted small">${esc(t('mockups.kit_sketch_hint'))}</span>
          </p>
        </div>`;
    }

    function rowHtml(/** @type {any} */ u, /** @type {boolean} */ fresh) {
      const on = ed.kitPick === u.slug;
      const button = `<button type="button" class="btn sm ghost mockups-kit-row${on ? ' active' : ''}" data-mockups-kit-component="${esc(u.slug)}" aria-pressed="${on}"${fresh ? '' : ' data-testid="mockups-kit-used"'}><span>${esc(u.name)}</span> <span class="muted">${esc(t('mockups.kit_uses', { count: u.mids.length }))}</span></button>`;
      if (!fresh) return `<li>${button}</li>`;
      const mid = u.mids.find(Boolean) || '';
      const why = mid ? '' : ` disabled title="${esc(t('mockups.promote_select_one'))}"`;
      return `<li class="row" data-testid="mockups-kit-new">${button}<button type="button" class="btn sm btn-icon" data-testid="mockups-kit-promote-new" data-mockups-kit-promote="${esc(u.slug)}"${why}>${icon('kit')}<span>${esc(t('mockups.selection_promote'))}</span></button></li>`;
    }

    function drawerHtml() {
      const { used, fresh } = kitUses(ed.markup, components());
      return `
        <div class="row mockups-drawer-head">
          <h2 class="mockups-panel-title">${icon('kit')}<span>${esc(t('mockups.kit_drawer_title'))}</span></h2>
          <p class="small muted">${esc(t('mockups.kit_drawer_hint'))}</p>
          <span class="spacer"></span>
          <button type="button" class="btn sm ghost btn-icon" data-mockups-kit>${icon('close')}<span>${esc(t('common.close'))}</span></button>
        </div>
        <div class="mockups-kit-columns">
          <section>
            <h3 class="small">${esc(t('mockups.kit_used', { count: used.length }))}</h3>
            ${used.length ? `<ul class="mockups-kit-list">${used.map((u) => rowHtml(u, false)).join('')}</ul>` : `<p class="muted small">${esc(t('mockups.kit_used_none'))}</p>`}
          </section>
          <section>
            <h3 class="small">${esc(t('mockups.kit_new', { count: fresh.length }))}</h3>
            ${fresh.length ? `<ul class="mockups-kit-list">${fresh.map((u) => rowHtml(u, true)).join('')}</ul>` : `<p class="muted small">${esc(t('mockups.kit_new_none'))}</p>`}
          </section>
        </div>`;
    }

    // the health details' lint and axe lines: a turn's lint (ed.problems, null until a turn reports) and the
    // canvas' axe first, else the kit build's checks
    function renderHealth() {
      const { lint: kitLint, axe: kitAxe } = kitChecks();
      const lint = q('#mockup-lint');
      if (lint) {
        const count = Array.isArray(ed.problems) ? ed.problems.length : kitLint;
        lint.className = `badge ${count ? 'warning' : count === 0 ? 'success' : 'neutral'}`;
        lint.textContent = count ? t('mockups.lint_problems', { count }) : count === 0 ? t('mockups.lint_clean') : t('mockups.lint_unknown');
        lint.title = (ed.problems || []).map((/** @type {any} */ p) => `${p.rule}: ${p.value}`).join('\n');
      }
      const axe = q('#mockup-axe');
      if (!axe) return;
      // #625 no axe line until the canvas or the kit build reports one (the lint line says "unknown" meanwhile)
      axe.classList.toggle('hidden', !ed.axe && kitAxe === null);
      if (ed.axe) {
        const v = ed.axe.violations || [];
        axe.className = `badge ${ed.axe.error || v.length ? 'warning' : 'success'}`;
        axe.textContent = v.length ? t('mockups.axe_problems', { count: v.length }) : t('mockups.axe_clean');
        axe.title = ed.axe.error || v.map((/** @type {any} */ x) => `${x.id} (${x.impact || '—'}, ${x.nodes}): ${x.help}`).join('\n');
        return;
      }
      if (kitAxe === null) return;
      axe.className = `badge ${kitAxe ? 'warning' : 'success'}`;
      axe.textContent = kitAxe ? t('mockups.axe_problems', { count: kitAxe }) : t('mockups.axe_clean');
      axe.title = '';
    }

    function startTick() {
      if (tick || !ed.kitBuild || typeof setInterval !== 'function') return;
      tick = setInterval(() => {
        if (!ed.kitBuild || !ed.root) { clearInterval(tick); tick = null; return; }
        ed.root.querySelectorAll?.('#mockups-kit-empty [data-mockups-elapsed]').forEach((/** @type {any} */ el) => { el.textContent = elapsedText(el.dataset.mockupsElapsed); });
        const hint = q('#mockups-next-hint');
        if (hint && missing()) hint.textContent = waitText();
      }, 1000);
    }

    function render() {
      const box = q('#mockups-kit-empty');
      if (box) {
        box.classList.toggle('hidden', !covers());
        box.innerHTML = ed.kitBuild ? buildingHtml(ed.kitBuild) : missing() ? emptyHtml() : '';
      }
      startTick();
      // the canvas chip: a draft without a kit (a designer turn's own chip wins)
      const chip = q('#mockups-version-chip');
      if (chip && isDraft() && chip.classList.contains('hidden')) {
        chip.textContent = t('mockups.draft_chip');
        chip.className = 'badge neutral mockups-version-chip';
        chip.setAttribute('data-mockups-version-chip', 'draft');
      } else if (chip && !isDraft() && chip.getAttribute('data-mockups-version-chip') === 'draft') {
        chip.textContent = '';
        chip.className = 'badge mockups-version-chip hidden';
        chip.setAttribute('data-mockups-version-chip', '');
      }
      const kitBtn = q('#mockups-kit-btn');
      if (kitBtn) {
        kitBtn.disabled = missing();
        kitBtn.title = missing() ? t('mockups.kit_none_yet') : t('mockups.kit_drawer_title');
      }
      // frame Ci (toolsOff / toolsWhy): before the kit or a draft, Ask the designer, Versions and More wait
      const toolsOff = missing() && !isDraft();
      for (const id of ['#mockups-designer-btn', '#mockups-versions-btn', '#mockups-more-btn']) {
        const btn = q(id);
        if (!btn) continue;
        btn.disabled = toolsOff;
        if (toolsOff) btn.title = t('mockups.kit_tools_why');
        else if (btn.title === t('mockups.kit_tools_why')) btn.title = '';
      }
      const drawer = q('#mockups-kit-drawer');
      if (drawer && ed.panel === 'kit') drawer.innerHTML = drawerHtml();
      else if (ed.kitPick) outline(null); // the drawer closed: its outlines go with it
      renderHealth();
    }

    // the editor's clicks this file answers: true when handled
    function onClick(/** @type {any} */ e) {
      if (e.target.closest('[data-mockups-kit-sketch]')) { ed.draft = true; hooks.redraw(); return true; }
      const promote = e.target.closest('[data-mockups-kit-promote]');
      if (promote) {
        const u = kitUses(ed.markup, components()).fresh.find((x) => x.slug === promote.dataset.mockupsKitPromote);
        const mid = u?.mids.find(Boolean);
        if (u && mid) hooks.promote(mid, u.name);
        return true;
      }
      const row = e.target.closest('[data-mockups-kit-component]');
      if (!row) return false;
      const slug = row.dataset.mockupsKitComponent;
      outline(ed.kitPick === slug ? null : slug);
      render();
      return true;
    }

    // the canvas outlines a component's uses (the inspector replaces the previous ones; null clears them)
    function outline(/** @type {string | null} */ slug) {
      ed.kitPick = slug;
      const { used, fresh } = kitUses(ed.markup, components());
      const mids = slug ? ([...used, ...fresh].find((u) => u.slug === slug)?.mids || []).filter(Boolean) : [];
      q('#mockup-canvas')?.contentWindow?.postMessage({ type: 'mockup:highlight', mids }, '*');
    }

    // the engine's moments of the build (registered once)
    function wire() {
      window.api.onMockupKitProgress?.((/** @type {any} */ p) => {
        if (!ed.root || !ed.kitBuild || p?.projectId !== ed.projectId) return;
        ed.kitBuild = { startedAt: p.startedAt || ed.kitBuild.startedAt, moment: p.moment || ed.kitBuild.moment };
        render();
      });
    }

    return {
      covers,
      kitChecks,
      missing,
      nextStep,
      onClick,
      read,
      render,
      wire,
    };
  }

  window.MockupsKitDrawer = {
    buildingHtml,
    create,
    elapsedText,
    estimateText,
    kitUses,
  };
})();
