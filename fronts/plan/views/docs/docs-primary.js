/* global api */
// Documents screen (#263, views/docs/docs.js): the editor's one highlighted primary action, by the open
// document's state: Send to review at a write-doc run's edit gate; #325 the gate's accept at its approval gate
// (the next step bar's, data-docs-gate="accept"); none at its merge gate (Retry, yesNoGate); while the writer works, the accept drawn disabled
// with its reason; a draft or proposed document no run is writing is accepted (Accept intent / Sign off
// spec / Accept plan, after a confirmation: docs:accept without a runId writes the front matter and
// commits, nothing is pushed); an accepted one offers the next stage (Write the spec / Write the plan /
// Create the issues, or opens that document when it exists); the last stage has none. State only: the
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
    const it = items.find((i) => i.item === o.item);
    if (!it) return false;
    if (o.doc === 'plan') return !!DocsList.issueOf(it) || DocsList.isDone(it);
    return o.doc === 'spec' && !it.docs.some((d) => d.doc === 'plan') && DocsList.isDone(it);
  }

  // a gate without choices answers true or false (merge_blocked); a gate restored without its
  // choices is the SDLC one only at the `approval` step
  function yesNoGate(g) {
    return Array.isArray(g.choices) ? !g.choices.length : g.step_id !== 'approval';
  }

  // { action, label, disabled, why } (null: none); `items` docs:list's rows (the next document may exist)
  function primaryAction(o, items) {
    if (o.doc === 'maintain' || (o.gate && !o.gate.edit && yesNoGate(o.gate)) || atLastStage(o, items)) return null;
    const busy = !!o.requesting || !!o.answering;
    const wait = t('docs.primary_wait_request');
    // #325 the approval gate's accept is the next step bar's (the sign-off panel keeps its own answers)
    if (o.gate && !o.gate.edit) return { action: 'accept', label: acceptLabel(o.doc), gate: 'accept', disabled: busy, why: wait };
    // #696 off while a request's commit is pending
    if (o.gate?.edit) return { action: 'send_to_review', label: t('docs.send_to_review'), gate: 'send_to_review', disabled: busy, why: wait };
    const it = items.find((i) => i.item === o.item);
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

  // a click on a gate answer (data-docs-gate, the edit gate's Send to review too) or on the primary action
  // (data-docs-primary): the handler docs.js gives { answer(choice), accept(), write(doc), open(doc), issues() }
  function click(el, on) {
    if (el.dataset.docsGate) return on.answer(el.dataset.docsGate);
    const action = el.dataset.docsPrimary || '';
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
    yesNoGate,
  };
})();
