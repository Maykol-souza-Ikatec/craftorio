// @ts-check
// Inbox: a card's intent (#277), the `type:<t>` its issue is filed with (discovery-commit.js issueLabels).
// - pickerHtml(card): "What is this issue?" in the open card's detail (inbox.js renderDetail), a themed select
//   (data-testid="card-issue-type", data-card-type) of the 11 ISSUE_TYPES (id · name), the card's
//   IssueTypes.cardIssueType pre-selected (its `type:<t>` tag, else fix for a bug / hotfix card, else the
//   suggestion from its title and document), its meaning on hover;
// - tagsWith(card, type): the card's tags with `type:<type>` in place of any other type tag, the `tags` inbox.js
//   saves with discovery:updateCard (no new card field: the type rides on the card's tags).
/* global IssueTypes, esc, t */
(() => {
  function pickerHtml(card) {
    if (!card) return '';
    const value = IssueTypes.cardIssueType(card);
    const question = t('issue_types.question');
    const options = IssueTypes.ISSUE_TYPES.map((type) => [type, `${type} · ${IssueTypes.issueTypeName(type)}`]);
    const select = window.Select.markup(`id="inbox-card-type" class="inbox-type-picker" data-testid="card-issue-type" data-card-type aria-label="${esc(question)}" title="${esc(IssueTypes.issueTypeMeaning(value))}"`, options, value);
    return `<div class="field inbox-type-field"><label for="inbox-card-type" class="muted small">${esc(question)}</label>${select}</div>`;
  }

  const tagsWith = (card, type) => IssueTypes.withTypeTag(card?.tags, type);

  window.InboxIssueType = {
    pickerHtml,
    tagsWith,
  };
})();
