@screen-releases
Feature: An install on the stable branch is told when a new release is out
  A source checkout on the `stable` branch checks at start (and once a day) whether origin/stable moved; when a
  new version is out, a banner names it with its CHANGELOG entry and offers "Update now" and "Later" ("Later"
  hides it until the next version). Settings › About has the check's on/off switch and the last check's time and
  result (#171).

  # #171: no network in the suite. The app is launched with CRAFTORIO_E2E_RELEASE_CHECK (a JSON answer the release
  # check uses in place of `git rev-parse --abbrev-ref HEAD`, `git ls-remote origin stable` and the CHANGELOG read
  # at origin/stable): the checkout is on "stable" and origin/stable carries version 9.9.0 with its changelog entry.
  # The whole hook and the data-testids are described at the top of features/steps/release-update.steps.js.
  # "Update now" is not clicked here: it fetches, fast-forwards and restarts the app (unit-tested in the engine).
  @issue-171
  Scenario: A new stable release is announced with its changelog, Update now and Later
    Given the app is open on the stable branch with the new release "9.9.0" out, its changelog saying "Release banner for the stable branch"
    Then the release banner says "New version 9.9.0 available"
    And the release banner shows the changelog entry "Release banner for the stable branch"
    And the release banner offers "Update now" and "Later"

  # #171: "Later" hides the banner until the next version: the version dismissed is kept, so a reload (standing
  # for the next start, whose check finds the same 9.9.0) shows no banner either.
  @issue-171
  Scenario: Later hides the release banner, and the same version does not bring it back
    Given the app is open on the stable branch with the new release "9.9.0" out, its changelog saying "Release banner for the stable branch"
    And the release banner says "New version 9.9.0 available"
    When I choose "Later" on the release banner
    Then no release banner shows
    When I reload the app
    Then no release banner shows

  # #171: on `stable` the check is on by default; Settings › About shows its switch and the last check (the one
  # made at start): its time and its result, which names the version found.
  @issue-171
  Scenario: Settings › About shows the release check switch, on, and the last check's time and result
    Given the app is open on the stable branch with the new release "9.9.0" out, its changelog saying "Release banner for the stable branch"
    When I open "Settings" in the sidebar
    And I open the "About" settings tab
    Then the release check switch is on
    And the last release check shows its time and the result "9.9.0"
