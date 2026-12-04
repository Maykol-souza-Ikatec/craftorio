// @ts-check
// #256: the Security tab's read-only file view: a finding's file (read by project-security.js through
// projects:read-file) with a numbered row per line (security-file-line, data-line), the lines of every finding of
// that file marked (data-marked="true") and the clicked finding's focused (data-focused="true"), and beside the
// code each finding of the file (security-file-finding) with its title, rule, severity and tools. A file that is
// no longer there says so (security-file-missing), never an empty view; a binary file or a read that failed too.
// Read-only: plain rows, no input, textarea or contenteditable. A secret finding's lines are masked before they are
// drawn (quoted literals, else what follows "=" or ":"), so the secret's value never reaches the page.
// html(state, m): state is project-security.js's cur.file ({ file, findingId, loading, text, missing, truncated,
// binary, error }), m its model (m.view.findings, m.tools). Uses app.js globals at call time: esc, t, and
// window.ProjectSecurityView (titleOf, sevLabel, toolName). Browser: window.ProjectSecurityFile.
(() => {
  const k = (key, params) => t(`project_security.${key}`, params);
  const V = () => window.ProjectSecurityView;
  const BULLETS = '••••••••';

  // the lines a finding covers: line..endLine (a single line without a range)
  const rangeOf = (f) => {
    const from = Number(f.line) || 0;
    const to = Math.max(from, Number(f.endLine) || from);
    return { from, to };
  };
  const covers = (f, n) => { const r = rangeOf(f); return n >= r.from && n <= r.to; };

  // a line with a secret's value hidden: every quoted literal, else what follows the first "=" or ":", else the
  // whole line's text
  function masked(line) {
    const quoted = line.replace(/(["'`])(?:\\.|(?!\1).)+\1/g, (_s, q) => `${q}${BULLETS}${q}`);
    if (quoted !== line) return quoted;
    const at = line.search(/[=:]/);
    if (at >= 0) return `${line.slice(0, at + 1)} ${BULLETS}`;
    return line.replace(/\S+/g, BULLETS);
  }

  // the file's lines (a final newline makes no extra empty line)
  function linesOf(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  function lineHtml(text, n, mine, focused) {
    const secret = mine.some((f) => f.kind === 'secret' && covers(f, n));
    const marked = mine.some((f) => covers(f, n));
    const isFocused = !!focused && covers(focused, n);
    return `<div class="psec-file-line${marked ? ' psec-file-marked' : ''}${isFocused ? ' psec-file-focused' : ''}" data-testid="security-file-line" data-line="${n}"${marked ? ' data-marked="true"' : ''}${isFocused ? ' data-focused="true"' : ''}><span class="psec-file-no" aria-hidden="true">${n}</span><span class="psec-file-code">${esc(secret ? masked(text) : text)}</span></div>`;
  }

  function findingHtml(f, focused, m) {
    const r = rangeOf(f);
    const lines = r.to > r.from ? `${r.from}–${r.to}` : `${r.from}`;
    const tools = (f.tools || [f.tool]).filter(Boolean).map((id) => esc(V().toolName(id, m.tools))).join(' · ');
    return `<li class="psec-file-finding sev-${esc(f.severity)}" data-testid="security-file-finding"${focused ? ' data-focused="true"' : ''}>
      <b class="psec-file-title">${esc(V().titleOf(f))}</b>
      <div class="row small muted psec-meta">
        <span class="badge psec-sev">${V().sevLabel(f.severity)}</span>
        <span class="mono">:${esc(lines)}</span>
        <span>${tools}</span>
      </div>
      <span class="small mono muted text-cut" title="${esc(f.rule || '')}">${esc(f.rule || '')}</span>
    </li>`;
  }

  function bodyHtml(state, mine, focused) {
    const file = `<span class="mono">${esc(state.file)}</span>`;
    if (state.loading) return `<p class="small muted psec-file-note" role="status">${k('file_loading', { file })}</p>`;
    if (state.error) return `<p class="small psec-file-note" role="alert">${k('file_error', { file })} ${esc(state.error)}</p>`;
    if (state.missing) return `<p class="small warn-text psec-file-note" role="status" data-testid="security-file-missing">${k('file_missing', { file })}</p>`;
    if (state.binary) return `<p class="small muted psec-file-note" role="status">${k('file_binary', { file })}</p>`;
    const rows = linesOf(state.text).map((text, i) => lineHtml(text, i + 1, mine, focused)).join('');
    const notes = [mine.some((f) => f.kind === 'secret') ? k('file_secret_masked') : '', state.truncated ? k('file_truncated') : ''].filter(Boolean);
    return `${notes.length ? `<p class="small muted psec-file-note">${notes.join(' ')}</p>` : ''}<div class="psec-file-code-box" role="region" aria-label="${esc(state.file)}" tabindex="0">${rows}</div>`;
  }

  /** The file view of `state` (cur.file) with the findings of model `m`. */
  function html(state, m) {
    if (!state) return '';
    const mine = (m.view?.findings || []).filter((f) => f.file === state.file && Number(f.line) > 0);
    const focused = mine.find((f) => f.id === state.findingId) || null;
    return `<section class="card psec-file" data-testid="security-file-view" aria-label="${esc(state.file)}">
      <header class="row psec-file-head">
        <span class="mono psec-file-path text-cut" title="${esc(state.file)}">${esc(state.file)}</span>
        <span class="badge">${k('file_read_only')}</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm ghost" data-psec-file-close data-testid="security-file-close">${k('file_close')}</button>
      </header>
      <div class="psec-file-body">
        <div class="psec-file-main">${bodyHtml(state, mine, focused)}</div>
        ${mine.length ? `<aside class="psec-file-side" aria-label="${k('file_findings')}"><ul class="psec-file-findings">${mine.map((f) => findingHtml(f, f === focused, m)).join('')}</ul></aside>` : ''}
      </div>
    </section>`;
  }

  window.ProjectSecurityFile = {
    html,
    linesOf,
    masked,
  };
})();
