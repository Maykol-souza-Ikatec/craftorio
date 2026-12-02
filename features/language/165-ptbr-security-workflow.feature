@screen-language
Feature: The Security workflow reads in the interface language
  With the interface in Português (Brasil), a Security run waiting at its major upgrade gate shows the gate's
  message (with the run's package and version), its choices and their help in Portuguese, and the run's steps
  and the Start panel's inputs of the Security workflow show no English left over (#165).

  # #165: major_gate's message ("Only a major upgrade of `next` (to 15.5.28) fixes the finding. The run tried it
  # on branch …"), its choices "Take the major upgrade" / "Accept the risk" and their help were shown in English.
  # The run is simulated (a dependency finding of next that only the major 15.5.28 fixes, its major tests recorded
  # failing) and started once the interface is in Portuguese: the gate is read in the language it was shown in.
  # The Portuguese wording is the developer's: the scenario checks the English is gone and the values stay.
  @issue-165
  Scenario: In Português (Brasil), the Security run's major upgrade gate shows its message, its choices and their help in Portuguese
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And a simulated Security run of the package "next" that only a major upgrade to "15.5.28" fixes is open
    Then the Security run waits at its major upgrade gate
    And the major upgrade gate names the package "next" and the version "15.5.28"
    And the major upgrade gate offers its two choices with their help, not in English
    And the major upgrade gate shows none of these English texts:
      | Only a major upgrade of                                        |
      | fixes the finding                                              |
      | The run tried it on branch                                     |
      | Changelog (breaking changes)                                   |
      | Tests on that branch                                           |
      | Take the major upgrade                                         |
      | Accept the risk                                                |
      | The upgrade becomes the fix                                    |
      | Nothing lands; the finding is marked accepted with your reason |

  # #165: the run's steps ("Upgrade the dependency", "Final check", …) were listed in English. The steps that did
  # not run (fix_dependency, final_check at the gate) are shown with "Show all steps".
  @issue-165
  Scenario: In Português (Brasil), the Security run lists its steps in Portuguese
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And a simulated Security run of the package "next" that only a major upgrade to "15.5.28" fixes is open
    Then the Security run waits at its major upgrade gate
    When I show all the run's steps
    Then the run's steps show none of these English texts:
      | Confirm the finding           |
      | Upgrade the dependency        |
      | Try the major upgrade         |
      | Major upgrade tests           |
      | Fix the code finding          |
      | Remove the secret             |
      | Remove the malicious package  |
      | Final check                   |
      | Still reported                |
      | Not provable here             |

  # #165: the Security workflow's inputs (their labels and descriptions) and its stations in the Start panel.
  # Inputs the panel folds or hides count only when shown.
  @issue-165
  Scenario: In Português (Brasil), the Start panel on the Security workflow shows its inputs and its steps in Portuguese
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And I open "Projetos" in the sidebar
    And I click "Iniciar workflow" on the demo project's card
    And I choose the workflow "security" in the Start panel
    Then the Start panel opens on the workflow "security"
    And the Start panel shows none of these English texts:
      | Fixed version                                       |
      | Major upgrade                                       |
      | Advisory ids                                        |
      | Dependency model                                    |
      | The first version that fixes it                     |
      | The vulnerable or malicious package                 |
      | Only a major upgrade fixes it                       |
      | What the finding is: each kind takes its own branch |
      | Confirm the finding                                 |
      | Upgrade the dependency                              |
      | Try the major upgrade                               |
      | Final check                                         |
