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
// The cards show the choices over step 3's workflows and default (stepProject(): { workflows, defaultWorkflow }).
// patch(project) → what Finish saves on `project` (its record with step 3's workflows and default): workflowKinds,
// each type's entry under its kind (DefaultWorkflow.kindOfType: the analysis's adjustments and the owner's picks that
// differ from the defaults, what the engine's kindWorkflow reads), a feat / fix card the owner changed through
// DefaultWorkflow.kindsPatch (the write Project Settings shares; the analysis's feat / fix mode is step 3's pick of
// that row already).
// A card whose workflow is not installed yet adds "coming soon · uses <what the engine runs>" to its badge's text.
// window.ProjectWizardTypes({ cur, profileOf, stepProject, textOf }) → { gridHtml(busy), onClick(act), onInput(e), patch(project) }.
// Uses app.js globals (esc, t, state), window.DefaultWorkflow, window.IssueTypes and window.Select.

(function () {
  window.ProjectWizardTypes = function ({ cur, profileOf, stepProject = () => ({}), textOf }) {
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
    const files = () => DW.workflowFiles(installed());
    // choices by type as the entries by kind (DefaultWorkflow.kindOfType), the ones the engine reads
    const kindsOf = (types) => Object.fromEntries(Object.entries(types).map(([type, e]) => [DW.kindOfType(type), e]));
    // the rows of `choices` over step 3's workflows and default (stepProject), as Finish saves them
    const rowsOf = (choices) => DW.typeRows({ ...stepProject(), workflowKinds: kindsOf(choices) }, cur().manifest, files());
    const rows = () => rowsOf(picked());
    const badgeOf = (row) => (own()[row.type] ? 'adjusted' : adjustments()[row.type] ? 'analysis' : row.installed ? 'default' : 'soon');
    const badgeText = (row, badge) => {
      const soon = t('onboarding.types_badge_soon', { name: row.runsName });
      return badge === 'soon' ? soon : `${t(`onboarding.types_badge_${badge}`)}${row.installed ? '' : ` · ${soon}`}`;
    };

    function select(row, busy) {
      const options = DW.typeChoices(row, installed()).map((c) => [c.name, c.installed ? c.name : `${c.name} · ${t('onboarding.coming_soon')}`]);
      const attrs = `id="wizard-type-${row.type}" data-type="${esc(row.type)}" data-testid="wizard-type-workflow-${row.type}" aria-label="${esc(window.IssueTypes.issueTypeName(row.type))}"${busy ? ' disabled' : ''}`;
      return window.Select.markup(attrs, options, row.name);
    }

    function card(row, busy) {
      const badge = badgeOf(row);
      const reason = badge === 'analysis' ? textOf(adjustments()[row.type].reason) : window.IssueTypes.issueTypeMeaning(row.type);
      return `<li class="card wizard-type-card" data-testid="wizard-type-card-${row.type}" data-type="${row.type}">
          <div class="wizard-type-head"><span class="badge mono wizard-type-chip" title="${esc(window.IssueTypes.issueTypeName(row.type))}">${esc(row.type)}</span>
            <span class="badge wizard-type-badge" data-badge="${badge}" data-testid="wizard-type-badge-${row.type}">${esc(badgeText(row, badge))}</span></div>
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
      const without = rowsOf(base).find((r) => r.type === type);
      if (without?.name !== name) types[type] = { name, inputs: {} };
      cur().types = types;
      return true;
    }

    function onClick(act) {
      if (act !== 'type-restore') return false;
      cur().types = {};
      return true;
    }

    // Finish's patch: each choice as its kind's workflowKinds entry (the engine's kindEntry / kindWorkflow reads it),
    // over the record's entries; a choice equal to the type's default (an adjustment to a workflow not installed yet)
    // is not saved unless the record or the manifest names another workflow for it (the owner's choice then wins);
    // feat / fix go through DefaultWorkflow.kindsPatch; nothing chosen, nothing saved (the defaults)
    function patch(project) {
      const others = {};
      const given = {};
      const recordRows = DW.typeRows({ ...stepProject(), ...(project || {}) }, cur().manifest, files());
      const runsAlready = (type, e) => !Object.keys(e.inputs).length && e.name === DW.TYPE_DEFAULTS[type]
        && recordRows.find((r) => r.type === type)?.name === e.name;
      for (const [type, e] of Object.entries(picked())) {
        if (runsAlready(type, e)) continue;
        const kind = DW.typeKind(type);
        // the analysis's feat / fix adjustment (a mode) is already step 3's pick of that row (the project's workflows)
        if (kind && own()[type]) given[kind] = e;
        else if (!kind) others[DW.kindOfType(type)] = e;
      }
      const out = Object.keys(given).length ? DW.kindsPatch(project, cur().manifest, given) : {};
      if (!Object.keys(others).length) return out;
      return { ...out, workflowKinds: { ...(out.workflowKinds || project?.workflowKinds || {}), ...others } };
    }

    return { gridHtml, onClick, onInput, patch };
  };
}());
