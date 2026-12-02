// @ts-check
// #203: the run's "Security notes" in the Run screen's summary: the security findings the code review left without
// blocking the run (its last code_review / review round's security_findings, output.results.reviewer for the
// fan-out, output for a flat step), each with its CWE, severity and file:line, and a one-click "Send to Security tab"
// (security:addReviewFinding → the project's Security tab, "from the review", private for a public repository,
// #158). The blocking rule lives in packages/engine/domains/security/review-gate.js only: a blocker sent the run back,
// and the channel refuses one. run.js calls securityNotesHtml / mountSecurityNotes from renderRunSummary; they use
// app.js globals ($, esc, state, t, api, showToast, errMsg), read when called.

const REVIEW_STEPS = ['code_review', 'review'];
// the notes sent in this session: `${runId}\n${index}` → 'sending' | 'sent' (the summary redraws only when its HTML
// changes, so the state lives here, not in the DOM)
const sentSecurityNotes = new Map();

// the last review round's security findings of a run ([] when none)
function securityNotesOf(runId) {
  let list = [];
  for (const e of state.runs.get(runId)?.events || []) {
    if (e.type !== 'step.finished' || !REVIEW_STEPS.includes(e.step_id)) continue;
    const out = e.output || {};
    const found = out.results?.reviewer?.security_findings ?? out.security_findings;
    if (Array.isArray(found)) list = found.filter((f) => f && typeof f === 'object');
  }
  return list;
}

function securityNotesHtml(runId) {
  const notes = securityNotesOf(runId);
  if (!notes.length) return '';
  const rows = notes.map((f, i) => {
    const sent = sentSecurityNotes.get(`${runId}\n${i}`);
    const where = `${f.file || ''}${f.line ? `:${f.line}` : ''}`;
    const sev = String(f.severity || '');
    const sevClass = sev === 'critical' || sev === 'high' ? 'bad' : sev === 'medium' ? 'warn' : '';
    const button = sent === 'sent'
      ? `<button type="button" class="btn sm ghost" data-testid="security-note-send" disabled>${t('run.security_note_sent')}</button>`
      : `<button type="button" class="btn sm ghost" data-testid="security-note-send" data-security-note="${i}"${sent ? ' disabled' : ''}>${t('run.security_note_send')}</button>`;
    return `<li class="run-security-note" data-testid="security-note"${sent === 'sent' ? ' data-sent="true"' : ''}>
      <span class="mono">${esc(f.cwe || '')}</span> <span class="badge ${sevClass}">${esc(sev)}</span>
      <span class="mono text-cut" title="${esc(where)}">${esc(where)}</span>
      ${f.fix ? `<div class="small muted text-cut" title="${esc(f.fix)}">${esc(f.fix)}</div>` : ''}
      ${button}</li>`;
  }).join('');
  return `<div class="run-security-notes fit-box" data-testid="security-notes">
    <div><b title="${esc(t('run.security_notes_help'))}">${t('run.security_notes')}</b></div>
    <ul class="small">${rows}</ul></div>`;
}

// the send buttons of the summary box; `redraw` redraws the summary once a note was sent
function mountSecurityNotes(box, r, redraw) {
  box.querySelectorAll('[data-security-note]').forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.securityNote);
    const key = `${r.id}\n${i}`;
    const finding = securityNotesOf(r.id)[i];
    if (!finding || sentSecurityNotes.has(key)) return;
    sentSecurityNotes.set(key, 'sending');
    b.disabled = true;
    Promise.resolve()
      .then(() => api.addSecurityReviewFinding({ projectId: r.projectId, runId: r.id, finding }))
      .then(() => { sentSecurityNotes.set(key, 'sent'); }, (e) => { sentSecurityNotes.delete(key); showToast(t('run.security_note_send_failed'), errMsg(e)); })
      .then(redraw);
  }));
}
