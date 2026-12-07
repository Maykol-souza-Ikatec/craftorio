/* global api */
// Documents screen (#263, views/docs/docs.js): the editor's one highlighted primary action, by the open
// document's state: #366 the sign-off at a write-doc run's edit gate (it opens after the review), "Review again"
// beside it once the text changed since (signoffGate, reviewAgain); #325 the gate's accept at its approval gate
// (the next step bar's, data-docs-gate="accept"); none at its merge gate (Retry, yesNoGate); while the writer works, the accept drawn disabled
// with its reason; a draft or proposed document no run is writing is accepted (Accept intent / Sign off
// spec / Accept plan, after a confirmation: docs:accept without a runId writes the front matter and
// commits, nothing is pushed); an accepted one offers the next stage (Write the spec / Write the plan /
// Create the issues, or opens that document when it exists); the last stage has none. #327 a document with open
// decisions (at the edit gate, or with no run) offers "Record N decisions" (docs-decisions.js). #329 open review notes
// at a run's gate offer "Apply N notes" before the accept (#366 Review again beside it). #362 (frame C1) the writer's
// changes left to review come first at the edit gate: Looks good / Review the next change, Review again (#366, the
// Send to review of #362) and the sign-off waiting with the reason until none is left. #374 (frame C2) the shown
// decision without an answer comes first: "Accept the recommendation" with its status "D1 · or choose another option
// above"; "Record N decisions" (N answered) once every one is answered; "Recording… · usually takes ~1 min" says why
// the step waits while the writer records. State only: the
// toolbar's markup is DocsPanels.toolbar's, the clicks docs.js's. Uses app.js globals (t, errMsg,
// confirmDialog), DocsList and DocsPanels. Browser: window.DocsPrimary.
(() => {
  const NEXT_DOC = { intent: 'spec', spec: 'plan' };
  const acceptLabel = (doc) => (DocsPanels.GATE[doc] || DocsPanels.GATE.intent).accept();
  // the document is past its SDLC gate (a spec's `signed-off` too)
  const isAccepted = (o) => DocsList.isAcceptedStatus(o.doc, o.data?.status);
  // the next stage's label: Write the spec / Write the plan / Create the issues
  const nextLabel = (doc) => (NEXT_DOC[doc] ? DocsPanels.NEXT_STAGE[doc]() : DocsPanels.NEXT_STAGE.plan());

  // the last stage: an accepted plan whose item has its issue already (or is done), a signed-off spec of a done item without a plan
  function atLastStage(o, items) {
    if (o.gate || o.runId || o.starting || !isAccepted(o)) return false;
    // #331 a plan whose issues were filed at its sign-off (its done state, o.signoffFiled, docs-signoff.js filed) or
    // whose item knows its issues (docs:list): never "Create the issues" again (duplicates)
    if (o.doc === 'plan' && o.signoffFiled) return true;
    const it = items.find((i) => i.item === o.item);
    if (!it) return false;
    if (o.doc === 'plan') return !!DocsList.issueOf(it) || DocsList.isDone(it) || (Array.isArray(it.issues) && it.issues.length > 0);
    return o.doc === 'spec' && !it.docs.some((d) => d.doc === 'plan') && DocsList.isDone(it);
  }

  // a gate without choices answers true or false (merge_blocked); a gate restored without its
  // choices is the SDLC one only at the `approval` step (#366 or the `edit` one, it signs off too)
  function yesNoGate(g) {
    return Array.isArray(g.choices) ? !g.choices.length : !['approval', 'edit'].includes(g.step_id);
  }

  // #366 the gate the sign-off answers: the approval gate, or the edit gate that offers accept (restored without
  // its choices too; a run started before #366 has Send to review there instead)
  const choiceIds = (g) => (g.choices || []).map((c) => (typeof c === 'string' ? c : c?.id));
  const legacyEdit = (g) => !!g?.edit && choiceIds(g).includes('send_to_review') && !choiceIds(g).includes('accept');
  function signoffGate(g) {
    if (!g) return false;
    return g.edit ? !legacyEdit(g) : !yesNoGate(g);
  }

  // #362 frame C1: the step after the writer's changes waits, disabled and saying why, while they are left to review
  const changesWait = (left) => (left ? t('docs.send_waits_changes', { count: left }) : '');

  // #366 the next step bar's "Review again" (secondary) at the edit gate once the text changed after the review
  // (o.changedSinceReview, docs.js); a run started before #366: its edit gate's Send to review under that name;
  // #362 off with the reason while the writer's changes are left to review (`left`)
  const reviewAgain = (o, busy, wait, left = 0) => {
    if (!o.gate?.edit || !(o.changedSinceReview || legacyEdit(o.gate))) return null;
    return { gate: legacyEdit(o.gate) ? 'send_to_review' : 'review_again', label: t('docs.review_again'), testid: 'docs-review-again', disabled: busy || left > 0, why: busy ? wait : changesWait(left) };
  };

  // #327 "Record N decisions" (N: every open decision of the document) while its cards are shown or answered, at the run's
  // edit gate (#366 "Review again" then a secondary button beside it, once the text changed after the review) or with no run writing it (a draft: the click starts
  // its writer); off with the reason while an answer is missing (DocsDecisions.recordState) or the writer works
  function recordAction(o, it, busy, wait, left) {
    const D = window.DocsDecisions;
    const decisions = D ? D.parse(o.data?.source?.markdown) : [];
    const noRun = !o.gate && !o.runId && !o.starting && !DocsList.runOf(it, o.doc);
    const answers = o.answers || {};
    // only while the cards are in view (o.decisionsShown, docs-decisions.js) or an answer waits to be recorded
    const engaged = o.decisionsShown || Object.keys(answers).length || o.pendingDecisions;
    if (!decisions.length || !engaged || isAccepted(o) || !(o.gate?.edit || noRun || o.pendingDecisions)) return null;
    const st = D.recordState(decisions, answers);
    const working = !!o.pendingDecisions && !o.requesting;
    // #374 while the writer records: "Recording… · usually takes ~1 min" says why the step waits
    const busyWhy = o.recordingDecisions ? D.recordingText() : wait;
    const secondary = reviewAgain(o, busy, wait, left); // #366
    // #374 frame C2: the shown decision without an answer is the step ("Accept the recommendation", "D1 · or choose
    // another option above"); recording, N the answered ones, is the last step
    const id = D.target(decisions, answers, o.decisionFocus);
    const next = decisions.find((d) => d.id === id);
    if (next && next.options.some((x) => x.recommended) && !working) {
      return { action: 'accept_recommendation', label: t('docs.decisions_accept_recommendation'), disabled: busy, why: busyWhy, status: t('docs.decisions_or_choose', { id }), secondary };
    }
    const why = busy ? busyWhy : working ? t('docs.the_writer_is_working') : st.why ? t(st.why, D.whyParams(decisions, answers)) : '';
    return { action: 'record_decisions', label: t('docs.decisions_record', { count: st.count }), disabled: busy || working || st.disabled, why, secondary };
  }

  // #329 "Apply N notes" while the review's notes are open (a queued one is no longer open), at a run's gate: each
  // note goes to the writer (at the approval gate, back to editing first); `secondary` #366 Review again at the edit
  // gate once the text changed after the review
  function notesAction(o, busy, wait, left) {
    const open = window.DocsReview.open(o.notes).length;
    if (!open || !o.gate) return null;
    const why = busy ? wait : !o.runId ? t('docs.the_writer_is_not_waiting') : '';
    const secondary = reviewAgain(o, busy, wait, left);
    return { action: 'apply_notes', label: t('docs.apply_notes', { count: open }), disabled: !!why, why, secondary };
  }

  // the edit gate's step: #362 the review of the changes left (Looks good on the shown change, else "Review the next
  // change") with the step after it waiting beside it, off with the reason (Review again once the text changed since
  // the review, else the sign-off); #366 else the sign-off (#329 once no review note is open), "Review again" beside
  // it once the text changed (off with the reason while changes are left and none is shown); a run started before
  // #366: its Send to review; #696 off while a request's commit is pending
  function editAction(o, busy, wait, left, next) {
    const signoff = signoffGate(o.gate) ? { action: 'accept', label: o.signoffAccept || acceptLabel(o.doc), gate: 'accept', disabled: busy || left > 0, why: busy ? wait : changesWait(left) } : null;
    if (left && next) {
      const step = next.commit ? { action: 'looks_good', label: t('docs.change_looks_good') } : { action: 'next_change', label: t('docs.review_next_change') };
      return { ...step, disabled: busy, why: wait, secondary: reviewAgain(o, busy, wait, left) || signoff };
    }
    if (signoff) return { ...signoff, secondary: reviewAgain(o, busy, wait, left) };
    return { ...reviewAgain(o, busy, wait, left), action: 'send_to_review' };
  }

  // { action, label, disabled, why } (null: none); `items` docs:list's rows (the next document may exist)
  // #362 `review` ({ left, next }: DocsChanges' remaining() and next()): while changes are left at the edit gate, the
  // filled step is their review (Looks good on the shown change, else "Review the next change"), Review again beside
  // it disabled with the reason
  function primaryAction(o, items, review = {}) {
    if (o.doc === 'maintain' || (o.gate && !o.gate.edit && yesNoGate(o.gate)) || atLastStage(o, items)) return null;
    const busy = !!o.requesting || !!o.answering;
    const wait = t('docs.primary_wait_request');
    const left = o.gate?.edit ? Number(review.left || 0) : 0;
    const notes = notesAction(o, busy, wait, left);
    // #325 the approval gate's accept is the next step bar's (the sign-off panel keeps its own answers); #331 a plan's
    // names its issues and the roadmap stage (o.signoffAccept, docs-signoff.js); #329 once no review note is open
    if (o.gate && !o.gate.edit) return notes || { action: 'accept', label: o.signoffAccept || acceptLabel(o.doc), gate: 'accept', disabled: busy, why: wait };
    const it = items.find((i) => i.item === o.item);
    const record = recordAction(o, it, busy, wait, left);
    if (record) return record;
    if (notes) return notes;
    if (o.gate?.edit) return editAction(o, busy, wait, left, review.next);
    return noGateAction(o, it, busy, wait);
  }

  // the primary action with no gate open: a run writes it, the document's own accept, or the next stage
  function noGateAction(o, it, busy, wait) {
    // a run writes this document (opened here without it too): no accept under it; once accepted at its
    // gate, the next stage's label until the run ends (its merge)
    if (o.starting || o.runId || DocsList.runOf(it, o.doc)) return { action: 'wait', label: isAccepted(o) ? nextLabel(o.doc) : acceptLabel(o.doc), disabled: true, why: t('docs.the_writer_is_working') };
    if (!isAccepted(o)) return { action: 'accept_without_run', label: acceptLabel(o.doc), disabled: busy, why: wait };
    const next = NEXT_DOC[o.doc];
    if (!next) return { action: 'issues', label: nextLabel(o.doc), disabled: busy, why: wait };
    // the next document exists, or a run writes it (before its skeleton exists): open it, with that run
    if ((it?.docs || []).some((d) => d.doc === next) || DocsList.runOf(it, next)) return { action: `open_${next}`, label: DocsPanels.openLabel(next), disabled: busy, why: wait };
    return { action: `write_${next}`, label: nextLabel(o.doc), disabled: busy, why: wait };
  }

  // a click on a gate answer (data-docs-gate, the edit gate's Review again too) or on the primary action
  // (data-docs-primary): the handler docs.js gives { answer(choice), accept(), write(doc), open(doc), issues(), record() }
  function click(el, on) {
    if (el.dataset.docsGate) return on.answer(el.dataset.docsGate);
    const action = el.dataset.docsPrimary || '';
    if (action === 'record_decisions') return on.record(); // #327
    if (action === 'accept_recommendation') return on.acceptRecommendation(); // #374
    if (action === 'looks_good' || action === 'next_change') return on.review(); // #362 the writer's changes first
    if (action === 'apply_notes') return on.applyNotes(); // #329
    if (action === 'accept_without_run') return on.accept();
    if (action === 'issues') return on.issues();
    const [verb, doc] = action.split('_');
    if (verb === 'write' || verb === 'open') return on[verb](doc);
    return undefined;
  }

  // a document no run is writing, accepted after a confirmation: docs:accept without a runId writes its
  // front matter (status, approver, date, both languages) and commits in the documents repository; nothing
  // is pushed. Then { refresh, reload } read the list (the stage strip) and the document again; `render`
  // redraws the toolbar, `error` shows a failure
  async function acceptWithoutRun(o, projectId, { refresh, reload, render, error }) {
    if (!o || o.gate || o.runId || o.starting || o.answering) return;
    const label = acceptLabel(o.doc);
    const message = t('docs.accept_confirm_message', { file: DocsList.docFile(o.doc), status: DocsList.acceptedStatus(o.doc) });
    if (!(await confirmDialog(label, message, label, { tone: 'primary' }))) return;
    o.answering = true;
    render();
    try {
      await api.acceptDoc(projectId, o.item, o.doc);
    } catch (e) {
      error(errMsg(e));
      return;
    } finally {
      o.answering = false;
      render();
    }
    await refresh();
    await reload();
  }

  // the open document's run ended: neither it nor its list item carries the run (DocsList.runOf), so the
  // primary action is not left on "the writer is working"; the caller reads the list again
  function forgetRun(o, items) {
    const it = items.find((i) => i.item === o.item && i.runId === o.runId);
    if (it) { it.runId = null; it.runDoc = null; }
    o.runId = null;
  }

  window.DocsPrimary = {
    acceptWithoutRun,
    atLastStage,
    click,
    forgetRun,
    primaryAction,
    signoffGate,
    yesNoGate,
  };
})();
