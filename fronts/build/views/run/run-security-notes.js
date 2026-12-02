// @ts-check
// #203: the run's "Security notes" in the Run screen's summary: the security findings the code review left without
// blocking the run (every code_review / review round's notes, one per CWE + file + line, without the last round's
// blockers), each with its CWE, severity and file:line, and a one-click "Send to Security tab"
// (security:addReviewFinding → the project's Security tab, "from the review", private for a public repository,
// #158). The rule (which findings block, which reviewers and rounds carry them) is window.SecurityReview
// (packages/shared/security-review.js), the engine's too: a blocker sent the run back, and the channel refuses one.
// run.js calls securityNotesHtml / mountSecurityNotes from renderRunSummary; they use app.js globals ($, esc, state,
// t, api, showToast, errMsg), read when called.

// the notes sent in this session: `${runId}\n${findingKey}` → 'sending' | 'sent' (the summary redraws only when its
// HTML changes, so the state lives here, not in the DOM; the key stays with its note when a new round changes the list)
const sentSecurityNotes = new Map();
const securityNoteSentKey = (runId, f) => `${runId}\n${SecurityReview.findingKey(f)}`;

// the Security notes of a run's review rounds, oldest round first ([] when none)
function securityNotesOf(runId) {
  const outputs = [];
  let stepId = null;
  for (const e of state.runs.get(runId)?.events || []) {
    if (e.type !== 'step.finished' || !SecurityReview.REVIEW_STEPS.includes(e.step_id)) continue;
    if (!e.output || typeof e.output !== 'object') continue;
    stepId = stepId || e.step_id;
    if (e.step_id === stepId) outputs.push(e.output);
  }
  return SecurityReview.roundsNotes(outputs);
}

function securityNotesHtml(runId) {
  const notes = securityNotesOf(runId);
  if (!notes.length) return '';
  const rows = notes.map((f, i) => {
    const sent = sentSecurityNotes.get(securityNoteSentKey(runId, f));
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
    const finding = securityNotesOf(r.id)[Number(b.dataset.securityNote)];
    if (!finding) return;
    const key = securityNoteSentKey(r.id, finding);
    if (sentSecurityNotes.has(key)) return;
    sentSecurityNotes.set(key, 'sending');
    b.disabled = true;
    Promise.resolve()
      .then(() => api.addSecurityReviewFinding({ projectId: r.projectId, runId: r.id, finding }))
      .then(() => { sentSecurityNotes.set(key, 'sent'); }, (e) => { sentSecurityNotes.delete(key); showToast(t('run.security_note_send_failed'), errMsg(e)); })
      .then(redraw);
  }));
}
