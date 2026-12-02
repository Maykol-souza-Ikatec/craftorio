// @ts-check
/* global api */
// The Mockups screen's Kit tab as a component catalogue (#191, the owner's approved design of 2026-11-30,
// docs/screens/mockups-kit-prototype.html): a tree on the left (Overview; Foundations: Colours, Typography,
// Spacing, the kit's tokens; Components by kind, MockupModel.kitCatalogue: the ui-kit-map's kind, else the
// name's prefix, else Other; each kind folds, its variants are leaves) and a pane on the right:
// - Overview / a kind: a gallery of fitted samples, each a sandboxed iframe on the kit's gallery page in
//   its single-sample mode (mockup://<id>/kit/components.html?only=<slug>&size=&bg=project; #195 in a
//   browser the engine's /mockup/<id>/… route, MockupModel.mockupUrl): small kinds
//   compact and centred, cards and forms ~460 px, layouts full width drawn at 1280 px and scaled down,
//   capped with a fade. The page posts { type: 'kit:size', height } and the frame takes that height (times
//   its scale): no scrollbar, no name or path inside the frame;
// - a component: split like the proposal's direction C. The stage on the left: Background (project, light,
//   dark, checkered), Width (375, 768, desktop 1280, scaled to fit with "<px> · <percent>%") and State
//   (normal, plus hover, focus and error when its CSS has them, MockupModel.kitStates); the inspector on
//   the right: When to use (its description), Tokens used (MockupModel.tokensUsed: swatch, name, value),
//   Source (opens the source viewer: mockups:source, the cited lines highlighted) and Code (HTML | CSS,
//   MockupModel.formatSampleHtml / componentRules + rulesCss, with Copy through api.clipboardWrite);
//   breadcrumbs lead back to the gallery;
// - Other: a line says why a component landed there (no kind, no prefix);
// - a Foundations page: the colour tokens (swatches), the font tokens and the spacing and radius tokens
//   (MockupModel.colorTokens / fontTokens / spaceTokens; the last declaration of a name counts).
// The kit's inferred gaps stay at the end of the overview. State lives here (the selection, folded
// kinds, the stage's choices) and is reset when the project changes. mockups.js calls html(), onClick()
// and mounted(); the source viewer's dialog is in mockups.js's markup.
// Test ids: mockups-kit-panel, mockups-kit-tree, mockups-kit-tree-item, mockups-kit-component,
// mockups-kit-preview, mockups-kit-token, mockups-kit-detail, mockups-kit-stage, mockups-kit-bg,
// mockups-kit-width, mockups-kit-state, mockups-kit-source, mockups-kit-code, mockups-kit-copy,
// mockups-kit-other-hint, mockups-source-dialog.
// Browser only: window.MockupsKit. Uses app.js globals (esc, t, api, openModal, showToast, errMsg).
(() => {
  const M = () => window.MockupModel;
  /** @typedef {{ bg: string, w: string | null, state: string, code: string }} Stage */
  /** @type {{ projectId: string | null, sel: string, folded: Set<string>, stage: Stage }} */
  const st = { projectId: null, sel: 'overview', folded: new Set(), stage: { bg: 'project', w: null, state: 'normal', code: 'html' } };
  /** @typedef {{ size?: string, bg?: string, state?: string }} FrameLook */
  /** @typedef {FrameLook & { rw?: number, cap?: number, stage?: boolean }} FrameOptions */
  const CAT_RW = { s: 0, m: 460, l: 1280 };
  const CAP = { s: 0, m: 520, l: 380 };
  const BGS = ['project', 'light', 'dark', 'checker'];
  const WIDTHS = ['375', '768', '1280'];
  const kindLabel = (k) => t(`mockups.kit_kind_${k}`);

  const kitOf = (mk) => mk.kit?.kit || {};
  const catalogue = (mk) => M()?.kitCatalogue?.(kitOf(mk).components) || [];
  const allItems = (mk) => catalogue(mk).flatMap((g) => g.items);
  const frameSrc = (projectId, c, /** @type {FrameLook} */ { size, bg = 'project', state = 'normal' } = {}) => {
    const q = new URLSearchParams({ only: c.slug, size: size || c.size, bg });
    if (state && state !== 'normal') q.set('state', state);
    // #195 the engine's /mockup/ route in a browser or a remote desktop window, else mockup://
    return M().mockupUrl(projectId, 'kit/components.html', `?${q}`, String(api.platform) === 'browser');
  };
  const frame = (projectId, c, /** @type {FrameOptions} */ { rw = 0, cap = 0, size, bg, state, stage = false } = {}) => `
    <div class="mk-fit mk-fit-${esc(size || c.size)}${stage ? ' mk-fit-stage' : ''}">
      <iframe class="mk-frame" data-kit-frame data-rw="${rw || ''}" data-cap="${cap || ''}" data-testid="mockups-kit-preview" sandbox="allow-scripts" scrolling="no" tabindex="-1"
        loading="lazy" title="${esc(t('mockups.kit_preview_of', { name: c.name }))}" src="${esc(frameSrc(projectId, c, { size, bg, state }))}"></iframe>
    </div>`;

  // ---- the tree ----------------------------------------------------------------------------------
  function treeHtml(mk) {
    const tokens = M()?.tokenMap?.(mk.kit?.tokensCss) || {};
    const counts = {
      colors: M()?.colorTokens?.(mk.kit?.tokensCss).length || 0,
      type: M()?.fontTokens?.(mk.kit?.tokensCss).length || 0,
      space: M()?.spaceTokens?.(mk.kit?.tokensCss).length || 0,
    };
    const item = (sel, label, /** @type {{ n?: string | number, cls?: string, expanded?: boolean | null }} */ { n = '', cls = '', expanded = null } = {}) => `<button type="button" class="mk-tree-item ${cls}${st.sel === sel ? ' on' : ''}" data-kit-sel="${esc(sel)}" data-testid="mockups-kit-tree-item"${st.sel === sel ? ' aria-current="true"' : ''}${expanded === null ? '' : ` aria-expanded="${expanded}"`}>`
      + `${expanded === null ? '' : `<span class="mk-caret" data-kit-fold="${esc(sel.slice(5))}" aria-hidden="true">▾</span>`}<span class="mk-tree-label">${label}</span>${n !== '' ? `<span class="mk-tree-n">${n}</span>` : ''}</button>`;
    let h = item('overview', t('mockups.kit_overview'), { n: allItems(mk).length });
    if (Object.keys(tokens).length) {
      h += `<div class="mk-tree-group">${t('mockups.kit_foundations')}</div>`;
      h += item('tok:colors', t('mockups.kit_colors'), { n: counts.colors }) + item('tok:type', t('mockups.kit_typography'), { n: counts.type }) + item('tok:space', t('mockups.kit_spacing'), { n: counts.space });
    }
    const groups = catalogue(mk);
    if (groups.length) h += `<div class="mk-tree-group">${t('mockups.kit_components_group')}</div>`;
    for (const g of groups) {
      const open = !st.folded.has(g.kind);
      h += item(`kind:${g.kind}`, esc(kindLabel(g.kind)), { n: g.items.length, cls: `mk-tree-kind${g.kind === 'other' ? ' mk-tree-other' : ''}`, expanded: open });
      if (open) h += g.items.map((c) => item(`comp:${c.name}`, esc(c.variant), { cls: 'mk-tree-leaf' })).join('');
    }
    return `<nav class="mk-tree" aria-label="${esc(t('mockups.kit_tree_label'))}" data-testid="mockups-kit-tree">${h}</nav>`;
  }

  // ---- the gallery -------------------------------------------------------------------------------
  function cardHtml(mk, c) {
    return `<div class="mk-card mk-card-${c.size}" data-kit-sel="comp:${esc(c.name)}" data-testid="mockups-kit-component">
        ${frame(mk.projectId, c, { rw: CAT_RW[c.size], cap: CAP[c.size] })}
        <div class="mk-card-cap"><button type="button" class="mk-card-open" data-kit-sel="comp:${esc(c.name)}" aria-label="${esc(t('mockups.kit_open_named', { name: c.name }))}"><b>${esc(c.variant)}</b></button>`
      + `<span class="muted small mono mk-cut" title="${esc(c.name)}">${esc(c.name)}</span><span class="mk-card-go" aria-hidden="true">${t('mockups.kit_open')}</span></div>
      </div>`;
  }
  function kindHtml(mk, g, head = true) {
    const sizes = ['s', 'm', 'l'].map((z) => g.items.filter((c) => c.size === z)).filter((list) => list.length);
    return `<section class="mk-kind">${head ? `<div class="mk-kind-head"><h3>${esc(kindLabel(g.kind))}</h3><span class="muted small">${g.items.length}</span></div>` : ''}
      ${g.kind === 'other' ? `<p class="mk-hint" data-testid="mockups-kit-other-hint">${esc(t('mockups.kit_other_hint', { count: g.items.length }))}</p>` : ''}
      ${sizes.map((list) => `<div class="mk-grid mk-grid-${list[0].size}">${list.map((c) => cardHtml(mk, c)).join('')}</div>`).join('')}
    </section>`;
  }
  function overviewHtml(mk) {
    const groups = catalogue(mk);
    const gaps = Array.isArray(kitOf(mk).inferences) ? kitOf(mk).inferences : [];
    const body = groups.length
      ? groups.map((g) => kindHtml(mk, g)).join('')
      : `<p class="muted">${t('mockups.kit_no_components')}</p>`;
    return `<div class="mk-pane-head"><h3>${t('mockups.kit_overview')}</h3><span class="muted small">${esc(t('mockups.kit_overview_lead', { count: allItems(mk).length, kinds: groups.length }))}</span></div>
      ${body}
      <details class="mk-gaps"><summary>${t('mockups.kit_inferences')} <span class="muted small">${gaps.length}</span></summary>
        ${gaps.length ? `<ul class="mockups-kit-gaps small">${gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : `<p class="muted small">${t('mockups.kit_no_inferences')}</p>`}
      </details>`;
  }

  // ---- the component: stage + inspector ------------------------------------------------------------
  function seg(name, values, current, label, testid) {
    return `<div class="seg sm" role="group" aria-label="${esc(name)}" data-testid="${testid}">${values.map((v) => `<button type="button" data-kit-${testid.split('-').pop()}="${esc(v)}" class="${v === current ? 'active' : ''}" aria-pressed="${v === current}">${label(v)}</button>`).join('')}</div>`;
  }
  function detailHtml(mk, c) {
    const css = mk.kit?.componentsCss || '';
    const rules = M().componentRules(css, c);
    const states = M().kitStates(rules);
    const s = st.stage;
    if (!s.w || !WIDTHS.includes(s.w)) s.w = c.size === 'l' ? '1280' : '375';
    if (!states.includes(s.state)) s.state = 'normal';
    const tokens = M().tokensUsed(rules, c.html, mk.kit?.tokensCss);
    const isColor = (v) => v && new RegExp(`^(?:${M().COLOR.source}|color-mix\\(.*\\)|transparent)$`, 'i').test(v);
    const code = s.code === 'css' ? M().rulesCss(rules) : M().formatSampleHtml(c.html || '');
    const crumbs = `<nav class="mk-crumbs" aria-label="${esc(t('mockups.kit_breadcrumbs'))}"><button type="button" class="link-btn" data-kit-sel="overview">${t('mockups.kit_overview')}</button><span aria-hidden="true">›</span>`
      + `<button type="button" class="link-btn" data-kit-sel="kind:${esc(c.kind)}">${esc(kindLabel(c.kind))}</button><span aria-hidden="true">›</span><span>${esc(c.variant)}</span></nav>`;
    const source = c.source
      ? `<button type="button" class="link-btn mono mk-cut" data-kit-source="${esc(c.source)}" data-testid="mockups-kit-source" title="${esc(t('mockups.kit_open_source'))}">${esc(c.source)}</button>`
      : `<span class="muted small">${t('mockups.kit_no_source')}</span>`;
    return `${crumbs}
      <div class="mk-split" data-testid="mockups-kit-detail">
        <div class="mk-stage-col">
          <div class="mk-det-head"><h3>${esc(c.name)}</h3><span class="badge">${esc(kindLabel(c.kind))}</span></div>
          <div class="mk-controls">
            <div class="mk-ctl"><span class="mk-lbl">${t('mockups.kit_background')}</span>${seg(t('mockups.kit_background'), BGS, s.bg, (v) => `<i class="mk-sw mk-sw-${v}" aria-hidden="true"></i>${t(`mockups.kit_bg_${v}`)}`, 'mockups-kit-bg')}</div>
            <div class="mk-ctl"><span class="mk-lbl">${t('mockups.kit_width')}</span>${seg(t('mockups.kit_width'), WIDTHS, s.w, (v) => (v === '1280' ? t('mockups.kit_width_desktop') : v), 'mockups-kit-width')}</div>
            ${states.length > 1 ? `<div class="mk-ctl"><span class="mk-lbl">${t('mockups.kit_state')}</span>${seg(t('mockups.kit_state'), states, s.state, (v) => t(`mockups.kit_state_${v}`), 'mockups-kit-state')}</div>` : ''}
            <span class="mk-scale mono small muted" data-kit-scale></span>
          </div>
          <div class="mk-stage" data-testid="mockups-kit-stage">${frame(mk.projectId, c, { rw: Number(s.w), size: c.size, bg: s.bg, state: s.state, stage: true })}</div>
        </div>
        <aside class="mk-insp" aria-label="${esc(t('mockups.kit_inspector'))}">
          <section class="mk-box"><h4>${t('mockups.kit_when_to_use')}</h4><p class="${c.description ? '' : 'muted small'}">${esc(c.description || t('mockups.kit_no_description'))}</p></section>
          <section class="mk-box"><h4>${t('mockups.kit_tokens_used')} <span class="muted">${tokens.length}</span></h4>
            ${tokens.length ? `<div class="mk-toks">${tokens.map((tk) => `<span class="mk-tok" title="${esc(`${tk.name}: ${tk.value ?? '—'}`)}">${isColor(tk.value) ? `<i class="mockups-swatch" style="background:${esc(tk.value)}"></i>` : ''}<span class="mono">${esc(tk.name)}</span> <span class="mono muted mk-cut">${esc(tk.value ?? '—')}</span></span>`).join('')}</div>` : `<p class="muted small">${t('mockups.kit_no_tokens_used')}</p>`}
          </section>
          <section class="mk-box"><h4>${t('mockups.kit_source')}</h4><div class="row mk-src">${source}</div></section>
          <section class="mk-box"><div class="mk-code-head"><h4>${t('mockups.kit_code')}</h4>${seg(t('mockups.kit_code'), ['html', 'css'], s.code, (v) => v.toUpperCase(), 'mockups-kit-code')}
            <button type="button" class="btn sm" data-kit-copy data-testid="mockups-kit-copy">${t('mockups.kit_copy')}</button></div>
            <pre class="mk-code" tabindex="0">${esc(code)}</pre></section>
        </aside>
      </div>`;
  }

  // ---- foundations ---------------------------------------------------------------------------------
  function tokensHtml(mk, page) {
    const css = mk.kit?.tokensCss || '';
    const declared = (css.match(/--[\w-]+\s*:/g) || []).length;
    const names = Object.keys(M().tokenMap(css)).length;
    const repeated = declared - names;
    const note = repeated > 0 ? `<p class="muted small">${esc(t('mockups.kit_tokens_repeated', { count: repeated }))}</p>` : '';
    if (page === 'colors') {
      const list = M().colorTokens(css);
      return `<div class="mk-pane-head"><h3>${t('mockups.kit_colors')}</h3><span class="muted small">${list.length}</span></div>${note}
        ${list.length ? `<ul class="mk-swatches">${list.map((tk) => `<li class="mk-swatch-card" data-testid="mockups-kit-token" title="${esc(`${tk.name}: ${tk.value}`)}"><span class="mk-chip" style="background:${esc(tk.value)}"></span><span class="mk-sw-text"><b class="mono">${esc(tk.name)}</b><span class="mono muted">${esc(tk.value)}</span></span></li>`).join('')}</ul>` : `<p class="muted small">${t('mockups.kit_no_colors')}</p>`}`;
    }
    if (page === 'type') {
      const list = M().fontTokens(css);
      return `<div class="mk-pane-head"><h3>${t('mockups.kit_typography')}</h3><span class="muted small">${list.length}</span></div>
        ${list.length ? `<ul class="mk-type">${list.map((tk) => `<li class="mk-type-row" data-testid="mockups-kit-token"><span class="mk-sw-text"><b class="mono">${esc(tk.name)}</b><span class="mono muted mk-cut" title="${esc(tk.value)}">${esc(tk.value)}</span></span><span class="mk-type-sample" style="font-family:${esc(tk.value)}">${t('mockups.kit_type_sample')}</span></li>`).join('')}</ul>` : `<p class="muted small">${t('mockups.kit_no_fonts')}</p>`}`;
    }
    const list = M().spaceTokens(css);
    const px = (v) => { const n = parseFloat(v); return /rem|em$/.test(v) ? n * 16 : n; };
    return `<div class="mk-pane-head"><h3>${t('mockups.kit_spacing')}</h3><span class="muted small">${list.length}</span></div>
      ${list.length ? `<ul class="mk-spaces">${list.map((tk) => `<li class="mk-space" data-testid="mockups-kit-token"><b class="mono">${esc(tk.name)}</b><span class="mono muted">${esc(tk.value)}</span>`
        + `${/radius/i.test(tk.name) ? `<i class="mk-radius" style="border-radius:${Math.min(px(tk.value), 28)}px"></i>` : `<i class="mk-bar" style="width:${Math.min(px(tk.value), 320)}px"></i>`}</li>`).join('')}</ul>` : `<p class="muted small">${t('mockups.kit_no_spaces')}</p>`}`;
  }

  // ---- the panel -------------------------------------------------------------------------------------
  function paneHtml(mk) {
    const [kind, ...rest] = st.sel.split(':');
    const value = rest.join(':');
    if (kind === 'comp') {
      const c = allItems(mk).find((x) => x.name === value);
      if (c) return detailHtml(mk, c);
    }
    if (kind === 'kind') {
      const g = catalogue(mk).find((x) => x.kind === value);
      if (g) {
        return `<nav class="mk-crumbs" aria-label="${esc(t('mockups.kit_breadcrumbs'))}"><button type="button" class="link-btn" data-kit-sel="overview">${t('mockups.kit_overview')}</button><span aria-hidden="true">›</span><span>${esc(kindLabel(g.kind))}</span></nav>
          <div class="mk-pane-head"><h3>${esc(kindLabel(g.kind))}</h3><span class="muted small">${g.items.length}</span></div>${kindHtml(mk, g, false)}`;
      }
    }
    if (kind === 'tok' && ['colors', 'type', 'space'].includes(value)) return tokensHtml(mk, value);
    st.sel = 'overview';
    return overviewHtml(mk);
  }

  function html(mk) {
    if (st.projectId !== mk.projectId) { st.projectId = mk.projectId; st.sel = 'overview'; st.folded = new Set(); st.stage = { bg: 'project', w: null, state: 'normal', code: 'html' }; }
    return `<div class="mockups-kit-panel mk-kit" role="tabpanel" id="mockups-kit-panel" aria-labelledby="mockups-tab-kit" data-testid="mockups-kit-panel">
        ${treeHtml(mk)}<div class="mk-pane">${paneHtml(mk)}</div>
      </div>`;
  }

  // ---- fitting the frames --------------------------------------------------------------------------
  /** @param {HTMLIFrameElement} iframe */
  function fit(iframe) {
    const host = iframe.parentElement;
    const W = host?.clientWidth || 0;
    if (!host || !W) return;
    const h = Number(iframe.dataset.h) || 0;
    const rw = Number(iframe.dataset.rw) || W;
    const s = Math.min(1, W / rw);
    iframe.style.width = `${rw}px`;
    iframe.style.transform = `scale(${s})`;
    iframe.style.left = rw * s < W ? `${Math.round((W - rw * s) / 2)}px` : '0px';
    if (!h) return;
    iframe.style.height = `${h}px`;
    const cap = Number(iframe.dataset.cap) || 0;
    const full = Math.ceil(h * s);
    host.classList.toggle('capped', !!cap && full > cap);
    // the sample's own height: the frame's minimum only holds the place while it loads
    host.style.minHeight = '0px';
    host.style.height = `${cap && full > cap ? cap : full}px`;
    const scale = host.closest('.mk-stage-col')?.querySelector('[data-kit-scale]');
    if (scale && host.classList.contains('mk-fit-stage')) scale.textContent = t('mockups.kit_scale', { width: rw, percent: Math.round(s * 100) });
  }
  const frames = () => /** @type {HTMLIFrameElement[]} */ ([...document.querySelectorAll('#mockups-kit-panel iframe[data-kit-frame]')]);
  let installed = false;
  function mounted() {
    if (!installed) {
      installed = true;
      window.addEventListener('message', (e) => {
        if (e.data?.type !== 'kit:size' || !(Number(e.data.height) > 0)) return;
        const iframe = /** @type {HTMLIFrameElement | undefined} */ (frames().find((f) => /** @type {HTMLIFrameElement} */ (f).contentWindow === e.source));
        if (!iframe) return;
        iframe.dataset.h = String(Math.ceil(Number(e.data.height)));
        fit(iframe);
      });
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => frames().forEach(fit));
        const body = document.getElementById('mockups-body');
        if (body) ro.observe(body);
      }
    }
    frames().forEach(fit);
  }

  // ---- clicks ----------------------------------------------------------------------------------------
  async function copy(mk) {
    const c = allItems(mk).find((x) => `comp:${x.name}` === st.sel);
    if (!c) return;
    const text = st.stage.code === 'css' ? M().rulesCss(M().componentRules(mk.kit?.componentsCss || '', c)) : M().formatSampleHtml(c.html || '');
    try {
      await api.clipboardWrite(text);
      showToast(t('mockups.kit_copied'), `${c.name} · ${st.stage.code.toUpperCase()}`);
    } catch (e) { showToast(errMsg(e), c.name); }
  }

  async function openSource(mk, source) {
    const dialog = document.getElementById('mockups-source-dialog');
    if (!dialog) return;
    const c = allItems(mk).find((x) => `comp:${x.name}` === st.sel);
    const heading = document.getElementById('mockups-source-heading');
    if (heading) heading.textContent = t('mockups.kit_source_of', { name: c?.name || source });
    const meta = document.getElementById('mockups-source-meta');
    const pre = document.getElementById('mockups-source-lines');
    if (!meta || !pre) return;
    meta.textContent = source;
    pre.innerHTML = '';
    openModal('#mockups-source-dialog');
    try {
      const out = await api.readMockupSource(mk.projectId, source);
      const lines = Array.isArray(out?.lines) ? out.lines : [];
      const first = Number(out?.first) || 1;
      meta.textContent = out?.start ? t('mockups.kit_source_lines', { file: out.file, start: out.start, end: out.end, total: out.total }) : `${out?.file || source} · ${t('mockups.kit_source_total', { total: out?.total ?? lines.length })}`;
      pre.innerHTML = lines.map((l, i) => {
        const n = first + i;
        const on = out?.start && n >= out.start && n <= out.end;
        return `<span class="mk-src-line${on ? ' on' : ''}"${on && n === out.start ? ' id="mockups-source-first"' : ''}><span class="mk-src-n">${n}</span>${esc(l) || ' '}</span>`;
      }).join('');
      document.getElementById('mockups-source-first')?.scrollIntoView?.({ block: 'center' });
    } catch (e) { meta.textContent = errMsg(e); }
  }

  // a click in the Kit panel: true when handled (the caller re-renders through `render`)
  function onClick(e, mk, render) {
    const fold = e.target.closest('[data-kit-fold]');
    if (fold) {
      const k = fold.dataset.kitFold;
      if (st.folded.has(k)) st.folded.delete(k); else st.folded.add(k);
      render();
      return true;
    }
    const pick = (attr, key) => {
      const b = e.target.closest(`[${attr}]`);
      if (!b) return false;
      st.stage[key] = b.getAttribute(attr);
      render();
      return true;
    };
    if (pick('data-kit-bg', 'bg') || pick('data-kit-width', 'w') || pick('data-kit-state', 'state') || pick('data-kit-code', 'code')) return true;
    if (e.target.closest('[data-kit-copy]')) { copy(mk); return true; }
    const src = e.target.closest('[data-kit-source]');
    if (src) { openSource(mk, src.dataset.kitSource); return true; }
    const sel = e.target.closest('[data-kit-sel]');
    if (sel) {
      const next = sel.dataset.kitSel;
      if (next.startsWith('comp:') && st.sel !== next) st.stage = { ...st.stage, w: null, state: 'normal' };
      if (next.startsWith('comp:')) { const c = allItems(mk).find((x) => `comp:${x.name}` === next); if (c) st.folded.delete(c.kind); }
      st.sel = next;
      render();
      /** @type {HTMLElement | null} */ (document.querySelector(`#mockups-kit-panel .mk-tree [data-kit-sel="${CSS?.escape ? CSS.escape(next) : next}"]`))?.focus?.({ preventScroll: true });
      return true;
    }
    return false;
  }

  window.MockupsKit = { html, mounted, onClick, state: st };
})();
