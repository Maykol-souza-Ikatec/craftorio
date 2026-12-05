// @ts-check
// Backlog: an issue's intent (#277), its `type:<t>` label read with the shared IssueTypes
// (packages/shared/issue-types.js issueTypeOf: a type:* label, else the native type, else bug / enhancement).
// - typeChip(issue): the type chip (data-testid="issue-type-chip", data-type, its text the id and the plain
//   name, its meaning on hover; never colour alone) on Backlog rows and cards (backlog.js) and roadmap items
//   (backlog-roadmap.js); '' when the issue has no type;
// - attachPicker(): New issue's "What is this issue?" (data-testid="issue-type-picker"), a select of the 11
//   ISSUE_TYPES (id · name: meaning) under the Start panel's request, the suggestIssueType of the request
//   pre-selected and followed as the owner types until they pick one by hand; it is the issue workflow's
//   `issue_type` input (data-wi-input), so the advanced form's own field is removed;
// - proposalHtml(g): the Product Owner's proposed type for a plan group's issues with no type label
//   (g.types, po-kinds.js), data-testid="po-proposal-type", "feat: <reason>" (backlog-po.js groupHtml);
// - draftHtml(d): the type of a Product Owner draft (d.type, d.typeReason) beside its labels (issueHtml).
/* global IssueTypes, esc, t */
(() => {
  const name = (type) => IssueTypes.issueTypeName(type);
  const meaning = (type) => IssueTypes.issueTypeMeaning(type);
  const chip = (type) => `<span class="badge bl-type" data-testid="issue-type-chip" data-type="${esc(type)}" title="${esc(`${name(type)}: ${meaning(type)}`)}">${esc(type)} · ${esc(name(type))}</span>`;

  function typeChip(issue) {
    const type = issue && IssueTypes.issueTypeOf(issue);
    return type ? chip(type) : '';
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
    (main.closest('.field') || main).insertAdjacentHTML('afterend', `<div class="field bl-type-field"><label for="issue-type-picker">${esc(question)}</label>${select}</div>`);
    const picker = /** @type {HTMLSelectElement | null} */ (document.getElementById('issue-type-picker'));
    if (!picker) return;
    let chosen = false;
    picker.addEventListener('change', () => { chosen = true; });
    main.addEventListener('input', () => { if (!chosen) picker.value = suggested(); });
  }

  function proposalHtml(g) {
    const list = g?.types || [];
    if (!list.length) return '';
    const line = (x) => `${esc(x.type)}: ${esc(x.reason)}`;
    const body = list.length === 1 ? line(list[0]) : list.map((x) => `<div>#${esc(x.issue)} ${line(x)}</div>`).join('');
    return `<dt>${t('issue_types.proposed')}</dt><dd data-testid="po-proposal-type">${body}</dd>`;
  }

  const draftHtml = (d) => (d?.type ? `${chip(d.type)}${d.typeReason ? ` <span class="muted small">${esc(d.typeReason)}</span>` : ''}` : '');

  window.BacklogIssueType = {
    attachPicker,
    draftHtml,
    proposalHtml,
    typeChip,
  };
})();
