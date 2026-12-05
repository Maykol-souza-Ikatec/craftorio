/* global esc, t, state */
// @ts-check
// #291: the new-project wizard's step 3, "Workflows per issue type" (project-wizard-workflows.js draws it under the
// rows of the analyzed / manual states): a grid data-testid="wizard-type-grid" of one card wizard-type-card-<type>
// per issue type (DefaultWorkflow.typeRows, IssueTypes order), pre-filled with the type's default workflow:
// - its select wizard-type-workflow-<type> (data-type; the installed workflows that take a task, the card's own and
//   default names kept), its badge wizard-type-badge-<type> (data-badge adjusted (the owner's pick) | analysis (the
//   profile's typeAdjustments, the engine's project-onboarding.js) | soon (not installed: "coming soon · uses
//   <fallback>") | default) and wizard-type-reason-<type> (the analysis's reason, textOf, else the type's meaning);
// - Restore defaults wizard-type-restore (data-act="type-restore"): the owner's picks dropped, the defaults and the
//   analysis's adjustments back.
// The owner's picks live in cur().types ({ <type>: { name, inputs } }, kept on resume: project-wizard-resume.js);
// picked() → the project's workflowTypes Finish saves: the analysis's adjustments and the owner's picks.
// window.ProjectWizardTypes({ cur, profileOf, textOf }) → { gridHtml(busy), onClick(act), onInput(e), picked() }.
// Uses app.js globals (esc, t, state), window.DefaultWorkflow, window.IssueTypes and window.Select.

(function () {
  const fileOf = (wf) => String(wf?.file || `${wf?.name || ''}.yaml`).replace(/^.*[\\/]/, '');

  window.ProjectWizardTypes = function ({ cur, profileOf, textOf }) {
    const DW = window.DefaultWorkflow;
    const installed = () => ((typeof state !== 'undefined' && Array.isArray(state.workflows)) ? state.workflows : []).filter((w) => !w.error);
    // the analysis's adjustments by type ({ name, inputs, reason })
    const adjustments = () => Object.fromEntries((profileOf()?.typeAdjustments || []).filter((a) => a?.type && a.name).map((a) => [a.type, a]));
    const own = () => cur().types || {};

    function picked() {
      const out = {};
      for (const [type, a] of Object.entries(adjustments())) out[type] = { name: a.name, inputs: { ...(a.inputs || {}) } };
      for (const [type, e] of Object.entries(own())) out[type] = { name: e.name, inputs: { ...(e.inputs || {}) } };
      return out;
    }
    const rows = () => DW.typeRows({ workflowTypes: picked() }, cur().manifest, installed().map(fileOf));
    const badgeOf = (row) => (own()[row.type] ? 'adjusted' : adjustments()[row.type] ? 'analysis' : row.installed ? 'default' : 'soon');

    function select(row, busy) {
      const names = installed().filter((w) => w.inputs?.task).map((w) => DW.label(fileOf(w)));
      const ok = new Set(names);
      const options = [...new Set([...names, row.name, row.defaultName])].map((n) => [n, ok.has(n) ? n : `${n} · ${t('onboarding.coming_soon')}`]);
      const attrs = `id="wizard-type-${row.type}" data-type="${esc(row.type)}" data-testid="wizard-type-workflow-${row.type}" aria-label="${esc(window.IssueTypes.issueTypeName(row.type))}"${busy ? ' disabled' : ''}`;
      return window.Select.markup(attrs, options, row.name);
    }

    function card(row, busy) {
      const badge = badgeOf(row);
      const reason = badge === 'analysis' ? textOf(adjustments()[row.type].reason) : window.IssueTypes.issueTypeMeaning(row.type);
      return `<li class="card wizard-type-card" data-testid="wizard-type-card-${row.type}" data-type="${row.type}">
          <div class="wizard-type-head"><span class="badge mono wizard-type-chip" title="${esc(window.IssueTypes.issueTypeName(row.type))}">${esc(row.type)}</span>
            <span class="badge wizard-type-badge" data-badge="${badge}" data-testid="wizard-type-badge-${row.type}">${esc(t(`onboarding.types_badge_${badge}`, { name: DW.typeFallback(row.type) }))}</span></div>
          ${select(row, busy)}
          <p class="muted small wizard-type-reason text-cut" data-testid="wizard-type-reason-${row.type}" title="${esc(reason)}">${esc(reason)}</p>
        </li>`;
    }

    const gridHtml = (busy = false) => `<section class="wizard-types" aria-labelledby="wizard-types-title">
        <div class="wizard-types-head"><h4 id="wizard-types-title" class="wizard-question-title">${esc(t('onboarding.types_title'))}</h4>
          <button type="button" class="btn sm ghost" data-act="type-restore" data-testid="wizard-type-restore"${busy ? ' disabled' : ''}>${esc(t('onboarding.types_restore'))}</button></div>
        <p class="muted small">${esc(t('onboarding.types_line'))}</p>
        <ul class="wizard-type-grid" data-testid="wizard-type-grid">${rows().map((row) => card(row, busy)).join('')}</ul>
      </section>`;

    // a type's select changed: the owner's pick (the analysis's or the default's own name back drops it)
    function onInput(e) {
      const type = e?.target?.dataset?.type;
      if (!type || !Object.hasOwn(DW.TYPE_DEFAULTS, type)) return false;
      const name = String(e.target.value || '');
      const types = { ...own() };
      delete types[type];
      // the card without the owner's pick: the analysis's adjustment, else the manifest's or the default
      const base = { ...picked() };
      delete base[type];
      if (adjustments()[type]) base[type] = adjustments()[type];
      const without = DW.typeRows({ workflowTypes: base }, cur().manifest, installed().map(fileOf)).find((r) => r.type === type);
      if (without?.name !== name) types[type] = { name, inputs: {} };
      cur().types = types;
      return true;
    }

    function onClick(act) {
      if (act !== 'type-restore') return false;
      cur().types = {};
      return true;
    }

    // Finish's workflowTypes: none adjusted nor picked, nothing saved (the defaults)
    const saved = () => { const out = picked(); return Object.keys(out).length ? out : null; };

    return { gridHtml, onClick, onInput, picked: saved };
  };
}());
