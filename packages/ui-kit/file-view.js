// @ts-check
// File view (#256, #257): the one read-only view of a project file with line ranges marked, shared by the
// Project screen's Quality tab (a finding's `path:lines`, fronts/analyser/views/project/project-health.js) and
// its Security tab. A near-full-screen card over the screen (role="dialog", data-testid="file-view"): the
// file's path (file-view-path), a "Read-only" badge, the context it was opened for (file-view-title, -kind,
// -severity), a note when the file changed since the analysis (file-view-changed) or no longer exists
// (file-view-missing), or the analysis's version could not be read (file-view-unread, atCommit false), then the file one line per row (file-view-line, data-line from 1, data-marked on the
// lines of every range), scrolled to the first marked line. A read that fails shows its message
// (file-view-error). Esc, the ✕ (file-view-close) or a click on the overlay close it; focus returns to the
// opener; Tab stays inside the dialog. No textarea, nothing contenteditable.
// FileView.open({ projectId, file, commit, ranges: ['12-20', '4'], context: { title, kind, severity,
// severityClass } }) reads the file with project:readFile (api.readProjectFile(projectId, file, { commit }):
// { file, text, changed, atCommit, missing? }, the text at the analysis's commit). FileView.parseRanges is pure.
// Uses app.js's globals at call time: api, esc, errMsg, t.
(() => {
  let cur = null;
  let opened = 0;

  /** ['12-20', '4', ' 7 - 9 ', '30-32, 40'] → [[12, 20], [4, 4], [7, 9], [30, 32], [40, 40]]; bad entries dropped
   *  (a report's `lines` is free text: one entry may name several ranges, split on `,` or `;`). */
  function parseRanges(ranges) {
    const out = [];
    const parts = (Array.isArray(ranges) ? ranges : [ranges]).flatMap((r) => String(r ?? '').split(/[,;]/));
    for (const r of parts) {
      const m = r.match(/^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/);
      if (!m) continue;
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      out.push([Math.min(a, b), Math.max(a, b)]);
    }
    return out;
  }

  const isMarked = (n, ranges) => ranges.some(([a, b]) => n >= a && n <= b);

  function contextHtml(ctx) {
    if (!ctx) return '';
    const sev = ctx.severity ? `<span class="badge fv-sev ${esc(ctx.severityClass || '')}" data-testid="file-view-severity">${esc(ctx.severity)}</span>` : '';
    const kind = ctx.kind ? `<span class="badge mono" data-testid="file-view-kind">${esc(ctx.kind)}</span>` : '';
    const title = ctx.title ? `<span class="fv-ctx-title" data-testid="file-view-title" title="${esc(ctx.title)}">${esc(ctx.title)}</span>` : '';
    return sev || kind || title ? `<div class="fv-ctx small">${sev}${kind}${title}</div>` : '';
  }

  function open(opts = {}) {
    close();
    const ranges = parseRanges(opts.ranges || []);
    const el = document.createElement('div');
    el.className = 'fv';
    el.tabIndex = -1;
    el.setAttribute('data-testid', 'file-view');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', `${t('file_view.file')}: ${opts.file || ''}`);
    el.innerHTML = `<div class="fv-card">
        <div class="fv-bar">
          <span class="mono fv-path" data-testid="file-view-path" title="${esc(opts.file || '')}">${esc(opts.file || '')}</span>
          <span class="badge">${t('file_view.read_only')}</span>
          <button type="button" class="btn sm ghost fv-close" data-testid="file-view-close" data-fv-close title="${esc(t('file_view.close'))}" aria-label="${esc(t('common.close'))}">${window.Icons.icon('close')}</button>
        </div>
        ${contextHtml(opts.context)}
        <div class="fv-notes"></div>
        <div class="fv-code" data-testid="file-view-code" tabindex="0"><p class="muted small fv-msg">${t('file_view.loading')}</p></div>
      </div>`;
    document.body.appendChild(el);
    const seq = ++opened; // a read that answers after another open (or a close) is dropped
    cur = { el, opener: document.activeElement, seq };
    el.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey, true);
    el.focus?.({ preventScroll: true });
    load(opts, ranges, seq);
  }

  async function load(opts, ranges, seq) {
    let out;
    try {
      out = await api.readProjectFile(opts.projectId, opts.file, { commit: opts.commit || null });
    } catch (e) {
      if (!cur || cur.seq !== seq) return;
      cur.el.querySelector('.fv-code').innerHTML = `<p class="fv-error" role="alert" data-testid="file-view-error">${esc(errMsg(e))}</p>`;
      return;
    }
    if (!cur || cur.seq !== seq) return;
    const notes = [];
    // atCommit false: git could not read the analysis's version (shallow clone, untracked then, no commit)
    const unread = out?.atCommit === false;
    if (out?.missing) notes.push(`<p class="fv-note" data-testid="file-view-missing">${esc(t(unread ? 'file_view.missing_unread' : 'file_view.missing'))}</p>`);
    else if (unread) notes.push(`<p class="fv-note" data-testid="file-view-unread">${esc(t('file_view.unread'))}</p>`);
    else if (out?.changed) notes.push(`<p class="fv-note" data-testid="file-view-changed">${esc(t('file_view.changed_since_analysis'))}</p>`);
    cur.el.querySelector('.fv-notes').innerHTML = notes.join('');
    const text = String(out?.text ?? '');
    const lines = text.split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop(); // the final newline is not a line
    const code = cur.el.querySelector('.fv-code');
    code.innerHTML = text ? lines.map((line, i) => {
      const n = i + 1;
      return `<div class="fv-line" data-testid="file-view-line" data-line="${n}"${isMarked(n, ranges) ? ' data-marked' : ''}><span class="fv-num">${n}</span><span class="fv-text">${esc(line) || ' '}</span></div>`;
    }).join('') : `<p class="muted small fv-msg">${t('file_view.empty')}</p>`;
    code.querySelector('[data-marked]')?.scrollIntoView?.({ block: 'center' });
  }

  // The dialog goes, Esc stops listening, the focus returns to what opened it (when still on the page).
  function close() {
    const was = cur;
    cur = null;
    if (!was) return;
    window.removeEventListener('keydown', onKey, true);
    was.el.remove();
    const back = was.opener;
    if (back?.isConnected) back.focus?.({ preventScroll: true });
  }

  function onClick(e) {
    if (e.target.closest('[data-fv-close]')) { close(); return; }
    if (e.target.classList?.contains('fv')) close(); // the overlay outside the card
  }

  function onKey(e) {
    if (!cur) return;
    if (e.key === 'Tab') { trapFocus(e); return; }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation(); // the screen behind never sees it
    close();
  }

  // Tab stays inside the dialog (aria-modal), as image-viewer.js: its close and its scrollable code
  function trapFocus(e) {
    const list = [...cur.el.querySelectorAll('button:not([disabled]), [tabindex="0"]')];
    e.preventDefault();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i + 1) % list.length;
    list[next].focus?.({ preventScroll: true });
  }

  window.FileView = { close, isOpen: () => !!cur, open, parseRanges };
})();
