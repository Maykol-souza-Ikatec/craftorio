@screen-project-wizard-sources
Feature: Project wizard › Repository: importing a repository by its URL, its name, its list and the fork suggestion
  A new-project wizard (Start, Repository, Analysis & workflows, Review) imports a GitHub or GitLab
  repository: it checks the access before it clones, says what went wrong and what to do next when
  something fails, shows what the analysis costs before anything is spent, and lets the owner skip
  it. While the wizard is open the import's progress shows inside it and the progress tray is hidden
  (#724); once the wizard closes the tray follows the imports still running or failed.

  # Temporary until onboarding step 6: the wizard is opened through window.ProjectWizard.open()
  # (Projects › New project still opens the old dialog). GitHub's answer for the URL is simulated (an
  # E2E hook): #107, a refused import creates no project, so the wizard offers to edit the URL.
  @issue-641
  Scenario: Importing a repository I cannot reach says why and offers to edit the URL
    Given the app is open where GitHub says the repository I import does not exist
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the repository "https://github.com/craftorio-e2e/does-not-exist-641" and the project name "missing-641"
    And I go to the next step of the wizard
    Then the wizard says the import failed because "the repository does not exist"
    And the wizard offers to edit the repository
    # #724: the tray never covers the wizard; the failure shows in the wizard
    And the progress tray is not shown

  # The refused import from the empty Home: the URL below fails the access check offline (no network) and
  # online (no such repository). #107: nothing is created; Edit the URL opens the fields for a new import.
  @issue-644
  Scenario: From the empty Home, a repository the app cannot reach shows why, and editing the URL imports a reachable one
    Given the app is open on a new workspace
    And a local git repository is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to import a repository in the wizard
    And I enter the repository "https://github.com/craftorio-e2e/does-not-exist-644" and the project name "missing-644"
    And I go to the next step of the wizard
    Then the wizard offers to edit the repository
    When I edit the repository in the wizard
    And I enter the local repository and the project name "sample-644"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard has the import of "sample-644" done, its progress no longer shown
    And the progress tray is not shown

  @issue-669
  Scenario: Import from any git URL leads to the Repository step's git URL field
    Given the app is open
    When I open the project wizard
    And I choose the other source "Import from any git URL" in the wizard
    Then the wizard is on its "repository" step
    And the wizard's git URL field is ready to type in

  # #739: the Repository step names the project after the repository until the owner names it.
  @issue-739
  Scenario: Pasting a repository URL names the project after the repository
    Given the app is open
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I paste the repository "https://gitlab.com/eduardogalbiati/pharmaged" in the wizard
    Then the wizard's project name reads "Pharmaged"

  @issue-739
  Scenario: A project name the owner typed is kept when the repository URL changes
    Given the app is open
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I type the repository "https://gitlab.com/eduardogalbiati/pharmaged" in the wizard
    Then the wizard's project name reads "Pharmaged"
    When I type the project name "My Pharmacy" in the wizard
    And I type the repository "https://github.com/eduardogalbiati/field-notes" in the wizard
    Then the wizard's project name reads "My Pharmacy"

  # #743: Next on the Repository step clones in place: its button turns into "Cloning <name>…" with a
  # spinner (no status card, the fields read-only), then the wizard goes on to "Analysis & workflows";
  # the dialog keeps one size on every step. The simulated clone is slowed (an E2E hook) to see it.
  @issue-743
  Scenario: Next clones in place and goes on to the analysis step, the wizard keeping its size
    Given the app is open where the clone of an import takes 8 seconds
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "cloning-743"
    And I note the wizard's size
    And I go to the next step of the wizard
    Then the wizard's action button shows a spinner and "Cloning cloning-743…"
    And the wizard is on its "repository" step
    And the wizard shows no import status card and its repository fields are read-only
    And the wizard has the size I noted
    And the wizard is on its "analysis" step
    And the wizard has the size I noted

  # #848: the list under the Repository step's field filters while typing: the repositories whose owner/name holds
  # what was typed (any case), at most 5; an empty field lists the 5 newest; no match shows no list and Next still
  # imports the typed URL. GitHub's repositories come from an E2E hook standing for gh (newest first).
  @issue-848
  Scenario: Typing part of a repository's name lists only the matching repository, even one older than the 5 newest
    Given the app is open where my GitHub account has the repositories:
      | repository             | updated    |
      | e2e-owner/shop-api     | 2026-11-19 |
      | e2e-owner/field-notes  | 2026-11-18 |
      | e2e-owner/pharmaged    | 2026-11-17 |
      | acme-labs/billing      | 2026-11-16 |
      | e2e-owner/city-planner | 2026-11-15 |
      | e2e-owner/docs-site    | 2026-11-14 |
      | e2e-owner/legacy-shop  | 2026-11-13 |
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I filter my repositories by "LEGACY" in the wizard
    Then the wizard's repository list shows, in order:
      | e2e-owner/legacy-shop |

  @issue-848
  Scenario: With the repository filter emptied again the list shows the 5 newest repositories
    Given the app is open where my GitHub account has the repositories:
      | repository             | updated    |
      | e2e-owner/shop-api     | 2026-11-19 |
      | e2e-owner/field-notes  | 2026-11-18 |
      | e2e-owner/pharmaged    | 2026-11-17 |
      | acme-labs/billing      | 2026-11-16 |
      | e2e-owner/city-planner | 2026-11-15 |
      | e2e-owner/docs-site    | 2026-11-14 |
      | e2e-owner/legacy-shop  | 2026-11-13 |
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I filter my repositories by "acme" in the wizard
    Then the wizard's repository list shows, in order:
      | acme-labs/billing |
    When I clear the repository filter in the wizard
    Then the wizard's repository list shows, in order:
      | e2e-owner/shop-api     |
      | e2e-owner/field-notes  |
      | e2e-owner/pharmaged    |
      | acme-labs/billing      |
      | e2e-owner/city-planner |

  @issue-848
  Scenario: The URL field does not filter the list, a filter that matches no repository shows no list, and Next still imports the typed URL
    Given the app is open where my GitHub account has the repositories:
      | repository             | updated    |
      | e2e-owner/shop-api     | 2026-11-19 |
      | e2e-owner/field-notes  | 2026-11-18 |
      | e2e-owner/pharmaged    | 2026-11-17 |
      | acme-labs/billing      | 2026-11-16 |
      | e2e-owner/city-planner | 2026-11-15 |
      | e2e-owner/docs-site    | 2026-11-14 |
      | e2e-owner/legacy-shop  | 2026-11-13 |
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I filter my repositories by "shop" in the wizard
    Then the wizard's repository list shows, in order:
      | e2e-owner/shop-api    |
      | e2e-owner/legacy-shop |
    When I enter the local repository and the project name "nomatch-848"
    Then the wizard's repository list shows, in order:
      | e2e-owner/shop-api    |
      | e2e-owner/legacy-shop |
    When I filter my repositories by "no-such-repository" in the wizard
    Then the wizard shows no repository list
    And the wizard says "No repository with that name."
    When I go to the next step of the wizard
    Then the wizard is on its "analysis" step

  # #738: a repository the owner can't push to (gh answers permissions.push=false) gets the fork suggestion:
  # Create a fork (origin = the fork, upstream = the original) picks the Fork + PR way of working, Work locally
  # the Local one (no pull request). gh's answer and the fork are simulated (an E2E hook, see onboarding.steps.js).
  @issue-738
  Scenario: Importing a repository I can't push to suggests a fork, and Create a fork picks the Fork + PR way of working
    Given the app is open where I can't push to the repositories I import
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the path of the local repository and the project name "fork-738"
    And I go to the next step of the wizard
    Then the wizard suggests creating a fork to contribute, or working locally
    When I choose "Create a fork" in the fork suggestion
    Then the wizard is on its "analysis" step
    When I choose "Define manually" in the wizard's suggested workflows
    Then the wizard's suggested workflows use the "Fork + PR" way of working

  @issue-738
  Scenario: Choosing to work locally on a repository I can't push to picks the Local way of working, with no pull request
    Given the app is open where I can't push to the repositories I import
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the path of the local repository and the project name "local-738"
    And I go to the next step of the wizard
    Then the wizard suggests creating a fork to contribute, or working locally
    When I choose "Work locally" in the fork suggestion
    Then the wizard is on its "analysis" step
    When I choose "Define manually" in the wizard's suggested workflows
    Then the wizard's suggested workflows use the "Local" way of working
    And the wizard's suggested workflows say "no pull request"

  @issue-738
  Scenario: Importing a repository I can push to does not suggest a fork
    Given the app is open where I can push to the repositories I import
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "push-738"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard does not suggest a fork
