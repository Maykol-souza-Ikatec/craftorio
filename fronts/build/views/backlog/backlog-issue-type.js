// @ts-check
// Backlog: an issue's intent (#277), its `type:<t>` label read with the shared IssueTypes
// (packages/shared/issue-types.js issueTypeOf: a type:* label, else the native type, else bug / enhancement).
// - typeChip(issue): the type chip (data-testid="issue-type-chip", data-type, its text the id and the plain
//   name, its meaning on hover; never colour alone) on Backlog rows and cards (backlog.js) and roadmap items
//   (backlog-roadmap.js); '' when the issue has no type; #288 followed by the breaking badge
//   (data-testid="issue-breaking-badge", the text `breaking`) for an issue IssueTypes.isBreakingIssue reads as breaking;
// - attachPicker(): New issue's "What is this issue?" (data-testid="issue-type-picker"), a select of the 11
//   ISSUE_TYPES (id · name: meaning) under the Start panel's request, the suggestIssueType of the request
//   pre-selected and followed as the owner types until they pick one by hand; it is the issue workflow's
//   `issue_type` input (data-wi-input), so the advanced form's own field is removed; #288 then the "Breaking
//   change" checkbox (data-testid="issue-breaking-checkbox", unticked), the workflow's `breaking` input; since #403
//   only on "Use another workflow" (the Start drawer on the issue workflow);
// - #403 typeRadiosHtml(name, checked) / typeChoice(text): the New issue drawer's (backlog-new-issue.js) type as
//   radios Feature / Fix / Other (feat / fix / '', data-testid="issue-type-picker") and the one the request suggests;
// - proposalHtml(g): the Product Owner's proposed type for a plan group's issues with no type label
//   (g.types, po-kinds.js), data-testid="po-proposal-type", "feat: <reason>" (backlog-po.js groupHtml);
// - draftHtml(d, ts): the type of a Product Owner draft (d.type, d.typeReason) beside its labels (issueHtml);
//   for the open draft (`ts`, its message's time) a select (data-testid="po-draft-type", data-po-type) where the
//   owner confirms or changes it before Create; chosen(ts, draft): the type that select shows (the pick, else
//   the draft's, else the suggestion), the `type` sent with po:file (backlog-po.js fileDraft; the engine files it
//   as the draft's type, po-issue-type.js withType);
// - detailHtml(issue): the open Backlog row's "Type" line (data-testid="issue-type-detail"): the chip and its
//   meaning (backlog.js issueRow); '' when the issue has no type;
// - #278 typeWorkflow(issues, project, files): the Assign dialog's pre-selection (backlog.js openAssign), the file
//   the issues' one shared `type:<t>` label runs; fallbackHtml(x): a roadmap item's note on its type's missing
//   workflow (backlog-roadmap.js, data-testid="backlog-item-workflow-fallback").
/* global DefaultWorkflow, IssueTypes, esc, t */
(() => {
  const picks = new Map(); // a draft message's ts → the type the owner picked
  const name = (type) => IssueTypes.issueTypeName(type);
  const meaning = (type) => IssueTypes.issueTypeMeaning(type);
  const chip = (type) => `<span class="badge bl-type" data-testid="issue-type-chip" data-type="${esc(type)}" title="${esc(`${name(type)}: ${meaning(type)}`)}">${esc(type)} · ${esc(name(type))}</span>`;

  // #288: a breaking change is a modifier of the type: its label id as text (never colour alone), the meaning on hover
  const breakingBadge = () => `<span class="badge bl-breaking" data-testid="issue-breaking-badge" title="${esc(t('issue_types.breaking_meaning'))}">${esc(IssueTypes.BREAKING_LABEL)}</span>`;

  function typeChip(issue) {
    const type = issue && IssueTypes.issueTypeOf(issue);
    return `${type ? chip(type) : ''}${IssueTypes.isBreakingIssue(issue) ? breakingBadge() : ''}`;
  }

  // the picker goes under the request (#inputs-form); the select's value is the run's issue_type input
  function attachPicker() {
    const main = /** @type {HTMLTextAreaElement | null} */ (document.querySelector('#inputs-form [data-testid="start-main-input"]'));
    if (!main || document.querySelector('#inputs-form [data-testid="issue-type-picker"]')) return;
    document.querySelector('#adv-form .wi-field[data-wi-key="issue_type"]')?.remove();
    const suggested = () => IssueTypes.suggestIssueType({ title: main.value.split('\n')[0], body: main.value });
    const options = IssueTypes.ISSUE_TYPES.map((type) => [type, `${type} · ${name(type)}: ${meaning(type)}`]);
    const question = t('issue_types.question');
    const select = window.Select.markup(`id="issue-type-picker" class="bl-type-picker" data-testid="issue-type-picker" data-wi-input="issue_type" aria-label="${esc(question)}"`, options, suggested());
    document.querySelector('#adv-form .wi-field[data-wi-key="breaking"]')?.remove(); // #288: the checkbox below is the input
    const breaking = `<div class="field bl-breaking-field"><label><input type="checkbox" id="issue-breaking-checkbox" data-testid="issue-breaking-checkbox" data-wi-input="breaking" /> ${esc(t('issue_types.breaking'))}</label></div>`;
    (main.closest('.field') || main).insertAdjacentHTML('afterend', `<div class="field bl-type-field"><label for="issue-type-picker">${esc(question)}</label>${select}</div>${breaking}`);
    const picker = /** @type {HTMLSelectElement | null} */ (document.getElementById('issue-type-picker'));
    if (!picker) return;
    let chosen = false;
    picker.addEventListener('change', () => { chosen = true; });
    main.addEventListener('input', () => { if (!chosen) picker.value = suggested(); });
  }

  // #403: the New issue drawer's three plain choices; Other sends no type (the issue workflow's writer picks it).
  // feat and fix are named by the issue_types catalog (name(type)), as the type chip is
  const TYPE_CHOICES = ['feat', 'fix', ''];
  const choiceName = (value) => (value ? name(value) : t('backlog.new_issue_other'));
  // the choice the request suggests: feat or fix (suggestIssueType), any other conventional type is Other
  const typeChoice = (text) => {
    const type = IssueTypes.suggestIssueType({ title: String(text || '').split('\n')[0], body: String(text || '') });
    return TYPE_CHOICES.some((v) => v && v === type) ? type : '';
  };
  // the radios (data-testid="issue-type-picker", role radiogroup), each named by its label alone, its meaning on hover
  function typeRadiosHtml(group, checked) {
    const radio = (value) => `<label class="ni-type" title="${esc(value ? meaning(value) : t('backlog.new_issue_other_hint'))}"><input type="radio" name="${esc(group)}" value="${esc(value)}"${value === checked ? ' checked' : ''} />${esc(choiceName(value))}</label>`;
    return `<div class="ni-types" role="radiogroup" aria-label="${esc(t('backlog.new_issue_type'))}" data-testid="issue-type-picker">${TYPE_CHOICES.map(radio).join('')}</div>`;
  }

  function proposalHtml(g) {
    const list = g?.types || [];
    if (!list.length) return '';
    const line = (x) => `${esc(x.type)}: ${esc(x.reason)}`;
    const body = list.length === 1 ? line(list[0]) : list.map((x) => `<div>#${esc(x.issue)} ${line(x)}</div>`).join('');
    return `<dt>${t('issue_types.proposed')}</dt><dd data-testid="po-proposal-type">${body}</dd>`;
  }

  const reasonHtml = (d) => (d.typeReason ? ` <span class="muted small">${esc(d.typeReason)}</span>` : '');

  // the type the open draft's select shows: the owner's pick, else the draft's, else the suggestion of its text
  const shown = (ts, d) => picks.get(String(ts)) || d?.type || IssueTypes.suggestIssueType({ title: d?.title, body: d?.body });

  function draftHtml(d, ts) {
    if (!d) return '';
    if (ts == null) return d.type ? `${chip(d.type)}${reasonHtml(d)}` : '';
    const question = t('issue_types.question');
    const value = shown(ts, d);
    const options = IssueTypes.ISSUE_TYPES.map((type) => [type, `${type} · ${name(type)}`]);
    const select = window.Select.markup(`class="bl-type-picker" data-testid="po-draft-type" data-po-type="${esc(ts)}" aria-label="${esc(question)}" title="${esc(`${question} ${meaning(value)}`)}"`, options, value);
    return `${select}${picks.has(String(ts)) ? '' : reasonHtml(d)}`;
  }

  // what Create files: the type the select shows, so a draft the model left without one is filed as displayed
  const chosen = (ts, d) => (d ? shown(ts, d) : null);

  // the drawer is redrawn often: the pick lives here, read back by draftHtml and fileDraft
  if (typeof document !== 'undefined') document.addEventListener?.('change', (e) => {
    const sel = /** @type {HTMLSelectElement | null} */ (e.target instanceof Element ? e.target.closest('[data-po-type]') : null);
    if (!sel) return;
    picks.set(String(sel.dataset.poType), sel.value);
    sel.title = `${t('issue_types.question')} ${meaning(sel.value)}`;
  });

  function detailHtml(issue) {
    const type = issue && IssueTypes.issueTypeOf(issue);
    return type ? `<div class="small bl-type-detail" data-testid="issue-type-detail"><span class="muted">${esc(t('issue_types.type'))}</span> ${chip(type)} <span class="muted">${esc(meaning(type))}</span></div>` : '';
  }

  const DW = () => (typeof DefaultWorkflow === 'undefined' ? null : DefaultWorkflow);

  // #278: the workflow file the issues' one shared explicit `type:<t>` label runs for the project
  // (DefaultWorkflow.kindWorkflow: its own choice, its manifest's, the bundled default, else the fallback), or null
  function typeWorkflow(issues, project, files) {
    const types = [...new Set((issues || []).map(IssueTypes.labelTypeOf))];
    const dw = DW();
    const kind = types.length === 1 && dw?.kindWorkflow ? dw.kindOfType(types[0]) : null;
    return dw && kind ? dw.kindWorkflow(project, project?.manifest, kind, files).file : null;
  }

  // #278: a roadmap item whose issue type has no installed workflow says which one runs instead and why
  // (its `workflowFallback` { wanted, reason, type }, data-testid="backlog-item-workflow-fallback"); '' without one
  function fallbackHtml(x) {
    const f = x?.workflowFallback;
    if (!f?.wanted) return '';
    const params = { type: f.type || '?', wanted: f.wanted, workflow: DW()?.label(x.workflow) ?? x.workflow };
    return `<div class="small muted rm-fallback" data-testid="backlog-item-workflow-fallback" title="${esc(f.reason || '')}"><span class="badge">${esc(f.type || f.wanted)}</span> ${esc(t('backlog_roadmap.workflow_fallback', params))}</div>`;
  }

  window.BacklogIssueType = {
    attachPicker,
    chosen,
    detailHtml,
    draftHtml,
    fallbackHtml,
    proposalHtml,
    typeChip,
    typeChoice,
    typeRadiosHtml,
    typeWorkflow,
  };
})();
