@screen-night-watch
Feature: The Night watch item's moon badge reads on one line
  While the Night watch is on, its sidebar item shows a moon and the number of runs it watches
  ("☾ 6"). The badge reads on one line, the item's label stays on one line (cut with an ellipsis if it
  cannot fit, its full text in the item's tooltip) and the item is as tall as the other menu items, in
  English and in Português (Brasil). The other sidebar badges do not wrap either.

  # The Night watch is turned on from its own screen (the switch, then "Turn on"), as in
  # fronts/ai/features/nightwatch.feature; the badge's number is the active run count the app reports
  # (api.nightWatchState().runs.active), 0 or more in the demo workspace. The sidebar has a fixed width
  # (200px, no resize), so there is no narrower sidebar to try.

  # not merged with the next scenario (#220): it shares the walk up to the confirm, but the next one switches
  # the interface language; the English and pt-BR checks stay apart so a pt-BR failure never hides the English
  # layout check
  # #411: confirming is the status block's "Turn the night watch on"
  @issue-214 @issue-411
  Scenario: In English, the Night watch item's moon badge and label each read on one line
    Given the app is open
    When I open "Night watch" in the sidebar
    And I start turning the Night watch on
    And I confirm turning the Night watch on
    Then the Night watch item's badge reads the moon and the number of active runs
    And the Night watch item's badge reads on one line
    And the Night watch item's label reads "Night watch" on one line
    And the Night watch item is as tall as the "Errors" item

  @issue-214
  Scenario: In Português (Brasil), "Vigília noturna" and its moon badge each read on one line, as tall as the other items
    Given the app is open
    When I open "Night watch" in the sidebar
    And I start turning the Night watch on
    And I confirm turning the Night watch on
    And I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    Then the Night watch item's label reads "Vigília noturna" on one line
    And the Night watch item's tooltip names "Vigília noturna"
    And the Night watch item's badge reads the moon and the number of active runs
    And the Night watch item's badge reads on one line
    And the Night watch item is as tall as the "Erros" item
    And every badge in the sidebar reads on one line
