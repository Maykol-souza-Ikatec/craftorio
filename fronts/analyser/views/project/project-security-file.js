// @ts-check
// #256: the Security tab's read-only file view: a finding's file (read by project-security.js through
// projects:read-file) with a numbered row per line (security-file-line, data-line), the lines of every open finding
// of that file marked (data-marked="true") and the clicked finding's focused (data-focused="true"), and beside the
// code each open finding of the file plus the clicked one (security-file-finding) with its title, rule, severity,
// tools and, for a fixed or accepted one, its state. A finding with no line is listed with nothing marked. A file
// that is no longer there says so (security-file-missing), never an empty view; a binary file or a failed read too.
// Read-only: plain rows, no input, textarea or contenteditable.
// Secrets: a file with a secret finding (any state) is read with the engine's baseline redaction (redact: true) and
// is masked again before it is drawn, because the scan may be of an older commit than the file on disk: the
// finding's lines and any private key block whole (masked), and on every other line the token-like values and
// what is assigned to a key/token/secret/password name (maskedValues). The secret's value is never drawn.
// html(state, m): state is project-security.js's cur.file ({ file, findingId, loading, text, missing, truncated,
// binary, error }), m its model (m.view.findings, m.tools). Uses app.js globals at call time: esc, t, and
// window.ProjectSecurityView (titleOf, sevLabel, toolName). Browser: window.ProjectSecurityFile.
(() => {
  const k = (key, params) => t(`project_security.${key}`, params);
  const V = () => window.ProjectSecurityView;
  const BULLETS = '••••••••';
  const QUOTED = /(["'`])(?:\\.|(?!\1).)+\1/g;
  // a run that looks like a key or a token: 20+ characters of a token's alphabet with a letter and a digit
  const TOKEN = /[A-Za-z0-9_\-+/=.]{20,}/g;
  const tokenLike = (s) => /[A-Za-z]/.test(s) && /\d/.test(s);
  // a value given to a name that says it is secret (API_KEY=…, "password": "…", authToken: …)
  const SECRET_NAME = /^(.*?\b[\w.-]*(?:key|token|secret|passw(?:or)?d|pwd|credential|auth)[\w.-]*["'`]?\s*[:=]).*$/i;
  const PEM_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  const PEM_END = /-----END [A-Z ]*PRIVATE KEY-----/;
  const CLOSED = new Set(['fixed', 'accepted']);

  // the lines a finding covers: line..endLine (a single line without a range; none without a line)
  const rangeOf = (f) => {
    const from = Number(f.line) || 0;
    const to = Math.max(from, Number(f.endLine) || from);
    return { from, to };
  };
  const covers = (f, n) => { const r = rangeOf(f); return r.from > 0 && n >= r.from && n <= r.to; };

  const noTokens = (s) => s.replace(TOKEN, (run) => (tokenLike(run) ? BULLETS : run));

  // a line with its token-like runs and the value of a secret-named key hidden; the rest of the code stays
  function maskedValues(line) {
    const named = SECRET_NAME.exec(line);
    return named ? `${noTokens(named[1])} ${BULLETS}` : noTokens(line);
  }

  // a finding's line with the secret's value hidden: its quoted literals and its token-like runs, everything after
  // the first "=" or ":", and the whole line's text when it has none of them
  function masked(line) {
    const at = line.search(/[=:]/);
    const head = (at >= 0 ? line.slice(0, at + 1) : line).replace(QUOTED, (_s, q) => `${q}${BULLETS}${q}`);
    if (at >= 0) return `${noTokens(head)} ${BULLETS}`;
    if (head !== line) return noTokens(head);
    return line.replace(/\S+/g, BULLETS);
  }

  // the file's lines (a final newline makes no extra empty line)
  function linesOf(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  // the file's lines as drawn: with no secret finding as they are; with one, masked (see the header)
  function shownLines(lines, secrets) {
    if (!secrets.length) return lines;
    let inKey = false;
    return lines.map((line, i) => {
      const n = i + 1;
      const begins = PEM_BEGIN.test(line);
      const key = inKey || begins;
      inKey = key && !PEM_END.test(line);
      if (key) return line.replace(/\S+/g, BULLETS);
      if (secrets.some((f) => covers(f, n))) return masked(line);
      return maskedValues(line);
    });
  }

  function lineHtml(text, n, mine, focused) {
    const marked = mine.some((f) => covers(f, n));
    const isFocused = !!focused && covers(focused, n);
    return `<div class="psec-file-line${marked ? ' psec-file-marked' : ''}${isFocused ? ' psec-file-focused' : ''}" data-testid="security-file-line" data-line="${n}"${marked ? ' data-marked="true"' : ''}${isFocused ? ' data-focused="true"' : ''}><span class="psec-file-no" aria-hidden="true">${n}</span><span class="psec-file-code">${esc(text)}</span></div>`;
  }

  function findingHtml(f, focused, m) {
    const r = rangeOf(f);
    const lines = !r.from ? '' : r.to > r.from ? `:${r.from}–${r.to}` : `:${r.from}`;
    const tools = (f.tools || [f.tool]).filter(Boolean).map((id) => esc(V().toolName(id, m.tools))).join(' · ');
    const state = CLOSED.has(f.state) ? `<span class="badge" data-testid="security-file-finding-state">${k(`filter_${f.state}`)}</span>` : '';
    return `<li class="psec-file-finding sev-${esc(f.severity)}" data-testid="security-file-finding"${focused ? ' data-focused="true"' : ''}>
      <b class="psec-file-title">${esc(V().titleOf(f))}</b>
      <div class="row small muted psec-meta">
        <span class="badge psec-sev">${V().sevLabel(f.severity)}</span>
        ${state}
        ${lines ? `<span class="mono">${esc(lines)}</span>` : ''}
        <span>${tools}</span>
      </div>
      <span class="small mono muted text-cut" title="${esc(f.rule || '')}">${esc(f.rule || '')}</span>
    </li>`;
  }

  function bodyHtml(state, mine, focused, secrets) {
    const file = `<span class="mono">${esc(state.file)}</span>`;
    if (state.loading) return `<p class="small muted psec-file-note" role="status">${k('file_loading', { file })}</p>`;
    if (state.error) return `<p class="small psec-file-note" role="alert">${k('file_error', { file })} ${esc(state.error)}</p>`;
    if (state.missing) return `<p class="small warn-text psec-file-note" role="status" data-testid="security-file-missing">${k('file_missing', { file })}</p>`;
    if (state.binary) return `<p class="small muted psec-file-note" role="status">${k('file_binary', { file })}</p>`;
    const rows = shownLines(linesOf(state.text), secrets).map((text, i) => lineHtml(text, i + 1, mine, focused)).join('');
    const notes = [secrets.length ? k('file_secret_masked') : '', state.truncated ? k('file_truncated') : ''].filter(Boolean);
    return `${notes.length ? `<p class="small muted psec-file-note">${notes.join(' ')}</p>` : ''}<div class="psec-file-code-box" role="region" aria-label="${esc(state.file)}" tabindex="0">${rows}</div>`;
  }

  /** The findings of model `m` in `file`: every one (`all`), its secrets of any state, and the open ones plus `findingId` (`mine`). */
  function findingsOf(m, file, findingId) {
    const all = (m.view?.findings || []).filter((f) => f.file === file);
    return {
      secrets: all.filter((f) => f.kind === 'secret'),
      mine: all.filter((f) => f.id === findingId || !CLOSED.has(f.state)),
    };
  }

  /** The file view of `state` (cur.file) with the findings of model `m`. */
  function html(state, m) {
    if (!state) return '';
    const { secrets, mine } = findingsOf(m, state.file, state.findingId);
    const focused = mine.find((f) => f.id === state.findingId) || null;
    return `<section class="card psec-file" data-testid="security-file-view" aria-label="${esc(state.file)}">
      <header class="row psec-file-head">
        <span class="mono psec-file-path text-cut" title="${esc(state.file)}">${esc(state.file)}</span>
        <span class="badge">${k('file_read_only')}</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm ghost" data-psec-file-close data-testid="security-file-close">${k('file_close')}</button>
      </header>
      <div class="psec-file-body${mine.length ? '' : ' psec-file-body-alone'}">
        <div class="psec-file-main">${bodyHtml(state, mine, focused, secrets)}</div>
        ${mine.length ? `<aside class="psec-file-side" aria-label="${k('file_findings')}"><ul class="psec-file-findings">${mine.map((f) => findingHtml(f, f === focused, m)).join('')}</ul></aside>` : ''}
      </div>
    </section>`;
  }

  window.ProjectSecurityFile = {
    findingsOf,
    html,
    linesOf,
    masked,
    maskedValues,
  };
})();
